// نقطة الدخول: يوجّه /api/* و /media/* فقط — باقي الملفات تُقدَّم من Workers Assets
import { ApiError, json } from './lib.js';
import { publicRoutes } from './public.js';
import { adminPublic, adminRoutes } from './admin.js';
import { requireAdmin, getSession } from './auth.js';
import { serveMedia } from './media.js';
import { borsaRoutes, borsaAdminRoutes } from './borsa.js';
import { platformPublicRoutes, platformAdminRoutes } from './platform.js';

const compile = (list, admin) => list.map(([method, path, handler]) => ({
  method, handler, admin, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
}));
const routes = [...compile(publicRoutes, false), ...compile(adminPublic, false), ...compile(borsaRoutes, false), ...compile(platformPublicRoutes, false), ...compile(adminRoutes, true), ...compile(borsaAdminRoutes, true), ...compile(platformAdminRoutes, true)];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      const mm = url.pathname.match(/^\/media\/(\d+)$/);
      if (mm && request.method === 'GET') return await serveMedia(env, request, Number(mm[1]), ctx);

      if (url.pathname === '/admin' || url.pathname === '/admin/') return Response.redirect(new URL('/admin/borsa.html', url), 302);\n\n      const adminPage = url.pathname.startsWith('/admin/') && (url.pathname.endsWith('.html') || url.pathname === '/admin/login' || url.pathname === '/admin/login/');\n      if (adminPage) {\n        const loginPage = url.pathname === '/admin/login' || url.pathname === '/admin/login/' || url.pathname === '/admin/login.html';\n        const session = await getSession(env, request);\n        if (!session && !loginPage) return Response.redirect(new URL('/admin/login', url), 302);\n        if (session && loginPage) return Response.redirect(new URL('/admin/borsa.html', url), 302);\n        if (url.pathname === '/admin/login' || url.pathname === '/admin/login/') {\n          const loginUrl = new URL('/admin/login.html', url);\n          return env.ASSETS ? await env.ASSETS.fetch(new Request(loginUrl, request)) : new Response('Not found', { status: 404 });\n        }\n      }\n\n      if (url.pathname.startsWith('/api/')) {
        let pathMatched = false;
        for (const r of routes) {
          const m = url.pathname.match(r.re);
          if (!m) continue;
          pathMatched = true;
          if (r.method !== request.method) continue;
          const session = r.admin ? await requireAdmin(env, request) : null;
          return await r.handler({ env, request, url, ctx, params: m.groups || {}, session });
        }
        if (pathMatched) throw new ApiError(405, 'الطريقة غير مسموحة');
        throw new ApiError(404, 'المسار غير موجود');
      }
      return env.ASSETS ? await env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      console.error('API error:', e?.stack || e);
      return json({ error: 'حدث خطأ غير متوقع في الخادم. حاول مرة أخرى' }, 500);
    }
  },
};
