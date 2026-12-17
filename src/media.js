// تخزين الصور في Cloudflare KV (بدون R2) مع تقسيمها إلى أجزاء، والبيانات الوصفية في D1
import { ApiError, bad } from './lib.js';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // الحد الأقصى للصورة بعد الضغط
export const CHUNK_BYTES = 4 * 1024 * 1024;      // أقل بكثير من حد KV (25MiB للقيمة)
export const KINDS = ['product', 'category', 'hero', 'logo', 'other'];
const key = (id, i) => `img:${id}:${i}`;

export function sniffMime(u8) {
  if (u8.length > 12 && String.fromCharCode(...u8.slice(0, 4)) === 'RIFF' && String.fromCharCode(...u8.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'image/jpeg';
  return null;
}

export async function saveMedia(env, request, kind) {
  if (!KINDS.includes(kind)) throw bad('نوع الصورة غير صالح');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_UPLOAD_BYTES) throw new ApiError(413, `حجم الصورة كبير. الحد الأقصى ${MAX_UPLOAD_BYTES / 1048576} ميجابايت بعد الضغط`);
  const buf = await request.arrayBuffer();
  if (buf.byteLength === 0) throw bad('لم يتم استلام أي صورة');
  if (buf.byteLength > MAX_UPLOAD_BYTES) throw new ApiError(413, `حجم الصورة كبير. الحد الأقصى ${MAX_UPLOAD_BYTES / 1048576} ميجابايت بعد الضغط`);
  const u8 = new Uint8Array(buf);
  const mime = sniffMime(u8);
  if (!mime) throw new ApiError(415, 'صيغة الصورة غير مدعومة. المسموح: WebP أو JPEG');
  const dim = (h) => { const n = parseInt(request.headers.get(h) || '', 10); return Number.isInteger(n) && n > 0 && n < 20000 ? n : null; };
  const chunks = Math.ceil(u8.length / CHUNK_BYTES);

  const row = await env.DB.prepare('INSERT INTO media(kind,mime,size_bytes,width,height,chunks) VALUES(?,?,?,?,?,?) RETURNING id')
    .bind(kind, mime, u8.length, dim('X-Image-Width'), dim('X-Image-Height'), chunks).first();
  const id = row.id;
  try {
    for (let i = 0; i < chunks; i++) {
      await env.MEDIA.put(key(id, i), u8.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES), { metadata: { chunks, mime, size: u8.length } });
    }
  } catch (e) {
    await deleteMedia(env, id, chunks);
    throw new ApiError(502, 'تعذّر حفظ الصورة في التخزين. حاول مرة أخرى');
  }
  return { id, url: `/media/${id}`, size: u8.length, mime };
}

export async function deleteMedia(env, id, knownChunks) {
  let chunks = knownChunks;
  if (!chunks) {
    const r = await env.DB.prepare('SELECT chunks FROM media WHERE id=?').bind(id).first();
    chunks = r?.chunks || 1;
  }
  for (let i = 0; i < chunks; i++) { try { await env.MEDIA.delete(key(id, i)); } catch { /* تجاهل */ } }
  await env.DB.prepare('DELETE FROM media WHERE id=?').bind(id).run();
}

// يحذف الصورة فقط إذا لم يعد يستخدمها أي منتج/قسم/إعداد
export async function releaseMedia(env, id) {
  if (!id) return;
  const r = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM products WHERE image_media_id=?)
          + (SELECT COUNT(*) FROM categories WHERE image_media_id=?)
          + (SELECT COUNT(*) FROM settings WHERE key IN ('logo_media_id','hero_media_id') AND value=?) AS n`
  ).bind(id, id, String(id)).first();
  if (r.n === 0) await deleteMedia(env, id);
}

export async function mediaExists(env, id) {
  return !!(await env.DB.prepare('SELECT 1 AS x FROM media WHERE id=?').bind(id).first());
}

export async function serveMedia(env, request, id, ctx) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(new URL(`/media/${id}`, request.url).toString());
  if (cache) { const hit = await cache.match(cacheKey); if (hit) return hit; }
  const first = await env.MEDIA.getWithMetadata(key(id, 0), 'arrayBuffer');
  if (!first.value) return new Response('الصورة غير موجودة', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const { chunks = 1, mime = 'image/webp' } = first.metadata || {};
  const parts = [first.value];
  for (let i = 1; i < chunks; i++) {
    const p = await env.MEDIA.get(key(id, i), 'arrayBuffer');
    if (!p) return new Response('الصورة غير مكتملة', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    parts.push(p);
  }
  const res = new Response(parts.length === 1 ? parts[0] : new Blob(parts), {
    headers: { 'content-type': mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
  if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}
