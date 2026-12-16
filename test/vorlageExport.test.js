'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('vorlagen/projekt.json ist aktuell (npm run vorlage:export)', async () => {
  const { erzeuge } = await import('../scripts/vorlage-export.mjs');
  const ist = fs.readFileSync(path.join(__dirname, '..', 'vorlagen', 'projekt.json'), 'utf8');
  assert.equal(ist, erzeuge());
});
