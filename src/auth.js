// المصادقة: PBKDF2 + جلسات في D1 + حماية CSRF
import { ApiError, timingSafeEqual } from './lib.js';

const enc = new TextEncoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomHex = (bytes = 32) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256Hex = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

// الصيغة: pbkdf2$<iterations>$<salt b64>$<hash b64>
export async function hashPassword(password, iterations = 100000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await derive(password, salt, iterations);
  return `pbkdf2$${iterations}$${toB64(salt)}$${toB64(bits)}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    await derive(password, new Uint8Array(16), 100000); // نفس التكلفة تقريبًا
    return false;
  }
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 100000) return false;
  const bits = await derive(password, fromB64(parts[2]), iterations);
  return timingSafeEqual(toB64(bits), parts[3]);
}

export const SESSION_COOKIE = 'abu_sess';
const SESSION_DAYS = 7;

const cookieFlags = (request) => `Path=/; HttpOnly; SameSite=Strict${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;

export async function createSession(env, request) {
  const token = randomHex(32);
  const csrf = randomHex(16);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(new Date().toISOString()).run();
  await env.DB.prepare('INSERT INTO admin_sessions(token_hash,csrf_token,ip,user_agent,expires_at) VALUES(?,?,?,?,?)')
    .bind(await sha256Hex(token), csrf, request.headers.get('CF-Connecting-IP') || '', (request.headers.get('User-Agent') || '').slice(0, 200), expires).run();
  return { csrf, cookie: `${SESSION_COOKIE}=${token}; ${cookieFlags(request)}; Max-Age=${SESSION_DAYS * 86400}` };
}

export const clearCookie = (request) => `${SESSION_COOKIE}=; ${cookieFlags(request)}; Max-Age=0`;

function readCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : null;
}

export async function getSession(env, request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare('SELECT id,csrf_token,expires_at FROM admin_sessions WHERE token_hash=? AND expires_at>?')
    .bind(await sha256Hex(token), new Date().toISOString()).first();
}

export function checkOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) throw new ApiError(403, 'طلب غير مسموح من هذا المصدر');
}

export async function requireAdmin(env, request) {
  const s = await getSession(env, request);
  if (!s) throw new ApiError(401, 'يجب تسجيل الدخول أولًا');
  if (!['GET', 'HEAD'].includes(request.method)) {
    checkOrigin(request);
    const t = request.headers.get('X-CSRF-Token') || '';
    if (!timingSafeEqual(t, s.csrf_token)) throw new ApiError(403, 'انتهت صلاحية الجلسة الأمنية، أعد تحميل الصفحة وحاول مرة أخرى');
  }
  return s;
}
