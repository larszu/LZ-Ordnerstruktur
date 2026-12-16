'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const pn = require('../src/core/projektnummer');
const { createStructure } = require('../src/core/createStructure');
const { eingebauteVorlage, leereConfig } = require('../src/core/vorlagen');

const TOKEN = 'testtoken-nicht-echt';

/** Fake-Server wie die Nummern-API der Q920. */
function fakeServer(t, { zaehler = 1 } = {}) {
  const log = [];
  const projekte = [{ nummer: '2026_001', name: 'Alt', kunde: null }];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      log.push({ methode: req.method, url: req.url, auth: req.headers.authorization, body });
      if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401).end(); return; }
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'POST' && req.url === '/projektnummer') {
        const d = JSON.parse(body);
        const nummer = `2026_${String(zaehler++).padStart(3, '0')}`;
        res.writeHead(201).end(JSON.stringify({ nummer, name: d.name, kunde: d.kunde, quelle: d.quelle }));
      } else if (req.method === 'GET' && req.url === '/projekte') {
        res.writeHead(200).end(JSON.stringify(projekte));
      } else res.writeHead(404).end('{}');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    t.after(() => server.close());
    resolve({ adresse: `http://127.0.0.1:${server.address().port}`, log });
  }));
}

const temp = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

test('Nummer holen sendet Bearer-Token und liefert die vergebene Nummer', async (t) => {
  const s = await fakeServer(t);
  const r = await pn.neueNummer({ name: 'Imagefilm Müller' }, { adresse: s.adresse, token: TOKEN });
  assert.deepEqual([r.ok, r.nummer], [true, '2026_001']);
  assert.equal(s.log[0].auth, `Bearer ${TOKEN}`);
  assert.equal(JSON.parse(s.log[0].body).name, 'Imagefilm Müller');
});

test('falsches Token, fehlendes Token und toter Server geben ok:false und keine Nummer', async (t) => {
  const s = await fakeServer(t);
  assert.equal((await pn.neueNummer({ name: 'X' }, { adresse: s.adresse, token: 'falsch' })).ok, false);
  assert.equal((await pn.neueNummer({ name: 'X' }, { adresse: s.adresse, token: '' })).ok, false);
  assert.equal((await pn.neueNummer({ name: 'X' }, { adresse: 'http://127.0.0.1:1', token: TOKEN })).ok, false);
});

test('Altformat bleibt als Nummer erkennbar, neues Format gilt, Unsinn nicht', () => {
  for (const ok of ['2026_003', 'S2026_003', 'P2026-003', 'S2026-003']) assert.ok(pn.NUMMER_MUSTER.test(ok), ok);
  for (const nein of ['P2026_003', '2026-003', 'abc', '2026_03']) assert.ok(!pn.NUMMER_MUSTER.test(nein), nein);
  assert.equal(pn.ordnerNameMitNummer('20261201_Name', '2026_003'), '20261201_2026_003_Name');
  assert.equal(pn.ordnerNameMitNummer('Name_2026', 'P2026-003'), 'P2026-003_Name_2026');
});

test('unsinnige Antwort wird nicht als Nummer übernommen', async () => {
  const fetchFn = async () => ({ ok: true, json: async () => ({ nummer: 'abc' }) });
  const r = await pn.neueNummer({ name: 'X' }, { adresse: 'http://x', token: TOKEN, fetchFn });
  assert.equal(r.ok, false);
});

test('Projektliste für die Auswahl', async (t) => {
  const s = await fakeServer(t);
  const r = await pn.listeProjekte({ adresse: s.adresse, token: TOKEN });
  assert.deepEqual(r.projekte.map((p) => p.nummer), ['2026_001']);
});

test('Umgebungsvariable liefert das Token, Adresse ohne Schrägstrich', async () => {
  assert.equal(await pn.holeToken({ LZM_NUMMERN_TOKEN: ' abc ' }), 'abc');
  assert.equal(pn.serverAdresse('http://h:1/', {}), 'http://h:1');
  assert.equal(pn.serverAdresse('http://h:1', { LZM_NUMMERN_URL: 'http://e:2/' }), 'http://e:2');
});

test('Marker folgt dem Schema; ohne Nummer mit nachtragen:true', () => {
  const m = pn.baueMarker({ nummer: '2026_003', name: 'A', kunde: null });
  assert.deepEqual(Object.keys(m), ['nummer', 'name', 'kunde', 'angelegt', 'quelle']);
  assert.equal(m.kunde, null);
  const o = pn.baueMarker({ nummer: '', name: 'A' });
  assert.equal(o.nummer, null);
  assert.equal(o.nachtragen, true);
});

test('Ordner mit Nummer als Präfix; ohne Nummer fällt das Präfix weg und Nachtragen benennt um', async (t) => {
  const s = await fakeServer(t);
  const ziel = temp(t);
  const v = eingebauteVorlage('projekt');
  const c = leereConfig(v);
  c.name = 'ZZ-TEST'; c.datum = '2026-12-01'; c.projekt.aktiv = true;

  const ohne = createStructure(ziel, c, v, '', { datumSchema: 'jahr-monat-tag' });
  assert.equal(path.basename(ohne.wurzel), '20261201_ZZ-TEST');
  assert.equal(path.relative(ziel, ohne.wurzel), path.join('2026', '202612', '20261201_ZZ-TEST'));
  pn.schreibeMarker(ohne.wurzel, pn.baueMarker({ nummer: '', name: 'ZZ-TEST' }));
  assert.equal(pn.leseMarker(ohne.wurzel).nachtragen, true);

  // Server aus: nichts ändert sich
  const fehl = await pn.nachtragen(ohne.wurzel, { adresse: 'http://127.0.0.1:1', token: TOKEN });
  assert.equal(fehl.ok, false);
  assert.ok(fs.existsSync(ohne.wurzel));

  const ok = await pn.nachtragen(ohne.wurzel, { adresse: s.adresse, token: TOKEN });
  assert.equal(ok.ok, true);
  assert.equal(path.basename(ok.pfad), '20261201_2026_001_ZZ-TEST');
  assert.ok(!fs.existsSync(ohne.wurzel));
  const m = pn.leseMarker(ok.pfad);
  assert.equal(m.nummer, '2026_001');
  assert.ok(!('nachtragen' in m));

  const mit = createStructure(ziel, c, v, '2026_002', { datumSchema: 'jahr-monat-tag' });
  assert.equal(path.basename(mit.wurzel), '20261201_2026_002_ZZ-TEST');
});
