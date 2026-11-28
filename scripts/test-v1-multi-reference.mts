/**
 * Real klein edit through the public API with three reference images
 * (image_url + two reference_image_urls), on both /api/v1/comfy and
 * /api/v1/jobs, plus the cheap rejections.
 *
 * Runs against production on the owner account and spends 12 credits
 * (two zimage sources at 3, two klein edits at 3).
 *
 *   node --env-file=.env --import tsx scripts/test-v1-multi-reference.mts
 */
process.env.RESEND_API_KEY = "";

import { createHash, randomBytes } from "crypto";
import { getDb } from "/home/neon/cyberpunk-grok-api/api/_lib/db.ts";

const sql = getDb();
const BASE = "https://api.gltch.app";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, e = "") => {
  if (c) { pass++; console.log(`  ok   ${n} ${e}`); } else { fail++; console.log(`  FAIL ${n} ${e}`); }
};

const [owner] = await sql`
  SELECT id, daily_credits + sub_credits + pack_credits AS credits
  FROM users WHERE email = 'cyberdreadx@proton.me' LIMIT 1`;
const before = Number(owner.credits);

const raw = `gltch_sk_${randomBytes(24).toString("hex")}`;
const [key] = await sql`
  INSERT INTO api_keys (user_id, key_hash, name, key_prefix)
  VALUES (${owner.id}::uuid, ${createHash("sha256").update(raw).digest("hex")},
          'v1 multi-reference test (temporary)', ${raw.slice(0, 16)})
  RETURNING id`;

const call = async (path: string, body: any, method = "POST", ms = 290000) => {
  const t0 = Date.now();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-API-Key": raw },
    body: method === "POST" ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(ms),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, json, secs: Math.round((Date.now() - t0) / 1000) };
};

const serves = async (url: string) => {
  const h = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(30000) });
  const ct = h.headers.get("content-type") || "";
  const kb = Math.round(Number(h.headers.get("content-length") || 0) / 1024);
  return { good: h.ok && ct.startsWith("image/"), detail: `${ct} ${kb}KB` };
};

try {
  console.log("── two source images (zimage, 3 cr each) ──");
  const a = await call("/api/v1/comfy", { prompt: "portrait of a woman with short silver hair, studio light", workflow: "zimage" });
  const b = await call("/api/v1/comfy", { prompt: "a red leather biker jacket on a mannequin, plain background", workflow: "zimage" });
  ok("source A", a.status === 200 && !!a.json?.image_url, `${a.secs}s ${a.json?.error || ""}`);
  ok("source B", b.status === 200 && !!b.json?.image_url, `${b.secs}s ${b.json?.error || ""}`);
  const A = a.json?.image_url, B = b.json?.image_url;

  console.log("\n── rejections cost nothing ──");
  const [mid1] = await sql`SELECT daily_credits + sub_credits + pack_credits AS c FROM users WHERE id = ${owner.id}::uuid`;
  const tooMany = await call("/api/v1/comfy", { prompt: "x", workflow: "klein", image_url: A, reference_image_urls: [B, B, B] });
  ok("three extras is a 400", tooMany.status === 400, tooMany.json?.error);
  const wrongFlow = await call("/api/v1/comfy", { prompt: "x", workflow: "zimage", reference_image_urls: [B] });
  ok("extras on zimage is a 400", wrongFlow.status === 400, wrongFlow.json?.error);
  const notArray = await call("/api/v1/jobs", { prompt: "x", workflow: "klein", image_url: A, reference_image_urls: B });
  ok("a bare string is a 400", notArray.status === 400, notArray.json?.error);
  const badUrl = await call("/api/v1/comfy", { prompt: "x", workflow: "klein", image_url: A, reference_image_urls: ["http://127.0.0.1/x.png"] });
  ok("a non-HTTPS extra is a 400", badUrl.status === 400, badUrl.json?.error);
  const [mid2] = await sql`SELECT daily_credits + sub_credits + pack_credits AS c FROM users WHERE id = ${owner.id}::uuid`;
  ok("no credits lost to rejections", Number(mid1.c) === Number(mid2.c), `${mid1.c} → ${mid2.c}`);

  console.log("\n── /api/v1/comfy klein with 3 images (3 cr) ──");
  const k = await call("/api/v1/comfy", {
    prompt: "the woman from the first image wearing the red jacket from the second image, standing in the same pose as the third image",
    workflow: "klein", image_url: A, reference_image_urls: [B, A],
  });
  ok("returns 200", k.status === 200, `${k.secs}s ${k.json?.error || ""}`);
  ok("gives an image URL", /^https:\/\//.test(k.json?.image_url || ""), String(k.json?.image_url || ""));
  ok("charged 3 credits", k.json?.credits_used === 3, `${k.json?.credits_used}`);
  if (k.json?.image_url) { const r = await serves(k.json.image_url); ok("that URL serves an image", r.good, r.detail); }

  console.log("\n── /api/v1/jobs klein with 2 images (3 cr) ──");
  const j = await call("/api/v1/jobs", {
    prompt: "the woman from the first image wearing the red jacket from the second image",
    workflow: "klein", image_url: A, reference_image_urls: [B],
  });
  ok("accepted", j.status === 202 && !!j.json?.job_id, `${j.status} ${j.json?.error || ""}`);
  let done: any = null;
  for (let i = 0; i < 60 && j.json?.job_id; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const p = await call(`/api/v1/jobs?id=${j.json.job_id}`, null, "GET");
    if (p.json?.status && p.json.status !== "running") { done = p.json; break; }
  }
  ok("completed", done?.status === "completed", `${done?.status} ${done?.error || ""}`);
  ok("gives an image URL", /^https:\/\//.test(done?.image_url || ""), String(done?.image_url || ""));

  const [after] = await sql`
    SELECT daily_credits + sub_credits + pack_credits AS credits FROM users WHERE id = ${owner.id}::uuid`;
  console.log(`\n  credits ${before} → ${after.credits} (spent ${before - Number(after.credits)})`);
} finally {
  await sql`DELETE FROM api_keys WHERE id = ${key.id}::uuid`;
}

console.log(`\n${fail === 0 ? "MULTI-REFERENCE LIVE" : "FAILURES"} — ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
