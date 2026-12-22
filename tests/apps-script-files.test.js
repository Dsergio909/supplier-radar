// The Apps Script folder ships copies of src/core so the system can be
// installed by pasting files, without Node. This keeps the copies honest.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

for (const name of ['classifier.js', 'compliance.js', 'documents.js', 'messages.js']) {
  test(`apps-script/core_${name} matches src/core/${name}`, () => {
    const source = fs.readFileSync(path.join(root, 'src', 'core', name), 'utf8');
    const copy = fs.readFileSync(path.join(root, 'apps-script', `core_${name}`), 'utf8');
    assert.equal(copy, source, 'run `npm run build:gas` and commit the result');
  });
}

test('the supplier template has every column the guide describes', () => {
  const lines = fs.readFileSync(path.join(root, 'apps-script', 'Proveedores-plantilla.csv'), 'utf8').trim().split('\n');
  const headers = lines[0].split(',');
  for (const guide of ['como-funciona.md', 'how-it-works.md']) {
    const text = fs.readFileSync(path.join(root, 'docs', guide), 'utf8');
    const table = text.slice(text.indexOf('| `id` |'), text.indexOf('`remindedAt`') + 12);
    const columns = table.split('\n').flatMap((row) => row.split('|')[1].match(/\w+/g));
    assert.deepEqual([...columns].sort(), [...headers].sort(), guide);
  }
  for (const line of lines.slice(1)) assert.equal(line.split(',').length, headers.length, line);
});
