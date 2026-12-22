'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const { Updater, QUELLE, istNeuer, paketName, leseRelease, notizenText } = require('../src/core/update');

const MAC = { plattform: 'darwin', arch: 'arm64', portable: false };
const INHALT = crypto.randomBytes(300_000);
const SHA = crypto.createHash('sha256').update(INHALT).digest('hex');

test('istNeuer vergleicht nach SemVer und bietet nie ein Downgrade an', () => {
  assert.equal(istNeuer('2.10.0', '2.9.9'), true);
  assert.equal(istNeuer('v3.0.0', '2.9.9'), true);
  assert.equal(istNeuer('2.3.2', '2.3.2'), false);
  assert.equal(istNeuer('2.3.1', '2.3.2'), false);
  assert.equal(istNeuer('2.4.0', '2.4.0-beta.1'), true);
  assert.equal(istNeuer('2.4.0-beta.1', '2.4.0'), false);
  assert.equal(istNeuer('quatsch', '1.0.0'), false);
});

test('jedes System bekommt sein Paket, unbekannte keins', () => {
  assert.equal(paketName('2.4.0', MAC), 'LZ-Ordnerstruktur-2.4.0-arm64.dmg');
  assert.equal(paketName('2.4.0', { ...MAC, arch: 'x64' }), 'LZ-Ordnerstruktur-2.4.0-x64.dmg');
  assert.equal(paketName('2.4.0', { plattform: 'win32', arch: 'x64', portable: false }), 'LZ-Ordnerstruktur-2.4.0-x64-Setup.exe');
  assert.equal(paketName('2.4.0', { plattform: 'win32', arch: 'x64', portable: true }), 'LZ-Ordnerstruktur-2.4.0-x64-portable.exe');
  assert.equal(paketName('2.4.0', { plattform: 'linux', arch: 'x64', portable: false }), '');
});

test('die Namen stimmen mit denen überein, die der Bau vergibt', () => {
  const bau = require('../package.json').build;
  const muster = JSON.stringify(bau);
  assert.match(muster, /LZ-Ordnerstruktur-\$\{version\}-\$\{arch\}/);
  assert.match(muster, /portable/);
  assert.match(muster, /Setup/);
});

function release(aenderung = {}, asset = {}) {
  const name = 'LZ-Ordnerstruktur-9.0.0-arm64.dmg';
  return {
    tag_name: 'v9.0.0',
    draft: false,
    prerelease: false,
    published_at: '2026-12-22T09:00:00Z',
    body: "## What's Changed\n* Neues by @jemand in https://github.com/x/y/pull/1\n\n**Full Changelog**: https://github.com/x",
    assets: [{ name, size: INHALT.length, digest: `sha256:${SHA}`, browser_download_url: `${QUELLE.pakete}v9.0.0/${name}`, ...asset }],
    ...aenderung,
  };
}

test('leseRelease: stabil ja, Entwurf und Vorabversion nein', () => {
  const r = leseRelease(release(), MAC);
  assert.equal(r.version, '9.0.0');
  assert.equal(r.datum, '2026-12-22');
  assert.equal(r.notizen, "What's Changed\n• Neues");
  assert.equal(r.paket.sha256, SHA);
  assert.equal(leseRelease(release({ draft: true }), MAC), null);
  assert.equal(leseRelease(release({ prerelease: true }), MAC), null);
  assert.equal(leseRelease(release({ tag_name: 'neu' }), MAC), null);
  assert.equal(leseRelease(null, MAC), null);
});

test('leseRelease: ohne Prüfsumme, mit fremder Adresse oder fremdem System gibt es kein Paket', () => {
  assert.equal(leseRelease(release({}, { digest: null }), MAC).paket, null);
  assert.equal(leseRelease(release({}, { digest: 'md5:abc' }), MAC).paket, null);
  assert.equal(leseRelease(release({}, { browser_download_url: 'https://example.org/x.dmg' }), MAC).paket, null);
  assert.equal(leseRelease(release(), { ...MAC, arch: 'x64' }).paket, null);
});

test('notizenText kürzt lange Texte', () => {
  assert.equal(notizenText('a'.repeat(50), 10), `${'a'.repeat(10)}…`);
  assert.equal(notizenText(null), '');
});

