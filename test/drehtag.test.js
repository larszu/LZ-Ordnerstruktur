'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const drehtag = require('../src/core/drehtag');
const kameras = require('../src/core/kameras');
const { buildImportPlan, schemaListe } = require('../src/core/importPlan');
const { sichereAufZiel, leseInfos } = require('../src/core/importRun');

const FX3 = { Model: 'ILME-FX3', SerialNumber: '12344471', CreateDate: '2026-10-22 09:30:00' };
const R5 = { Model: 'EOS R5', SerialNumber: '99', DateTimeOriginal: '2026-10-22 08:00:00' };

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-dreh-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('sammleKunden findet Kunden über Ziele und Jahre, ohne den Datumsbaum', (t) => {
  const dir = temp(t);
  for (const p of ['A/2025/Müller Bau', 'A/2026/Müller Bau', 'A/2026/202610/20261022', 'B/2024/Zoo', 'B/2026/.versteckt', 'B/Sonstiges/Kein Kunde']) {
    fs.mkdirSync(path.join(dir, p), { recursive: true });
  }
  fs.writeFileSync(path.join(dir, 'A/2026/datei.txt'), '');
  assert.deepEqual(drehtag.sammleKunden([path.join(dir, 'A'), path.join(dir, 'B'), path.join(dir, 'fehlt')]), [
    { name: 'Müller Bau', jahre: ['2026', '2025'] },
    { name: 'Zoo', jahre: ['2024'] },
  ]);
});

test('andere Schreibweise desselben Kunden fällt auf, die gleiche und fremde nicht', () => {
  const kunden = [{ name: 'Müller Bau', jahre: ['2025'] }, { name: 'Café Groß', jahre: ['2025'] }];
  for (const s of ['Mueller Bau', 'müller-bau', 'MÜLLERBAU', 'Mu\u0308ller  bau']) {
    assert.equal(drehtag.andereSchreibweise(s, kunden), 'Müller Bau', s);
  }
  assert.equal(drehtag.andereSchreibweise('Cafe Gross', kunden), 'Café Groß');
  assert.equal(drehtag.andereSchreibweise('Müller Bau', kunden), '');
  assert.equal(drehtag.andereSchreibweise('Muller Bau', kunden), '');
  assert.equal(drehtag.andereSchreibweise('', kunden), '');
});

test('aeltestesDatum: Metadaten gehen vor Name, Name vor Änderungsdatum', () => {
  const s = (tag, quelle) => ({ ts: new Date(2026, 9, tag, 12), quelle });
  assert.equal(drehtag.aeltestesDatum([s(24, 'exif'), s(22, 'exif'), s(3, 'mtime'), s(5, 'name')]), '2026-10-22');
  assert.equal(drehtag.aeltestesDatum([s(3, 'mtime'), s(5, 'name')]), '2026-10-05');
  assert.equal(drehtag.aeltestesDatum([]), '');
});

test('pruefe nennt, was fehlt, und macht aus Eingaben sichere Ordnernamen', () => {
  assert.equal(drehtag.pruefe({}).fehler, 'Noch offen: Kunde, Name des Drehs, Datum.');
  assert.match(drehtag.pruefe({ kunde: 'A', name: 'B', datum: '2026-02-31' }).fehler, /Datum/);
  assert.match(drehtag.pruefe({ kunde: '202610', name: 'B', datum: '2026-02-01' }).fehler, /Monatsordner/);
  assert.match(drehtag.pruefe({ kunde: '..', name: 'B', datum: '2026-02-01' }).fehler, /Kunde/);
  const p = drehtag.pruefe({ kunde: '../../x', name: 'a/b', datum: '2026-10-22' });
  assert.equal(p.fehler, '');
  assert.ok(!/[/\\]/.test(p.kunde + p.name) && !p.kunde.startsWith('.'));
});

test('der Plan legt nach Kunde, Drehtag, Art und Kamera ab', () => {
  const dateien = [
    { pfad: '/k/C0001.MP4', name: 'C0001.MP4', exif: FX3, art: 'video' },
    { pfad: '/k/C0002.MP4', name: 'C0002.MP4', exif: { ...FX3, CreateDate: '2026-10-23 00:10:00' }, art: 'video' },
    { pfad: '/k/IMG_1.CR3', name: 'IMG_1.CR3', exif: R5, art: 'bild' },
    { pfad: '/k/20261022_1.jpg', name: '20261022_1.jpg', exif: null, art: 'bild' },
  ];
  const ktx = {
    drehtag: { kunde: 'Müller Bau', name: 'Imagefilm', datum: '2026-10-22' },
    kameras: [{ id: '12344471', name: 'FX3 A' }],
  };
  const { plan } = buildImportPlan({ dateien, schema: 'drehtag', ktx });
  const basis = '2026/Müller Bau/20261022_Imagefilm';
  assert.deepEqual(Object.fromEntries(plan.map((s) => [s.zielName, s.zielRel])), {
    'C0001.MP4': `${basis}/Video/FX3 A`,
    // Nach Mitternacht gehört noch zum selben Drehtag.
    'C0002.MP4': `${basis}/Video/FX3 A`,
    'IMG_1.CR3': `${basis}/Foto/EOS R5`,
    '20261022_1.jpg': `${basis}/Foto`,
  });
  assert.equal(buildImportPlan({ dateien, schema: 'drehtag', ktx: {} }).plan.length, 0);
  assert.ok(!schemaListe().some((s) => s.key === 'drehtag'), 'das Importfenster bietet das Schema nicht an');
});

