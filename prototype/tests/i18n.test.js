// Every text a player can read has a German entry, with the same gaps to fill.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const i18n = require('../js/i18n.js');
const data = require('../js/data.js');
const de = require('../js/de.js');
const { DESIGNS } = require('../js/hub.js');

const code = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

// The texts written inside t('…') calls, including both branches of a choice.
function calls(source) {
  const found = [];
  const quoted = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g;
  const call = /\bt\(\s*(?:[\w.$!=<>&|() ]+\?\s*)?('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")(?:\s*:\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"))?/g;
  for (const match of source.matchAll(call)) {
    for (const literal of [match[1], match[2]].filter(Boolean)) {
      for (const [, single, double] of literal.matchAll(quoted)) found.push((single ?? double).replace(/\\(.)/g, '$1'));
    }
  }
  return found;
}

const gaps = (text) => (text.match(/\{\w+\}/g) || []).sort().join();

test('every sentence in the code has a German entry', () => {
  const keys = [...calls(code('js/app.js')), ...calls(code('js/core.js'))];
  assert.ok(keys.length > 300, 'found ' + keys.length);
  assert.deepStrictEqual(keys.filter((key) => !(key in de)), []);
});

test('every text of the game data has a German entry', () => {
  const missing = [];
  i18n.eachText(structuredClone(data), (row, key) => { if (!(row[key] in de)) missing.push(row[key]); });
  assert.deepStrictEqual(missing, []);
});

test('words that the game picks at run time have German entries', () => {
  const picked = [...DESIGNS.map((d) => d.name), ...data.tuning.botany.shapes, ...Object.keys(data.tuning.botany.colors),
    ...data.codex.map((entry) => entry.category), ...data.protocols.map((def) => def.category)];
  assert.deepStrictEqual(picked.filter((key) => !(key in de)), []);
});

test('the fixed words of the page have German entries', () => {
  const body = code('index.html').split('<body>')[1].replace(/<script[^>]*><\/script>/g, '');
  const words = [...body.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim())
    .concat([...body.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]))
    .filter((word) => /[A-Za-z]{2}/.test(word) && word !== 'Deutsch');
  assert.deepStrictEqual(words.filter((key) => !(key in de)), []);
});

test('German entries keep the gaps of their English sentence', () => {
  const broken = Object.entries(de).filter(([english, german]) => gaps(english) !== gaps(german));
  assert.deepStrictEqual(broken, []);
});

test('t fills the gaps and falls back to English', () => {
  i18n.use('de', de);
  assert.strictEqual(i18n.t('Wait {time}', { time: '3 s' }), 'Warte 3 s');
  assert.strictEqual(i18n.t('Not in the dictionary'), 'Not in the dictionary');
  assert.strictEqual(i18n.num(1.25, 2), '1,25');
  i18n.use('en');
  assert.strictEqual(i18n.t('Wait {time}', { time: '3 s' }), 'Wait 3 s');
});

test('the dictionary names each sentence only once', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', '..', 'SourceData', 'Localization', 'de.json'), 'utf8');
  const names = [...raw.matchAll(/^\s*("(?:\\.|[^"\\])*")\s*:/gm)].map((match) => match[1]);
  assert.deepStrictEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
});
