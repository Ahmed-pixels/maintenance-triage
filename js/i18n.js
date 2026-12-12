/* =====================================================================
   i18n.js — English / Arabic switch (addition)
   ---------------------------------------------------------------------
   The screens are written in English. When Arabic is chosen:
     • <html> gets lang="ar" and dir="rtl" (the CSS mirrors the layout),
     • every text the app shows is looked up in js/i18n-ar.js — first as
       an exact phrase, then against patterns for text with numbers or
       names — and replaced as it appears (a MutationObserver watches
       the page, so dialogs and messages are translated too).
   Text typed by people (descriptions, notes, reviews, names) is never
   changed. The choice is remembered on this device.
   ===================================================================== */

window.I18N = (function () {
  "use strict";

  const KEY = "mtts_lang";
  const lang = (function () { try { return localStorage.getItem(KEY) === "ar" ? "ar" : "en"; } catch (e) { return "en"; } })();

  /* Elements whose text belongs to users, not to the app. */
  const SKIP = "script,style,textarea,[data-no-i18n],.description-box,.desc,blockquote,.t-quote,.who strong,.user-text";
  const ATTRS = ["placeholder", "aria-label", "title", "alt"];

  let dict = null, patterns = [];

  function load() {
    const D = window.I18N_AR || { strings: {}, patterns: [] };
    dict = D.strings;
    patterns = D.patterns;
  }

  /** Translate one phrase; returns null when nothing matches. */
  function lookup(text) {
    const key = text.replace(/\s+/g, " ").trim();
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
    if (!/[A-Za-z]/.test(key)) return null;          // already Arabic, or only numbers
    for (const [re, to] of patterns) {
      const m = key.match(re);
      if (m) return typeof to === "function" ? to(...m.slice(1)) : key.replace(re, to);
    }
    // "Tenant · Apartment 4B", "#1008 · Assigned" … translate each part.
    if (key.includes("·")) {
      let changed = false;
      const parts = key.split("·").map(p => {
        const t = p.trim(); if (!t) return "";
        const r = lookup(t); if (r !== null) { changed = true; return r; } return t;
      });
      if (changed) return parts.join(" · ").trim();
    }
    return null;
  }

  /** Phrases inside a pattern (category names, statuses…) are translated too. */
  function tr(text) { const r = lookup(text); return r === null ? text : r; }

  function translateText(node) {
    const v = node.nodeValue;
    if (!v || !/[A-Za-z]/.test(v)) return;
    const m = v.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const out = lookup(m[2]);
    if (out !== null && out !== m[2]) node.nodeValue = m[1] + out + m[3];
  }

  function translateAttrs(el) {
    ATTRS.forEach(a => {
      const v = el.getAttribute(a);
      if (v && /[A-Za-z]/.test(v)) { const out = lookup(v); if (out !== null && out !== v) el.setAttribute(a, out); }
    });
  }

  /** Translate everything under root (an element or a text node). */
  function translate(root) {
    if (lang !== "ar" || !root) return;
    if (root.nodeType === 3) {
      if (root.parentElement && !root.parentElement.closest(SKIP)) translateText(root);
      return;
    }
    if (root.nodeType !== 1 || root.closest(SKIP)) return;
    translateAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 1) return n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) { if (n.nodeType === 3) translateText(n); else translateAttrs(n); }
  }

  /** Arabic fonts are only downloaded when Arabic is chosen. */
  function loadArabicFonts() {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Noto+Kufi+Arabic:wght@600;700&display=swap";
    document.head.appendChild(l);
  }

  function start() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    if (lang !== "ar") return;
    load();
    loadArabicFonts();
    document.title = tr(document.title);
    translate(document.body);
    new MutationObserver(list => {
      list.forEach(m => {
        if (m.type === "characterData") translate(m.target);
        else if (m.type === "attributes") { if (m.target.nodeType === 1 && !m.target.closest(SKIP)) translateAttrs(m.target); }
        else m.addedNodes.forEach(translate);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  /** Button that switches language (its own label is never translated). */
  function toggleButton() {
    return lang === "ar"
      ? `<button type="button" class="btn btn-tool" data-lang-toggle data-no-i18n lang="en" dir="ltr">${window.UI.icon("globe")}<span>English</span></button>`
      : `<button type="button" class="btn btn-tool" data-lang-toggle data-no-i18n lang="ar" dir="rtl">${window.UI.icon("globe")}<span>العربية</span></button>`;
  }

  /** Switch and reload, so every screen is drawn again in the new language. */
  function set(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ }
    location.reload();
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-lang-toggle]")) set(lang === "ar" ? "en" : "ar");
  });

  return { lang, start, set, tr, lookup, toggleButton, translate };
})();
