// بيئة اختبار محلية: تحاكي D1 (فوق SQLite) و KV في الذاكرة، وتشغّل ملفات migrations الحقيقية.
// تنبيه: هذا لا يغني عن تجربة النشر الفعلي على Cloudflare.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import worker from '../src/index.js';
import { hashPassword } from '../src/auth.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

class Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; this.params = []; }
  bind(...p) { this.params = p; return this; }
  _returnsRows() { return /^\s*select|\sreturning\s/i.test(this.sql); }
  _exec() {
    const st = this.db.prepare(this.sql);
    if (this._returnsRows()) return { rows: st.all(...this.params), meta: { changes: 0 } };
    const r = st.run(...this.params);
    return { rows: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async first(col) { const { rows } = this._exec(); const r = rows[0] ?? null; return col && r ? r[col] : r; }
  async all() { const { rows, meta } = this._exec(); return { results: rows, success: true, meta }; }
  async run() { const { rows, meta } = this._exec(); return { results: rows, success: true, meta }; }
}

export function makeDB() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  return {
    raw: db,
    prepare: (sql) => new Stmt(db, sql),
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => { const { rows, meta } = s._exec(); return { results: rows, success: true, meta }; });
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

export function makeKV() {
  const m = new Map();
  return {
    store: m,
    async put(k, v, opts = {}) { m.set(k, { value: v instanceof ArrayBuffer ? v : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength), metadata: opts.metadata ?? null }); },
    async get(k) { return m.get(k)?.value ?? null; },
    async getWithMetadata(k) { const e = m.get(k); return { value: e?.value ?? null, metadata: e?.metadata ?? null }; },
    async delete(k) { m.delete(k); },
  };
}

export async function makeEnv({ password = 'كلمة-سر-للاختبار-123', seedCategories = false } = {}) {
  const DB = makeDB();
  const files = readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (f.includes('suggested_categories') && !seedCategories) continue;
    DB.raw.exec(readFileSync(join(root, 'migrations', f), 'utf8'));
  }
  return { DB, MEDIA: makeKV(), ADMIN_USERNAME: 'admin', ADMIN_PASSWORD_HASH: await hashPassword(password, 2000), TZ_OFFSET_HOURS: '2', password };
}

const BASE = 'https://store.test';
export function client(env) {
  const jar = { cookie: '', csrf: '' };
  async function call(method, path, { body, raw, headers = {}, auth = true, ip = '1.1.1.1', csrf = true } = {}) {
    const h = { 'CF-Connecting-IP': ip, ...headers };
    if (jar.cookie && auth) h.Cookie = jar.cookie;
    if (jar.csrf && auth && csrf && method !== 'GET') h['X-CSRF-Token'] = jar.csrf;
    let b;
    if (raw) b = raw; else if (body !== undefined) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
    if (method !== 'GET' && !h.Origin) h.Origin = BASE;
    const res = await worker.fetch(new Request(BASE + path, { method, headers: h, body: b }), env, { waitUntil() {} });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, data, res };
  }
  return {
    call, jar,
    async login(password = env.password) {
      const r = await call('POST', '/api/admin/login', { body: { username: 'admin', password }, auth: false });
      if (r.status === 200) { jar.cookie = r.res.headers.get('set-cookie').split(';')[0]; jar.csrf = r.data.csrf; }
      return r;
    },
  };
}

// صورة WebP صغيرة صالحة الرأس (RIFF....WEBP) تكفي لاختبار الرفع والعرض
export function fakeWebp(size = 64) {
  const u = new Uint8Array(size);
  u.set([0x52, 0x49, 0x46, 0x46], 0); u.set([size - 8 & 255, 0, 0, 0], 4); u.set([0x57, 0x45, 0x42, 0x50], 8);
  for (let i = 12; i < size; i++) u[i] = i % 251;
  return u;
}
