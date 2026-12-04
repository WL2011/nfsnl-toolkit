/*
 * Local stand-in for the sync service, data in memory (lost when it stops):
 *  - /v1/<code>                       the Cloudflare Worker (cloudflare/sync-worker.js, unchanged) on an in-memory D1
 *  - /rest/v1/rpc/sync_get|sync_put   the Supabase functions of supabase/sync.sql (same rules, re-done in JS)
 *   node tools/sync-mock.js [port]        (default 8787)
 * Then in the browser console of the site, one of:
 *   localStorage.setItem('nfsnl:sync-service', JSON.stringify({ workerUrl: 'http://127.0.0.1:8787' })); location.reload()
 *   localStorage.setItem('nfsnl:sync-service', JSON.stringify({ supabaseUrl: 'http://127.0.0.1:8787', supabaseKey: 'test' })); location.reload()
 */
const http = require('http'), path = require('path'), { pathToFileURL } = require('url');
const port = +process.argv[2] || 8787;

const rows = new Map(); // code|id -> { code, id, t, v }
function stmt(sql, args = []) {
  return {
    bind: (...a) => stmt(sql, a),
    async run() {
      if (/^CREATE TABLE/i.test(sql)) return { success: true };
      if (/^INSERT INTO items/i.test(sql)) { const [code, id, t, v] = args; rows.set(code + '|' + id, { code, id, t, v }); return { success: true }; }
      throw new Error('mock D1: unsupported ' + sql);
    },
    async all() {
      if (/^SELECT id, t, v FROM items WHERE code = \? AND t > \?/i.test(sql)) {
        const [code, since] = args;
        return { results: [...rows.values()].filter(r => r.code === code && r.t > since).map(({ id, t, v }) => ({ id, t, v })) };
      }
      throw new Error('mock D1: unsupported ' + sql);
    },
    async first() {
      if (/^SELECT COUNT\(\*\) AS n FROM items WHERE code = \?/i.test(sql)) return { n: [...rows.values()].filter(r => r.code === args[0]).length };
      throw new Error('mock D1: unsupported ' + sql);
    },
  };
}
const DB = { prepare: sql => stmt(sql), batch: async list => Promise.all(list.map(s => s.run())) };

// Supabase RPC (supabase/sync.sql) on the same rows
const CODE = /^[2-9A-HJ-NP-Z]{16}$/, ID = /^[A-Za-z0-9_]{1,40}(\/[A-Za-z0-9_.:-]{1,60})?$/;
const itemsOf = (code, since) => Object.fromEntries([...rows.values()].filter(r => r.code === code && r.t > since).map(r => [r.id, { t: r.t, v: r.v == null ? null : JSON.parse(r.v) }]));
function rpc(fn, a) {
  if (!CODE.test(a.p_code || '')) return [400, { message: 'bad code' }];
  if (fn === 'sync_get') return [200, { now: Date.now(), items: itemsOf(a.p_code, a.p_since || 0) }];
  if (fn !== 'sync_put') return [404, { message: 'no function' }];
  const items = a.p_items, t = Date.now();
  if (!items || typeof items !== 'object' || Object.keys(items).some(id => !ID.test(id))) return [400, { message: 'bad items' }];
  for (const [id, v] of Object.entries(items)) rows.set(a.p_code + '|' + id, { code: a.p_code, id, t, v: v == null ? null : JSON.stringify(v) });
  return [200, { now: t, t, items: itemsOf(a.p_code, 0) }];
}
const SB_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

(async () => {
  const worker = (await import(pathToFileURL(path.join(__dirname, '..', 'cloudflare', 'sync-worker.js')).href)).default;
  http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const m = /^\/rest\/v1\/rpc\/(\w+)/.exec(req.url);
    if (m) {
      if (req.method === 'OPTIONS') { res.writeHead(204, SB_CORS); res.end(); return; }
      if (!req.headers.apikey) { res.writeHead(401, SB_CORS); res.end('{"message":"no apikey"}'); return; }
      const [st, out] = rpc(m[1], JSON.parse(body ? body.toString() : '{}'));
      res.writeHead(st, { ...SB_CORS, 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
      console.log('rpc', m[1], st); return;
    }
    const r = await worker.fetch(new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }), { DB });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    console.log(req.method, req.url, r.status);
  }).listen(port, '127.0.0.1', () => console.log('sync mock on http://127.0.0.1:' + port));
})();
