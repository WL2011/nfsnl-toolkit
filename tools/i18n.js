#!/usr/bin/env node
// English for the whole site (sidebar 中文 / EN). Builds generated/i18n-en.js: a zh -> en table that assets/i18n.js applies to
// every rendered text when English is on.
//   node tools/i18n.js            (run after tools/build.js; build.js also runs it)
// Sources, in priority order:
//   1. data/i18n/ui-zh-en.json     hand-written English for site / mini program UI text and prose (version notes, FAQ, stories)
//   2. names from the mini program data's own English fields, which are the game's English names
//      (cars Name2052 -> Name, materials, part / car / track types, colours, vault themes, series + overrides series.en)
//   3. data/i18n/game-zh-en.json   the game's own string tables (strings/CHS_CN vs ENG_US, same string id), for game names
//      the data has no English field for (UGR themes, NPCs, activity types, ...)
// Only entries that occur in the site's texts are written. Chinese left over after replacement is listed in
// data/i18n/missing.json (the patterns in ui-zh-en.json "_patterns" handle text with numbers in it).
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CJK = /[㐀-鿿]/;

// ---- mini program modules (as built, overrides included)
const defs = {};
new Function('define', rd('generated/modules.js'))((n, f) => { defs[n] = f; });
const cache = {};
const res = (from, n) => { if (defs[n]) return n; if (defs[n + '.js']) return n + '.js'; const p = path.posix.normalize(path.posix.join(path.posix.dirname(from), n)); return defs[p] ? p : p + '.js'; };
const load = n => { if (cache[n]) return cache[n].exports; const m = { exports: {} }; cache[n] = m; defs[n](x => load(res(n, x)), m, m.exports, {}); return m.exports; };

const pairs = {};
const keep = new Set(); // always shipped: hand-written entries and game names pages may compose at runtime
const put = (zh, en, force) => {
  if (typeof zh !== 'string' || typeof en !== 'string') return;
  zh = zh.trim(); en = en.trim();
  // hand-written English (force) may keep Chinese proper names, e.g. the WeChat account 极品飞车无极限
  if (!zh || !en || !CJK.test(zh) || (!force && CJK.test(en))) return;
  if (force || !(zh in pairs)) pairs[zh] = en;
};

