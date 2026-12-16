/* Anoikis Traveler v3 · languages (EN, FR, DE, ES)
   The pages are written in English. This file translates what is on screen, as it appears:
   - text and the title / placeholder / aria-label of every element, matched on the whole English phrase;
   - a few phrases with numbers or names in them, through patterns (RX).
   The choice is kept in localStorage "at.lang", shared with the home page and the guide. */
(function(){
const LANGS = ['en', 'fr', 'de', 'es'];
const pick = () => {
  const q = new URLSearchParams(location.search).get('lang'); if (LANGS.includes(q)) return q;
  try{ const s = localStorage.getItem('at.lang'); if (LANGS.includes(s)) return s; }catch(e){}
  for (const l of navigator.languages || [navigator.language || 'en']){ const c = String(l).slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
  return 'en';
};
const lang = pick();

// English → [fr, de, es]
// The dictionary (English → [fr, de, es] and patterns) is in v3/i18n-dict.js, loaded only when the language is not English (16/12/2026).
let D = {}, RX = [];
const SRC = (document.currentScript && document.currentScript.src) || '/v3/i18n.js';
const dictReady = lang === 'en' ? Promise.resolve() : new Promise(res => {
  const s = document.createElement('script'); s.src = SRC.replace(/i18n\.js(\?|$)/, 'i18n-dict.js$1');
  s.onload = () => { const d = window.__I18N_DICT; if (d){ D = d.D; RX = d.RX; } res(); }; s.onerror = () => res();
  (document.head || document.documentElement).appendChild(s);
});
const li = { fr:0, de:1, es:2 }[lang];
function t(s){
  if (lang === 'en' || s == null) return s;
  const k = String(s), m = k.match(/^(\s*)([\s\S]*?)(\s*)$/), core = m[2];
  if (!core) return k;
  const d = D[core]; if (d) return m[1] + d[li] + m[3];
  for (const r of RX){ const x = core.match(r[0]); if (x) return m[1] + core.replace(r[0], r[1 + li]) + m[3]; }
  return k;
}
const ATTRS = ['title', 'placeholder', 'aria-label'];
function walk(root){
  if (lang === 'en' || !root) return;
  if (root.nodeType === 3){ const v = root.nodeValue, n = t(v); if (n !== v) root.nodeValue = n; return; }
  if (root.nodeType !== 1 || root.closest && root.closest('[data-noi18n],svg,script,style')) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode:n => n.nodeType === 1 && (n.matches('svg,script,style,[data-noi18n]')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n = root;
  do{
    if (n.nodeType === 3){ const v = n.nodeValue; if (/[A-Za-z]/.test(v)){ const x = t(v); if (x !== v) n.nodeValue = x; } }
    else for (const a of ATTRS){ const v = n.getAttribute(a); if (v){ const x = t(v); if (x !== v) n.setAttribute(a, x); } }
  } while ((n = tw.nextNode()));
}
let obs = null;
function start(){
  document.documentElement.lang = lang;
  if (lang === 'en') return;
  walk(document.body);
  obs = new MutationObserver(ms => { for (const m of ms){
    if (m.type === 'characterData') walk(m.target);
    else if (m.type === 'attributes') walk(m.target.nodeType === 1 ? m.target : null);
    else m.addedNodes.forEach(walk); } });
  obs.observe(document.body, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:ATTRS });
}
function set(l){ if (!LANGS.includes(l) || l === lang) return; try{ localStorage.setItem('at.lang', l); }catch(e){} const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString(); }
// the four buttons: <span data-langs></span>
function buttons(){ document.querySelectorAll('[data-langs]').forEach(box => { box.innerHTML = LANGS.map(l => `<button type="button" data-l="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join(''); box.querySelectorAll('[data-l]').forEach(b => b.onclick = () => set(b.dataset.l)); }); }
window.I18N = { lang, t, set, walk, buttons, LANGS, ready:dictReady };
const go = () => dictReady.then(start);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { buttons(); go(); }); else { buttons(); go(); }
})();