/** GitHub-Attrappe. `paket(res)` bestimmt, was beim Laden ankommt. */
async function mitServer({ paket = (res) => res.end(INHALT), json, status = 200, version = '1.0.0' }, fn) {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-update-'));
  const aufrufe = [];
  const server = http.createServer((req, res) => {
    aufrufe.push(req.url);
    if (req.url === '/latest') {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(json || release({}, { browser_download_url: `${basis}/p.dmg` })));
    }
    return paket(res);
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const basis = `http://127.0.0.1:${server.address().port}`;
  const staende = [];
  const u = new Updater({
    version,
    system: MAC,
    ordner,
    abruf: fetch,
    quelle: { api: `${basis}/latest`, pakete: `${basis}/`, seite: basis },
    melde: (s) => staende.push(s),
  });
  try {
    await fn({ u, ordner, aufrufe, staende, server });
  } finally {
    server.closeAllConnections();
    server.close();
    fs.rmSync(ordner, { recursive: true, force: true });
  }
}

test('Suchen lädt nichts; erst der zweite Schritt holt das Paket, der dritte prüft es erneut', async () => {
  await mitServer({}, async ({ u, ordner, aufrufe, staende }) => {
    const gefunden = await u.suche();
    assert.equal(gefunden.stand, 'verfuegbar');
    assert.equal(gefunden.neu.version, '9.0.0');
    assert.deepEqual(aufrufe, ['/latest']);
    assert.deepEqual(fs.readdirSync(ordner), []);
    assert.equal(await u.geprueftesPaket(), '', 'ohne Laden gibt es nichts zu installieren');

    assert.equal((await u.lade()).stand, 'bereit');
    assert.deepEqual(fs.readdirSync(ordner), ['LZ-Ordnerstruktur-9.0.0-arm64.dmg']);
    assert.ok(staende.some((s) => s.stand === 'laedt' && s.anteil > 0));
    const pfad = await u.geprueftesPaket();
    assert.deepEqual(fs.readFileSync(pfad), INHALT);

    // Erneutes Suchen verliert das fertige Paket nicht.
    assert.equal((await u.suche()).stand, 'bereit');

    // Zwischen Laden und Installieren ausgetauscht: wird nicht übergeben.
    fs.writeFileSync(pfad, 'etwas anderes');
    assert.equal(await u.geprueftesPaket(), '');
    assert.equal(u.stand().stand, 'verfuegbar');
  });
});

test('ein schon geladenes Paket wird wiedererkannt, ein fremdes gleichen Namens nicht überschrieben', async () => {
  const name = 'LZ-Ordnerstruktur-9.0.0-arm64.dmg';
  await mitServer({}, async ({ u, ordner, aufrufe }) => {
    fs.writeFileSync(path.join(ordner, name), INHALT);
    await u.suche();
    assert.equal((await u.lade()).stand, 'bereit');
    assert.deepEqual(aufrufe, ['/latest']);
  });
  await mitServer({}, async ({ u, ordner }) => {
    fs.writeFileSync(path.join(ordner, name), 'fremd');
    await u.suche();
    await u.lade();
    assert.equal(fs.readFileSync(path.join(ordner, name), 'utf8'), 'fremd');
    assert.equal(path.basename(await u.geprueftesPaket()), 'LZ-Ordnerstruktur-9.0.0-arm64_1.dmg');
  });
});

test('manipulierte, unvollständige und zu große Pakete werden verworfen', async () => {
  const falsch = Buffer.from(INHALT);
  falsch[1000] ^= 1;
  const faelle = [
    [(res) => res.end(falsch), /Prüfsumme/],
    [(res) => res.end(INHALT.subarray(0, 1000)), /unvollständig/],
    [(res) => res.end(Buffer.concat([INHALT, INHALT])), /größer/],
    [(res) => { res.writeHead(404); res.end(); }, /404/],
    [(res) => { res.write(INHALT.subarray(0, 1000)); setTimeout(() => res.destroy(), 20); }, /gescheitert/],
  ];
  for (const [paket, text] of faelle) {
    await mitServer({ paket }, async ({ u, ordner }) => {
      await u.suche();
      const s = await u.lade();
      assert.equal(s.stand, 'verfuegbar');
      assert.match(s.text, text);
      assert.deepEqual(fs.readdirSync(ordner), [], 'es bleibt keine Teildatei liegen');
      assert.equal(await u.geprueftesPaket(), '');
    });
  }
});

test('Laden lässt sich abbrechen und danach neu starten', async () => {
  let erster = true;
  const paket = (res) => {
    if (!erster) return res.end(INHALT);
    erster = false;
    return res.write(INHALT.subarray(0, 50_000));
  };
  await mitServer({ paket }, async ({ u, ordner, staende }) => {
    await u.suche();
    const laeuft = u.lade();
    while (!staende.some((s) => s.anteil > 0)) await new Promise((r) => { setTimeout(r, 5); });
    u.abbrechen();
    const s = await laeuft;
    assert.equal(s.stand, 'verfuegbar');
    assert.equal(s.text, 'Laden abgebrochen.');
    assert.deepEqual(fs.readdirSync(ordner), []);
    assert.equal((await u.lade()).stand, 'bereit');
  });
});

test('gleiche oder ältere Version: aktuell, und Laden bewirkt nichts', async () => {
  for (const version of ['9.0.0', '10.0.0']) {
    await mitServer({ version }, async ({ u, aufrufe }) => {
      assert.equal((await u.suche()).stand, 'aktuell');
      assert.equal((await u.lade()).stand, 'aktuell');
      assert.deepEqual(aufrufe, ['/latest']);
    });
  }
});

test('offline oder gestörter Dienst: Meldung statt Absturz, spätere Suche geht wieder', async () => {
  const u = new Updater({ version: '1.0.0', system: MAC, ordner: os.tmpdir(), abruf: async () => { throw new Error('offline'); } });
  const s = await u.suche();
  assert.equal(s.stand, 'fehler');
  assert.match(s.text, /offline.*läuft unverändert weiter/);
  assert.equal(s.neu, null);
  u.abruf = async () => new Response(JSON.stringify(release()));
  assert.equal((await u.suche()).stand, 'verfuegbar');

  await mitServer({ status: 403 }, async ({ u: v }) => assert.match((await v.suche()).text, /403/));
});
