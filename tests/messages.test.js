const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyEmail } = require('../src/core/classifier');
const { summarize } = require('../src/core/compliance');
const { explain, format, has, LANGS } = require('../src/core/messages');
const { suppliers, inbox, TODAY } = require('../src/data/sample');

test('explains a confirmed match in both languages', () => {
  const result = classifyEmail(inbox[0], suppliers);
  assert.equal(explain(result, 'es'), 'remitente registrado, cita el contrato CT-2026-014');
  assert.equal(explain(result, 'en'), 'registered sender, references contract CT-2026-014');
});

test('explains review cases with reason and evidence', () => {
  const weak = classifyEmail(inbox.find((m) => m.id === 'E5'), suppliers);
  assert.equal(explain(weak, 'es'), 'solo evidencia débil: el nombre coincide en 100%');
  const tie = classifyEmail(inbox.find((m) => m.id === 'E4'), suppliers);
  assert.equal(explain(tie, 'en'), '2 suppliers tie at medium confidence');
  assert.equal(explain(tie, 'es'), '2 proveedores empatan con confianza media');
});

test('every code produced on the sample data has a template in every language', () => {
  const items = [];
  for (const email of inbox) {
    const r = classifyEmail(email, suppliers);
    if (r.reason) items.push(r.reason);
    r.candidates.forEach((c) => items.push(...c.evidence));
  }
  for (const offset of [0, 60, 400]) {
    const day = new Date(Date.parse(TODAY) + offset * 864e5).toISOString().slice(0, 10);
    summarize(suppliers, day).rows.forEach((row) => items.push(row.reason));
  }
  for (const lang of LANGS) {
    for (const item of items) assert.ok(has(lang, item.code), `${lang} is missing "${item.code}"`);
  }
});

test('unknown language falls back to English', () => {
  assert.equal(format({ code: 'up-to-date' }, 'fr'), 'up to date');
});

test('one day is a day, not "1 days"', () => {
  assert.equal(format({ code: 'contract-ended', days: 1 }, 'es'), 'contrato vencido hace 1 día');
  assert.equal(format({ code: 'contract-ended', days: 2 }, 'es'), 'contrato vencido hace 2 días');
  assert.equal(format({ code: 'docst-ok-age', days: 1, max: 30 }, 'es'), 'vigente: expedido hace 1 día (máximo 30)');
  assert.equal(format({ code: 'docst-ok-age', days: 0, max: 30 }, 'es'), 'vigente: expedido hace 0 días (máximo 30)');
  assert.equal(format({ code: 'days-left', days: 1 }, 'es'), 'queda 1 día de contrato');
  assert.equal(format({ code: 'missing-docs', count: 1, days: 9 }, 'es'), 'falta 1 documento tras 9 días');
  assert.equal(format({ code: 'waiting-docs', count: 1, days: 3, max: 7 }, 'es'), 'esperando 1 documento: van 3 de 7 días de plazo');
  assert.equal(format({ code: 'contract-ended', days: 1 }, 'en'), 'contract ended 1 day ago');
  assert.equal(format({ code: 'missing-docs', count: 2, days: 1 }, 'en'), '2 documents missing after 1 day');
});

test('no template is left with a hanging {placeholder}', () => {
  const values = { days: 1, count: 1, max: 30, contractId: 'CT-1', domain: 'a.example', real: 'b.example', percent: 90, tier: 'low', date: '2026-09-29', phrases: 'x' };
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'core', 'messages.js'), 'utf8');
  const codes = [...source.matchAll(/^ {6}'([a-z-]+)': '/gm)].map((m) => m[1]);
  assert.ok(codes.length > 60);
  for (const lang of LANGS) for (const code of codes) assert.doesNotMatch(format({ code, ...values }, lang), /[{}|]/, `${lang} ${code}`);
});
