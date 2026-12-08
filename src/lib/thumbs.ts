/**
 * Small on-device thumbnails for library image tiles.
 *
 * Library images are stored at full resolution, and a grid tile that points at
 * the original makes the browser decode the whole thing (a 2048px image is
 * ~16 MB of bitmap) to paint a few hundred pixels. With hundreds of items that
 * is what makes scrolling stutter and, on phones, what gets the tab killed.
 *
 * Each image gets a ~30 KB JPEG made once, kept in its own IndexedDB database
 * (separate from the library's so this needs no schema upgrade there) and
 * removed together with the item it belongs to.
 */

const DB_NAME = "grok-thumbs-db";
const STORE = "thumbs";
/** Longest edge, in CSS px × ~2 for dense screens at the widest tile size. */
const THUMB_EDGE = 640;
const MAX_CONCURRENT = 2;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readThumb(id: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(id);
    req.onsuccess = () => { db.close(); resolve(req.result instanceof Blob ? req.result : null); };
    req.onerror = () => { db.close(); resolve(null); };
  });
}

async function writeThumb(id: string, blob: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); resolve(); };
  });
}

/** Decode `blob` and work out its thumbnail size; the full bitmap is released as soon as it is drawn. */
async function scaledBitmap(blob: Blob): Promise<{ source: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    const full = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_EDGE / Math.max(full.width, full.height));
    const w = Math.max(1, Math.round(full.width * scale));
    const h = Math.max(1, Math.round(full.height * scale));
    return { source: full, w, h, close: () => full.close() };
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode failed"));
      img.src = url;
    });
    const scale = Math.min(1, THUMB_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    return {
      source: img,
      w: Math.max(1, Math.round(img.naturalWidth * scale)),
      h: Math.max(1, Math.round(img.naturalHeight * scale)),
      close: () => {},
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function makeThumb(srcUrl: string): Promise<Blob | null> {
  const res = await fetch(srcUrl);
  if (!res.ok) return null;
  const blob = await res.blob();
  if (!blob.size || (blob.type && !blob.type.startsWith("image/"))) return null;
  const bmp = await scaledBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bmp.w;
    canvas.height = bmp.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#000"; // JPEG has no alpha
    ctx.fillRect(0, 0, bmp.w, bmp.h);
    ctx.drawImage(bmp.source, 0, 0, bmp.w, bmp.h);
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    canvas.width = canvas.height = 0; // release the backing store now (iOS caps total canvas memory)
    return out;
  } finally {
    bmp.close();
  }
}

// ── Queue + cache ────────────────────────────────────────────────────────

/** id → object URL of the thumbnail, or null when one cannot be made (use the original). */
const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();
const waiting: Array<() => void> = [];
let running = 0;

function slot(): Promise<void> {
  if (running < MAX_CONCURRENT) { running++; return Promise.resolve(); }
  return new Promise((resolve) => waiting.push(() => { running++; resolve(); }));
}
function release() {
  running--;
  waiting.shift()?.();
}

/** Thumbnail already resolved this session (undefined = not asked yet). */
export function peekThumb(id: string): string | null | undefined {
  return cache.get(id);
}

/**
 * Object URL of the thumbnail for a library image, making and storing it on
 * first use. Resolves null when no thumbnail can be made (cross-origin source,
 * undecodable file, storage full) — callers then show the original.
 */
export function getThumbUrl(id: string, srcUrl: string): Promise<string | null> {
  const hit = cache.get(id);
  if (hit !== undefined) return Promise.resolve(hit);
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  const job = (async () => {
    let url: string | null = null;
    try {
      let blob = await readThumb(id);
      if (!blob) {
        await slot();
        try {
          blob = await makeThumb(srcUrl);
        } finally {
          release();
        }
        if (blob) void writeThumb(id, blob);
      }
      if (blob) url = URL.createObjectURL(blob);
    } catch {
      url = null;
    }
    // Deleted while we were working: don't resurrect it.
    if (!pending.has(id)) {
      if (url) URL.revokeObjectURL(url);
      void deleteThumbs([id]);
      return null;
    }
    cache.set(id, url);
    pending.delete(id);
    return url;
  })();
  pending.set(id, job);
  return job;
}

/** Remove thumbnails for deleted library items. Never throws. */
export async function deleteThumbs(ids: string[]): Promise<void> {
  if (!ids.length) return;
  for (const id of ids) {
    const url = cache.get(id);
    if (url) URL.revokeObjectURL(url);
    cache.delete(id);
    pending.delete(id);
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    });
  } catch { /* best effort */ }
}

/** Remove every thumbnail (library cleared). Never throws. */
export async function clearThumbs(): Promise<void> {
  for (const url of cache.values()) if (url) URL.revokeObjectURL(url);
  cache.clear();
  pending.clear();
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    });
  } catch { /* best effort */ }
}
