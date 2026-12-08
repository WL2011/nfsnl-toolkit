/*
 * English site (sidebar 中文 / EN; stored as the mini program's langMode = 2). Loaded only in English mode, after
 * generated/i18n-en.js (zh -> en table built by tools/i18n.js: game names in their original English, site text translated).
 * Every text node and the placeholder / title / aria-label / alt attributes are translated as they are rendered:
 *   exact table hit -> patterns with numbers (_patterns in data/i18n/ui-zh-en.json) -> longest-match replacement of known
 *   terms inside the text. Chinese punctuation becomes English punctuation. Anything still Chinese is collected in
 *   window.__i18nMissing (a Set) so it can be added to the table.
 */
(function () {
  'use strict';
  const D = window.__I18N_EN;
  if (!D) return;
  const CJK = /[㐀-鿿]/;
  // text worth touching: Chinese characters, or Chinese punctuation left alone in its own text node (e.g. a lone 。)
  const ZH = /[\u3000-\u303f\u3400-\u9fff\uff01-\uff60]/;
  const P = D.pairs;
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const keys = Object.keys(P).sort((a, b) => b.length - a.length);
  const BIG = new RegExp(keys.map(esc).join('|'), 'g');
  // long entries (whole sentences) are replaced before the number patterns, which would otherwise cut into them
  const LONG = new RegExp(keys.filter(k => k.length >= 8).map(esc).join('|') || '(?!)', 'g');
  // pages that cut long text and add "..." (e.g. the SE story preview): look the start up among long entries
  const PROSE = keys.filter(k => k.length > 60);
  const PATS = (D.patterns || []).map(([re, to]) => [new RegExp(re, 'g'), to]);
  const PUNCT = [[/：/g, ': '], [/，/g, ', '], [/、/g, ', '], [/。/g, '. '], [/！/g, '! '], [/？/g, '? '], [/；/g, '; '],
    [/（/g, ' ('], [/）/g, ') '], [/【/g, '['], [/】/g, ']'], [/[「」『』]/g, '"'], [/[“”]/g, '"'], [/[‘’]/g, "'"], [/…/g, '...'], [/～/g, '~'], [/　/g, ' ']];
  const MARK = '\u0001';
  const missing = window.__i18nMissing = new Set();
  const memo = new Map();

  // replaced words get a marker on both sides; a marker between two letters / digits becomes a space
  const join = s => s.replace(new RegExp('([A-Za-z0-9.%)\\]])' + MARK + '+(?=[A-Za-z0-9(\\[])', 'g'), '$1 ')
    .replace(new RegExp('([A-Za-z0-9.%)\\]])' + MARK + '+', 'g'), '$1').replace(new RegExp(MARK + '+([A-Za-z0-9(\\[])', 'g'), '$1')
    .replace(new RegExp(MARK, 'g'), '');
  const word = w => (P[w] !== undefined ? P[w] : null);

  function tr(s) {
    if (!ZH.test(s)) return s;
    if (memo.has(s)) return memo.get(s);
    const t = s.trim(), lead = s.slice(0, s.indexOf(t)), tail = s.slice(s.indexOf(t) + t.length);
    let o;
    const cut = /(\.\.\.|…)$/.test(t) && t.length > 40 ? PROSE.find(k => k.startsWith(t.replace(/(\.\.\.|…)$/, ''))) : null;
    if (word(t) !== null) o = word(t);
    else if (cut) o = P[cut];
    else {
      o = t.replace(LONG, m => MARK + P[m] + MARK);
      for (const [re, to] of PATS) o = o.replace(re, (...a) => MARK + to.replace(/\$(\d)/g, (m, i) => { const g = a[+i] || ''; const w = word(g); return w !== null ? w : (CJK.test(g) ? tr(g) : g); }) + MARK);
      o = o.replace(BIG, m => MARK + P[m] + MARK);
      o = join(o);
      for (const [re, to] of PUNCT) o = o.replace(re, to);
      o = o.replace(/ {2,}/g, ' ').replace(/ ([,.;:!?)\]])/g, '$1').replace(/([([]) /g, '$1').trim();
      if (CJK.test(o)) missing.add(t);
    }
    const r = lead + o + tail;
    memo.set(s, r);
    return r;
  }
  window.__tr = tr;

  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1 };
  // what we last wrote into a node / attribute: seeing it again (our own mutation) is not translated again, so text
  // that stays partly Chinese can't loop
  const wrote = new WeakMap();
  function visit(n) {
    if (n.nodeType === 3) {
      const v = n.nodeValue;
      if (v && ZH.test(v) && wrote.get(n) !== v) { const t = tr(v); wrote.set(n, t); if (t !== v) n.nodeValue = t; }
      return;
    }
    if (n.nodeType !== 1 || SKIP[n.tagName] || (n.closest && n.closest('[data-no-i18n]'))) return;
    for (const a of ATTRS) {
      const v = n.getAttribute(a);
      if (v && ZH.test(v)) { const w = wrote.get(n) || {}; if (w[a] !== v) { const t = tr(v); w[a] = t; wrote.set(n, w); if (t !== v) n.setAttribute(a, t); } }
    }
    for (let c = n.firstChild; c; c = c.nextSibling) visit(c);
  }
  function start() {
    document.documentElement.lang = 'en';
    visit(document.body);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') visit(m.target);
        else if (m.type === 'attributes') visit(m.target);
        else m.addedNodes.forEach(visit);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    const t = document.title; if (CJK.test(t)) document.title = tr(t);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
