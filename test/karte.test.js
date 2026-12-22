'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const js = fs.readFileSync(require.resolve('../src/renderer/karte'), 'utf8');
const bereit = { name: 'Arbeit', aktiv: true, angeschlossen: true, fehlend: 0, gesamt: 1 };
const archiv = { name: 'Archiv', aktiv: true, angeschlossen: false, fehlend: null };
const feld = () => {
  const kinder = [];
  return { value: '', kinder, append() {}, appendChild(k) { kinder.push(k); }, addEventListener() {} };
};

async function kartenfenster(ziele, geplant = 1, auslassungen = []) {
  const felder = new Map();
  const holen = (id) => {
    if (!felder.has(id)) felder.set(id, feld());
    return felder.get(id);
  };
  await vm.runInNewContext(js, {
    document: { getElementById: holen, createElement: feld },
    location: { search: '?pfad=%2Ftestkarte' },
    URLSearchParams,
    themaStarten: async () => {},
    lz: {
      aufKarteFortschritt() {},
      zieleStand: async () => ({}),
      karteStand: async () => ({ ok: true, geplant, gefunden: geplant, ziele, auslassungen }),
    },
  });
  return { satz: holen('satz').textContent, art: holen('satz').className, knopf: holen('btnSichern'), auslassungen: holen('auslassungen') };
}

test('fehlendes aktives Archiv bleibt sichtbar, auch wenn die Vorschau auf einem Ziel passt', async () => {
  const ui = await kartenfenster([bereit, archiv]);
  assert.match(ui.satz, /Vorschau.*Datum und Größe.*Nicht angeschlossen: Archiv.*Nicht formatieren/);
  assert.equal(ui.art, 'satz satz-warnung');
  assert.equal(ui.knopf.disabled, false);
});

test('zwei passende Ziele sind kein Nachweis einer vollständigen Karte', async () => {
  const ui = await kartenfenster([bereit, { ...bereit, name: 'Archiv' }]);
  assert.match(ui.satz, /Datum und Größe.*Keine vollständige Kartenprüfung.*Nicht formatieren/);
  assert.equal(ui.art, 'satz satz-info');
  assert.equal(ui.knopf.disabled, false);
});

test('abweichende Dateien können weiterhin auf nur ein Ziel kopiert werden', async () => {
  const ui = await kartenfenster([{ ...bereit, fehlend: 1 }, archiv]);
  assert.match(ui.satz, /1 von 1.*Nicht angeschlossen: Archiv.*Nicht formatieren/);
  assert.equal(ui.knopf.disabled, false);
  assert.equal(ui.knopf.textContent, 'Auf Arbeit sichern');
});

test('ohne geplante Medien oder angeschlossene Ziele bleibt Sichern gesperrt', async () => {
  const leer = await kartenfenster([bereit], 0);
  assert.match(leer.satz, /Original behalten/);
  assert.equal(leer.knopf.disabled, true);
  const getrennt = await kartenfenster([archiv]);
  assert.match(getrennt.satz, /kein Ziel angeschlossen.*Nicht formatieren/);
  assert.equal(getrennt.knopf.disabled, true);
});

test('Ausgelassenes steht im Fenster und verhindert eine beruhigende Farbe', async () => {
  const text = 'Nicht erfasst und nicht kopiert: 1 weiterer Eintrag (C0001M01.XML).';
  const ui = await kartenfenster([bereit], 1, [text]);
  assert.equal(ui.art, 'satz satz-warnung');
  assert.deepEqual(ui.auslassungen.kinder.map((k) => k.textContent), [text]);
  assert.equal(ui.auslassungen.hidden, false);
  const ohne = await kartenfenster([bereit]);
  assert.equal(ohne.auslassungen.hidden, true);
  const nurBegleit = await kartenfenster([bereit], 0, [text]);
  assert.equal(nurBegleit.art, 'satz satz-warnung', 'auch ohne Medien ist die Karte nicht leer');
});
