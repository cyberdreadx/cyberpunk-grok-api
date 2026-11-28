/**
 * Real klein edit through the app's own route (/api/comfyui) with three
 * reference images, acting as the owner account. Spends one edit's credits.
 *
 *   node --env-file=.env --import tsx scripts/test-app-klein-three-refs.mts [outfile]
 */
import { readFileSync, writeFileSync } from "fs";
import { getDb } from "/home/neon/cyberpunk-grok-api/api/_lib/db.ts";
import { signToken } from "/home/neon/cyberpunk-grok-api/api/_lib/auth.ts";

const sql = getDb();
const BASE = "https://api.gltch.app";
const PUB = "/home/neon/cyberpunk-grok-api/public/";
const b64 = (f: string) => readFileSync(PUB + f).toString("base64");

const [owner] = await sql`
  SELECT id, email, daily_credits + sub_credits + pack_credits AS credits
  FROM users WHERE email = 'cyberdreadx@proton.me' LIMIT 1`;
const token = signToken({ userId: owner.id, email: owner.email });
const post = (body: any, ms = 120000) => fetch(`${BASE}/api/comfyui`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(ms),
});

const t0 = Date.now();
const res = await post({
  action: "generate",
  workflow: "klein",
  prompt: "a city billboard poster: the skyline from the first image, with the GLTCH RUNNER title from the second image at the top and the round logo from the third image large in the centre",
  imageBase64: b64("hero/city-wide.webp"),
  imageFilename: "three_ref_1.webp",
  imageBase64_2: b64("og-image.png"),
  imageFilename2: "three_ref_2.png",
  imageBase64_3: b64("xrge-logo.png"),
  width: 1024, height: 576, steps: 4, cfg: 1, seed: 4242,
});
const data: any = await res.json().catch(() => ({}));
console.log(`submit → HTTP ${res.status} in ${Math.round((Date.now() - t0) / 1000)}s`, JSON.stringify(data).slice(0, 200));
if (!data.promptId) { console.log("FAIL — no promptId"); process.exit(1); }

let out: any = null;
const deadline = Date.now() + 280000;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 4000));
  const p: any = await post({
    action: "poll", promptId: data.promptId, workflow: "klein",
    outputType: data.outputType || "image", runpodEndpointId: data.runpodEndpointId,
  }, 60000).then((r) => r.json()).catch(() => ({}));
  if (p.status === "done" || p.image || p.error || p.status === "error") { out = p; break; }
}
const url: string = out?.image || "";
const [after] = await sql`SELECT daily_credits + sub_credits + pack_credits AS c FROM users WHERE id = ${owner.id}::uuid`;
console.log(`credits ${owner.credits} → ${after.c}`);
if (!url) { console.log(`FAIL — ${JSON.stringify(out).slice(0, 400)}`); process.exit(1); }
const bytes = url.startsWith("http")
  ? Buffer.from(await (await fetch(url)).arrayBuffer())
  : Buffer.from(url.replace(/^data:[^,]+,/, ""), "base64");
console.log(`PASS — image returned in ${Math.round((Date.now() - t0) / 1000)}s, ${Math.round(bytes.length / 1024)}KB`);
if (process.argv[2]) { writeFileSync(process.argv[2], bytes); console.log("saved", process.argv[2]); }
process.exit(0);