// 3. game strings (lowest priority, filled first and overwritten below)
const game = JSON.parse(rd('data/i18n/game-zh-en.json'));
const titleCase = s => (s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? s.toLowerCase().replace(/(^|[\s(\-/])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s);
for (const [zh, en] of Object.entries(game)) {
  // one- or two-character game strings are mostly generic UI words whose English depends on the screen (一般 = "So-so",
  // 开启 = "ON"); of those only names are taken (Kim, Tyler)
  if (zh.length <= 2 && !/^[A-Z][a-z]+(?: [A-Z][a-z]+)?$/.test(titleCase(en))) continue;
  put(zh, titleCase(en));
  // the game writes the name dot as ‧ or ．, the site's data as ·
  if (/[‧．•]/.test(zh)) put(zh.replace(/[‧．•]/g, '·'), titleCase(en));
}

// 2. data English fields
const data = load('data/data.js'), parts = load('data/parts.js'), tracks = load('data/tracks.js'), color = load('data/color.js'), series = load('data/series.js');
for (const c of Object.values(data.cars)) {
  put(c.Name2052, c.Name, true); keep.add((c.Name2052 || '').trim());
  const zb = (c.Name2052 || '').split(' ')[0], eb = (c.Name || '').split(' ')[0];
  if (CJK.test(zb) && eb) put(zb, eb);
}
const arr = (a, b) => (a || []).forEach((z, i) => put(z, (b || [])[i], true));
arr(data.Types2052, ['Street', 'Classic', 'Muscle', 'Sports', 'Super', 'Hyper']);
arr(parts.PartTypes2052, (parts.PartTypes1033 || []).map(titleCase));
for (const k of ['TrackTypes', 'WeatherTypes', 'LengthTypes']) arr(tracks[k + '2052'], tracks[k + '1033']);
for (const m of [parts.materials, parts.materials_new]) for (const v of Object.values(m || {})) { put(v.name2052, v.name1033, true); keep.add((v.name2052 || '').trim()); }
for (const v of Object.values(color.colors || {})) put(v.name2052, v.name1033, true);
for (const v of data.vaults || []) { put(v.name2052, titleCase(v.name1033), true); for (const t of v.themes || []) put(t.name2052, titleCase(t.name1033), true); }
for (const s of series.series || []) { put(s.name2052, s.name1033, true); keep.add((s.name2052 || '').trim()); }

// prose by key: data/i18n/vers-en.json (version -> notes), faqs-en.json ([{ q, a }] in data/faqs.js order), stories-en.json (car id -> text)
const opt = f => (fs.existsSync(path.join(ROOT, f)) ? JSON.parse(rd(f)) : {});
{ const v = load('data/vers.js').versinfo, en = opt('data/i18n/vers-en.json'); for (const k of Object.keys(v)) if (en[k]) put(v[k], en[k], true); }
{ const f = load('data/faqs.js').faqs, en = opt('data/i18n/faqs-en.json'); (f || []).forEach((x, i) => { const e = en[i]; if (!e) return; put(x.q, e.q, true); put(x.a, e.a, true); }); }
{ const st = load('data/stories.js').stories, en = opt('data/i18n/stories-en.json'); for (const k of Object.keys(st)) if (en[k]) put(st[k].text, en[k], true); }

// 1. hand-written (highest priority)
const ui = JSON.parse(rd('data/i18n/ui-zh-en.json'));
const patterns = ui._patterns || [];
for (const [zh, en] of Object.entries(ui)) if (zh[0] !== '_') { put(zh, en, true); keep.add(zh.trim()); }

// ---- texts the site can show
const texts = new Set();
const grab = s => { for (const m of s.match(/[㐀-鿿][^"'`<>{}\n\\]*/g) || []) texts.add(m.trim()); };
// comments are never shown: drop them first
const noComments = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1').replace(/<!--[\s\S]*?-->/g, '');
['generated/templates.js', 'assets/shell.js', 'assets/search.js', 'assets/seplan.js', 'assets/series.js', 'assets/sync.js', 'assets/runtime.js'].forEach(f => grab(noComments(rd(f))));
// page scripts (data modules are walked below, field by field)
const src = rd('generated/modules.js');
for (const m of src.split(/(?=^define\(")/m)) {
  const name = (m.match(/^define\("([^"]+)"/) || [])[1] || '';
  if (/^(pages\/|app\.js)/.test(name)) grab(m);
}
// data shown on the pages: every Chinese string value, skipping other locales (*3076 traditional, *1041 Japanese) and
// players' crew names (data/team.js); multi-line prose is one text node on the page, so whole strings are kept
const OTHER = /(3076|1041)$/;
const walk = (v, k) => {
  if (k && OTHER.test(k)) return;
  if (typeof v === 'string') { if (CJK.test(v)) texts.add(v.trim()); }
  else if (Array.isArray(v)) v.forEach(x => walk(x));
  else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
};
for (const n of ['data/activity.js', 'data/data.js', 'data/parts.js', 'data/series.js', 'data/tracks.js', 'data/ses.js', 'data/compareItems.js', 'data/crew.js', 'data/npcs.js', 'data/vers.js', 'data/faqs.js', 'data/stories.js'])
  for (const [k, v] of Object.entries(load(n))) walk(v, k);
{ const u = load('data/under.js'); walk(u.underground); walk(u.underground2); walk((u.UndergroundChapter || [])[0]); }
walk(color.colorType && color.colorType[0]);
for (const v of Object.values(color.colors || {})) walk(v.name2052);

// ---- keep the entries used somewhere, report what stays Chinese
const keys = Object.keys(pairs).sort((a, b) => b.length - a.length);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const big = new RegExp(keys.map(esc).join('|'), 'g');
const long = new RegExp(keys.filter(k => k.length >= 8).map(esc).join('|') || '(?!)', 'g');
const pats = patterns.map(([re, to]) => [new RegExp(re, 'g'), to]);
const used = new Set(), missing = new Set();
for (const t of texts) {
  if (pairs[t]) { used.add(t); continue; }
  let s = t.replace(long, m => { used.add(m); return pairs[m]; });
  for (const [re, to] of pats) s = s.replace(re, (...a) => to.replace(/\$(\d)/g, (m, i) => { const g = a[+i] || ''; if (pairs[g]) { used.add(g); return pairs[g]; } return g; }));
  s = s.replace(big, m => { used.add(m); return pairs[m]; });
  if (CJK.test(s)) missing.add(t);
}
const out = {};
for (const k of keys) if (used.has(k) || keep.has(k)) out[k] = pairs[k];
fs.writeFileSync(path.join(ROOT, 'generated', 'i18n-en.js'),
  '// generated by tools/i18n.js — zh -> en for the English site (assets/i18n.js)\nwindow.__I18N_EN = ' + JSON.stringify({ pairs: out, patterns }) + ';\n');
fs.writeFileSync(path.join(ROOT, 'data', 'i18n', 'missing.json'), JSON.stringify([...missing].sort((a, b) => a.length - b.length), null, 0).replace(/","/g, '",\n"'));
console.log('i18n: %d entries, %d texts still Chinese (data/i18n/missing.json)', Object.keys(out).length, missing.size);
