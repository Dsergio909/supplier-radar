const test = require('node:test');
const assert = require('node:assert/strict');
const { supplierStatus, summarize, STATUSES } = require('../src/core/compliance');
const { suppliers, TODAY } = require('../src/data/sample');

const base = { contractEnd: '2027-12-31', docsRequestedAt: null, docsReceivedAt: null };

test('expired contract wins over everything else', () => {
  const s = { ...base, contractEnd: '2026-09-01', docsRequestedAt: '2026-08-01' };
  assert.deepEqual(supplierStatus(s, '2026-09-29'), {
    status: 'expired', daysLeft: -28, reason: { code: 'contract-ended', days: 28 }
  });
});

test('accepts Date objects as well as ISO strings', () => {
  const s = { ...base, contractEnd: new Date(2026, 9, 10) };
  assert.equal(supplierStatus(s, new Date(2026, 8, 29, 23, 59)).daysLeft, 11);
});

test('unanswered request becomes at-risk only after the grace period', () => {
  const s = { ...base, docsRequestedAt: '2026-09-22' };
  assert.equal(supplierStatus(s, '2026-09-29').status, 'pending', 'still in time, but not up to date');
  assert.equal(supplierStatus(s, '2026-09-30').status, 'at-risk');
});

test('documents received before the latest request do not count', () => {
  const s = { ...base, docsRequestedAt: '2026-09-01', docsReceivedAt: '2026-08-15' };
  assert.equal(supplierStatus(s, '2026-09-29').status, 'at-risk');
  s.docsReceivedAt = '2026-09-03';
  assert.equal(supplierStatus(s, '2026-09-29').status, 'active');
});

test('expiring window is inclusive and configurable', () => {
  const s = { ...base, docsReceivedAt: '2026-09-01', contractEnd: '2026-10-29' };
  assert.equal(supplierStatus(s, '2026-09-29').status, 'expiring');
  assert.equal(supplierStatus(s, '2026-09-29', { expiringWithinDays: 15 }).status, 'active');
});

test('summary counts, orders by urgency and flags stale manual statuses', () => {
  const summary = summarize(suppliers, TODAY);
  assert.deepEqual(summary.counts, { expired: 1, 'at-risk': 4, expiring: 2, pending: 1, active: 1 });
  assert.equal(summary.rows[0].status, 'expired');
  assert.deepEqual(summary.rows.map((r) => r.status), [...summary.rows.map((r) => r.status)].sort(
    (a, b) => STATUSES.indexOf(a) - STATUSES.indexOf(b)
  ));
  const stale = summary.rows.filter((r) => r.staleManualStatus).map((r) => r.supplier.id).sort();
  assert.deepEqual(stale, ['S01', 'S02', 'S03', 'S04', 'S05', 'S06']);
});

// ---------- Documents by type and reminders ----------
const { documentChecklist, missingDocuments, documentUpdates, needsReminder } = require('../src/core/compliance');
const tracked = { ...base, docsRequestedAt: '2026-09-10', rutAt: null, chamberAt: null, bankLetterAt: null, policyAt: null, remindedAt: null };

test('per-document columns: only documents that answer the latest request count', () => {
  const s = { ...tracked, rutAt: '2026-09-12', chamberAt: '2026-08-01', policyAt: '2026-01-01' };
  assert.deepEqual(missingDocuments(s), ['chamber', 'bank-letter']);
  const list = documentChecklist(s);
  assert.deepEqual(list.map((d) => [d.type, d.ok, d.required]),
    [['rut', true, true], ['chamber', false, true], ['bank-letter', false, true], ['policy', false, false]]);
});

test('partial documents keep the supplier at risk, with how many are missing', () => {
  const s = { ...tracked, rutAt: '2026-09-12' };
  assert.deepEqual(supplierStatus(s, '2026-09-29').reason, { code: 'missing-docs', count: 2, days: 19 });
  const done = { ...s, chamberAt: '2026-09-20', bankLetterAt: '2026-09-20' };
  assert.equal(supplierStatus(done, '2026-09-29').status, 'active');
});

test('without per-document columns the old docsReceivedAt rule still applies', () => {
  assert.equal(supplierStatus({ ...base, docsRequestedAt: '2026-09-10', docsReceivedAt: '2026-09-12' }, '2026-09-29').status, 'active');
  assert.deepEqual(supplierStatus(base, '2026-09-29'), { status: 'pending', daysLeft: 458, reason: { code: 'not-requested' } });
});

test('document updates only move dates forward', () => {
  const s = { ...tracked, rutAt: '2026-09-20' };
  assert.deepEqual(documentUpdates(s, ['rut', 'chamber', 'unknown'], '2026-09-15'), { chamberAt: '2026-09-15', docsReceivedAt: '2026-09-15' });
  assert.deepEqual(documentUpdates(s, [], '2026-09-15'), {});
});