test('baum markiert neue Ordner je Ziel und zählt Dateien nur dort, wo sie liegen', (t) => {
  const dir = temp(t);
  const ziele = ['A', 'B'].map((name) => ({ name, pfad: path.join(dir, name) }));
  fs.mkdirSync(path.join(dir, 'A/2026/Kunde'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'B/2026'), { recursive: true });
  const plan = ['2026/Kunde/T/Video', '2026/Kunde/T/Video', '2026/Kunde/T/Foto'].map((zielRel) => ({ zielRel }));
  assert.deepEqual(drehtag.baum(plan, ziele), {
    weitere: 0,
    zeilen: [
      { tiefe: 0, name: '2026', dateien: 0, neu: false, neuAuf: [] },
      { tiefe: 1, name: 'Kunde', dateien: 0, neu: false, neuAuf: ['B'] },
      { tiefe: 2, name: 'T', dateien: 0, neu: true, neuAuf: ['A', 'B'] },
      { tiefe: 3, name: 'Foto', dateien: 1, neu: true, neuAuf: ['A', 'B'] },
      { tiefe: 3, name: 'Video', dateien: 2, neu: true, neuAuf: ['A', 'B'] },
    ],
  });
  const viele = drehtag.baum(Array.from({ length: 100 }, (_, i) => ({ zielRel: `o${i}` })), []);
  assert.equal(viele.zeilen.length + viele.weitere, 100);
});

test('Kameras: zählen, einmal benennen, danach bekannt; Zuordnung und Versatz bleiben', () => {
  const vorher = [{ id: '12344471', modell: 'ILME-FX3', person: 'Eva', versatzMinuten: 60 }];
  assert.deepEqual(kameras.zaehleKameras(vorher, [R5, FX3, FX3, {}]), [
    { id: '12344471', modell: 'ILME-FX3', name: '', kennung: '…4471', anzahl: 2 },
    { id: '99', modell: 'EOS R5', name: '', kennung: '99', anzahl: 1 },
  ]);
  let liste = kameras.benenneKamera(vorher, { id: '12344471', modell: 'ILME-FX3', name: ' FX3 A ' });
  assert.equal(liste[0].name, 'FX3 A');
  assert.equal(liste[0].person, 'Eva');
  assert.equal(liste[0].versatzMinuten, 60);
  liste = kameras.benenneKamera(liste, { id: '99', modell: 'EOS R5', name: 'Foto' });
  assert.equal(kameras.anzeigename(liste, R5), 'Foto');
  assert.equal(kameras.anzeigename([], R5), 'EOS R5');
  assert.equal(kameras.anzeigename([], null), '');
  assert.equal(kameras.benenneKamera(liste, {}).length, 2);
});

test('gesichert entstehen nur die Ordner, in die etwas kommt', async (t) => {
  const dir = temp(t);
  const quelle = path.join(dir, '20261022_101500.mp4');
  fs.writeFileSync(quelle, 'clip');
  const infos = await leseInfos([quelle]);
  const { plan } = buildImportPlan({ dateien: infos, schema: 'drehtag', ktx: { drehtag: { kunde: 'K', name: 'N', datum: '2026-10-22' } } });
  const zielBasis = path.join(dir, 'ziel');
  const r = await sichereAufZiel({ plan, zielBasis });
  assert.equal(r.fehlend, 0);
  assert.deepEqual(fs.readdirSync(path.join(zielBasis, '2026/K/20261022_N')), ['Video']);
});

test('leseInfos liest eine geänderte Datei neu und eine unveränderte nicht', async (t) => {
  const exif = require('../src/core/exif');
  const dir = temp(t);
  const datei = path.join(dir, 'a.jpg');
  fs.writeFileSync(datei, 'x');
  const gelesen = [];
  t.mock.method(exif, 'leseMetadaten', async (liste) => {
    gelesen.push(...liste);
    return Object.fromEntries(liste.map((p) => [exif.schluessel(path.resolve(p)), { Model: `Nr. ${gelesen.length}` }]));
  });
  if (!exif.vorhanden) return t.skip('ExifTool fehlt');
  const merker = new Map();
  await leseInfos([datei], null, merker);
  assert.equal((await leseInfos([datei], null, merker))[0].exif.Model, 'Nr. 1');
  assert.equal(gelesen.length, 1);
  fs.writeFileSync(datei, 'länger');
  assert.equal((await leseInfos([datei], null, merker))[0].exif.Model, 'Nr. 2');
  return undefined;
});
