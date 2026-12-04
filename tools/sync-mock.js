/*
 * Local stand-in for the Cloudflare sync Worker: runs cloudflare/sync-worker.js unchanged, with an in-memory D1
 * that understands the few statements the Worker uses. Data is lost when it stops.
 *   node tools/sync-mock.js [port]        (default 8787)
 * Then in the browser console of the site:  localStorage.setItem('nfsnl:sync-url', 'http://127.0.0.1:8787'); location.reload()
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

(async () => {
  const worker = (await import(pathToFileURL(path.join(__dirname, '..', 'cloudflare', 'sync-worker.js')).href)).default;
  http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await worker.fetch(new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }), { DB });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    console.log(req.method, req.url, r.status);
  }).listen(port, '127.0.0.1', () => console.log('sync mock on http://127.0.0.1:' + port));
})();