test('reminders: only overdue suppliers, at most once a week, never on expired contracts', () => {
  assert.equal(needsReminder(tracked, '2026-09-15'), false, 'still inside the grace period');
  assert.equal(needsReminder(tracked, '2026-09-29'), true);
  assert.equal(needsReminder({ ...tracked, remindedAt: '2026-09-25' }, '2026-09-29'), false);
  assert.equal(needsReminder({ ...tracked, remindedAt: '2026-09-22' }, '2026-09-29'), true);
  assert.equal(needsReminder({ ...tracked, contractEnd: '2026-09-01' }, '2026-09-29'), false);
});

// ---------- A document's age is measured when it arrives, not today ----------
const RULES = { rut: 30, chamber: 30, 'bank-letter': 30 };
const on = (today) => ({ today, maxAgeDays: RULES });
const issued = { ...base, docsRequestedAt: '2026-09-20', docsReceivedAt: '2026-09-29',
  rutAt: '2026-09-24', chamberAt: '2026-09-25', bankLetterAt: '2026-09-26' };

test('a supplier that delivered recent documents stays up to date on day 31, and after', () => {
  for (const day of ['2026-09-29', '2026-10-24', '2026-10-30', '2027-03-01']) {
    assert.deepEqual(missingDocuments(issued, on(day)), [], day);
    assert.equal(supplierStatus(issued, day, on(day)).status, 'active', day);
    assert.equal(needsReminder({ ...issued, remindedAt: null }, day, on(day)), false, day);
  }
  const rut = documentChecklist(issued, on('2026-12-31'))[0];
  assert.deepEqual([rut.ageDays, rut.ageFrom, rut.tooOld], [5, 'received', false]);
});

test('a document that was already too old when it arrived does not count', () => {
  const s = { ...issued, chamberAt: '2026-08-29' }; // 31 days before it arrived
  assert.deepEqual(missingDocuments(s, on('2026-09-29')), ['chamber']);
  assert.equal(supplierStatus(s, '2026-09-29', on('2026-09-29')).status, 'at-risk');
  assert.deepEqual(missingDocuments({ ...issued, chamberAt: '2026-08-30' }, on('2026-09-29')), [], 'exactly 30 days is fine');
});

test('documents that arrive in several emails keep their own arrival day', () => {
  let s = { ...tracked, docsRequestedAt: '2026-09-01' };
  Object.assign(s, documentUpdates(s, ['rut'], '2026-08-25', '2026-09-03'));
  Object.assign(s, documentUpdates(s, ['chamber'], '2026-10-08', '2026-10-10'));
  Object.assign(s, documentUpdates(s, ['bank-letter'], '2026-10-08', '2026-10-10'));
  assert.deepEqual([s.rutAt, s.rutReceivedAt, s.chamberReceivedAt, s.docsReceivedAt], ['2026-08-25', '2026-09-03', '2026-10-10', '2026-10-10']);
  assert.deepEqual(missingDocuments(s, on('2026-10-10')), [], 'the RUT was 9 days old when it came, not 46');
});

test('a new request measures again: last year\'s documents do not answer it, last week\'s do', () => {
  const again = { ...issued, docsRequestedAt: '2027-09-20' };
  assert.deepEqual(missingDocuments(again, on('2027-09-21')), ['rut', 'chamber', 'bank-letter']);
  assert.equal(supplierStatus(again, '2027-09-21', on('2027-09-21')).status, 'pending');
  const soon = documentChecklist({ ...issued, docsRequestedAt: '2026-10-05' }, on('2026-12-31'))[0];
  assert.deepEqual([soon.ok, soon.ageDays, soon.ageFrom], [true, 11, 'requested']);
});

test('without an arrival date the age is measured today', () => {
  const s = { ...issued, docsReceivedAt: null };
  assert.equal(documentChecklist(s, on('2026-10-24'))[0].ok, true);
  assert.deepEqual([documentChecklist(s, on('2026-10-25'))[0].ok, documentChecklist(s, on('2026-10-25'))[0].ageFrom], [false, 'today']);
});

test('"up to date" always means every required document is in', () => {
  const s = { ...issued, docsRequestedAt: '2026-09-26', chamberAt: null };
  assert.deepEqual(supplierStatus(s, '2026-09-29', on('2026-09-29')),
    { status: 'pending', daysLeft: 458, reason: { code: 'waiting-docs', count: 1, days: 3, max: 7 } });
  assert.deepEqual(supplierStatus({ ...tracked, docsRequestedAt: null }, '2026-09-29').reason, { code: 'not-requested' });
  for (const offset of [0, 31, 60, 120]) {
    const day = new Date(Date.parse(TODAY) + offset * 864e5).toISOString().slice(0, 10);
    summarize(suppliers, day, on(day)).rows.filter((r) => r.status === 'active').forEach((r) => assert.deepEqual(r.missing, [], r.supplier.id));
  }
});
