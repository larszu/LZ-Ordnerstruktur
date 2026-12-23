'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { anwenden } = require('../scripts/signierung.cjs');
const basis = require('../package.json').build;
const env = { CSC_LINK: 'test', CSC_KEY_PASSWORD: 'test', APPLE_API_KEY: '/tmp/test.p8', APPLE_API_KEY_ID: 'test', APPLE_API_ISSUER: 'test' };
test('Developer-ID-Profil schaltet Hardened Runtime und Notarisierung ein', () => {
  const config = anwenden(basis, { entitlements: 'build/entitlements.mac.plist' }, env, () => {});
  assert.equal(config.mac.hardenedRuntime, true);
  assert.equal(config.mac.notarize, true);
  assert.equal(config.mac.entitlements, 'build/entitlements.mac.plist');
  assert.equal(config.mac.identity, undefined);
});
test('öffentlicher Release benutzt dieselbe Signier-Konfiguration und prüft Mac-Pakete', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/release.yml'), 'utf8');
  assert.match(workflow, /npx electron-builder --config electron-builder\.cjs/);
  assert.match(workflow, /macOS Notarisierungsdaten fehlen/);
  assert.match(workflow, /codesign --verify --deep --strict/);
  assert.match(workflow, /xcrun stapler validate/);
});
