// The player's language. English is the source: every English sentence is its own key.
// German comes from js/de.js, which is built from SourceData/Localization/de.json.
(function (root) {
  'use strict';

  // Which fields of the game data a player reads. Everything else (ids, rows, rules) stays as it is.
  const FIELDS = {
    resources: ['name'], machines: ['name'], sectors: ['name'], routes: ['summary'],
    geneSteps: ['name', 'what', 'why', 'action', 'easy', 'button'],
    journey: ['chapter', 'title', 'how'], tutorial: ['text'],
    flora: ['name'], research: ['name', 'text'], contracts: ['text'], achievements: ['name', 'text'],
    worldEvents: ['name', 'message'], story: ['title', 'text'], decor: ['name', 'text'],
    codex: ['title', 'text', 'hint'], protocols: ['title', 'intro', 'hint', 'steps.text', 'steps.why'],
    minerals: ['name', 'streak', 'luster', 'magnet', 'acid', 'color', 'fact'], sounds: ['name'],
  };

  let lang = 'en';
  let table = {};

  function use(code, dictionary) {
    lang = code;
    table = dictionary || {};
  }

  // `t('Wait {time}', { time })` looks up the whole sentence and then fills the gaps.
  function t(text, vars) {
    const found = Object.prototype.hasOwnProperty.call(table, text) ? table[text] : text;
    return vars ? found.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? vars[key] : match)) : found;
  }

  // Decimals are written with a comma in German.
  const num = (value, digits) => (lang === 'de' ? value.toFixed(digits).replace('.', ',') : value.toFixed(digits));

  // Calls `change(holder, key)` for every text a player reads in the data.
  function eachText(data, change) {
    const visit = (row, path) => {
      const [head, ...rest] = path;
      if (row[head] === undefined) return;
      if (rest.length) return row[head].forEach((part) => visit(part, rest));
      if (typeof row[head] === 'string' && row[head]) change(row, head);
    };
    for (const [name, fields] of Object.entries(FIELDS)) {
      for (const row of Object.values(data[name] || {})) fields.forEach((field) => visit(row, field.split('.')));
    }
    for (const key of Object.keys(data.help || {})) change(data.help, key);
  }

  function localize(data) {
    if (lang !== 'en') eachText(data, (row, key) => { row[key] = t(row[key]); });
    return data;
  }

  // The fixed words of the page itself.
  function translatePage(doc) {
    doc.documentElement.lang = lang;
    if (lang === 'en') return;
    const walker = doc.createTreeWalker(doc.body, 4 /* text nodes */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue.trim();
      if (text && node.parentNode.nodeName !== 'SCRIPT') node.nodeValue = node.nodeValue.replace(text, () => t(text));
    }
    for (const name of ['aria-label', 'title', 'placeholder']) {
      for (const node of doc.querySelectorAll('[' + name + ']')) node.setAttribute(name, t(node.getAttribute(name)));
    }
  }

  const PREFS_KEY = 'sib.prefs.v1';

  // The language asked for in the address, chosen before, or else the browser's own.
  function preferred(page) {
    let saved = null;
    try { saved = JSON.parse(page.localStorage.getItem(PREFS_KEY))?.lang; } catch (error) { /* no choice yet */ }
    const asked = new URLSearchParams(page.location.search).get('lang');
    return [asked, saved, (page.navigator.language || '').slice(0, 2)].find((code) => code === 'de' || code === 'en')
      || 'en';
  }

  const api = { t, num, use, localize, eachText, translatePage, preferred, FIELDS, get lang() { return lang; } };
  if (typeof module !== 'undefined') module.exports = api;
  else {
    root.SIB_I18N = api;
    const code = preferred(root);
    use(code, code === 'de' ? root.SIB_DE : null);
    translatePage(root.document);
  }
})(this);
