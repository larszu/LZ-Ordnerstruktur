'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { scanImport, auslassungen, pruefeZiel, runImport, sichereAufZiel, sindGleich } = require('../src/core/importRun');
const { Warteschlange } = require('../src/core/auftraege');

function tempOrdner(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Eine Karte mit drei Aufnahmen; das Datum steht im Namen (kein ExifTool nötig). */
function karteMit(ordner, anzahl = 3) {
  fs.mkdirSync(path.join(ordner, 'DCIM'), { recursive: true });
  for (let i = 0; i < anzahl; i += 1) {
    fs.writeFileSync(path.join(ordner, 'DCIM', `20260613_1010${String(i).padStart(2, '0')}.jpg`), `Bild ${i}`);
  }
  return ordner;
}

const planVon = (quelle) => scanImport({ quelle, schema: 'datum', ktx: { umbenennen: false } });

test('pruefeZiel zählt, was am Ziel noch fehlt', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-'), 3);
  const ziel = tempOrdner(t, 'ziel-');
  const scan = await planVon(karte);
  assert.equal(scan.plan.length, 3);

  const leer = await pruefeZiel({ plan: scan.plan, zielBasis: ziel });
  assert.equal(leer.gesamt, 3);
  assert.equal(leer.fehlend, 3);
  assert.equal(leer.vorhanden, 0);

  const lauf = await sichereAufZiel({ plan: scan.plan, zielBasis: ziel });
  assert.equal(lauf.erledigt, 3);
  assert.equal(lauf.fehlend, 0, 'nach dem Kopieren fehlt nichts mehr');
  assert.equal(lauf.geprueft, 3);
  assert.deepEqual(lauf.fehler, []);
});

test('pruefeZiel merkt, wenn am Ziel eine andere Datei mit gleichem Namen liegt', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte2-'), 1);
  const ziel = tempOrdner(t, 'ziel2-');
  const scan = await planVon(karte);
  const [eintrag] = scan.plan;

  const ordner = path.join(ziel, ...eintrag.zielRel.split('/'));
  fs.mkdirSync(ordner, { recursive: true });
  fs.writeFileSync(path.join(ordner, eintrag.zielName), 'etwas ganz anderes');

  const vorher = await pruefeZiel({ plan: scan.plan, zielBasis: ziel, methode: 'inhalt' });
  assert.equal(vorher.fehlend, 1, 'gleicher Name, anderer Inhalt zählt nicht als gesichert');

  // Der Import legt sie als Kopie daneben — danach ist sie wirklich da.
  const lauf = await sichereAufZiel({ plan: scan.plan, zielBasis: ziel });
  assert.equal(lauf.fehlend, 0);
  assert.equal(lauf.pruefung.vorhanden, 1);
});

test('ohne Metadaten-Wunsch wird trotzdem kopiert und geprüft', async (t) => {
  // null statt eines Wunsch-Objekts kam beim Sichern aus der Menüleiste vor und
  // hat den ganzen Lauf als „nicht vollständig" gemeldet, obwohl alles lag.
  const karte = karteMit(tempOrdner(t, 'karte-meta-'), 2);
  const ziel = tempOrdner(t, 'ziel-meta-');
  const scan = await planVon(karte);
  const lauf = await sichereAufZiel({ plan: scan.plan, zielBasis: ziel, metadatenWunsch: null });
  assert.equal(lauf.erledigt, 2);
  assert.equal(lauf.fehlend, 0);
  assert.deepEqual(lauf.fehler, []);
});

test('sichern ohne Ziel meldet den Fehler statt zu kopieren', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte3-'), 1);
  const scan = await planVon(karte);
  const lauf = await sichereAufZiel({ plan: scan.plan, zielBasis: '' });
  assert.equal(lauf.erledigt, 0);
  assert.match(lauf.fehler[0].grund, /Kein Zielordner/);
  assert.equal(lauf.fehlend, 1);
});

test('die Warteschlange sichert eine Karte wirklich auf zwei Platten', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte4-'), 4);
  const arbeit = tempOrdner(t, 'arbeit-');
  const archiv = tempOrdner(t, 'archiv-');
  const scan = await planVon(karte);

  const fertig = new Promise((aufloesen) => {
    const w = new Warteschlange({
      arbeite: (auftrag, ziel, { melde, sollAbbrechen }) =>
        sichereAufZiel({ plan: auftrag.plan, zielBasis: ziel.pfad, melde, sollAbbrechen }),
      melde: (ereignis) => {
        if (ereignis.art === 'auftragFertig') aufloesen(ereignis.stand.alle[0]);
      },
    });
    w.stelleEin({
      quelle: karte,
      quelleName: 'Karte A',
      plan: scan.plan,
      ziele: [
        { pfad: arbeit, name: 'T7 Shield', rolle: 'arbeit' },
        { pfad: archiv, name: 'Archiv', rolle: 'archiv' },
      ],
    });
  });

  const auftrag = await fertig;
  assert.equal(auftrag.status, 'fertig');
  assert.equal(auftrag.alleGeprueft, true, 'geplante Medien auf beiden Testzielen geprüft');
  for (const basis of [arbeit, archiv]) {
    const ordner = path.join(basis, '2026', '202606', '20260613');
    assert.equal(fs.readdirSync(ordner).length, 4, `${basis} hat alle vier Dateien`);
  }
  assert.equal(fs.readdirSync(path.join(karte, 'DCIM')).length, 4, 'die Karte bleibt unangetastet');
});

// --- Was nicht mitkommt (#30) ------------------------------------------------

test('Begleitdateien und versteckte Dateien werden genannt, Systemkram nicht', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-begleit-'), 2);
  fs.writeFileSync(path.join(karte, 'DCIM', 'C0001M01.XML'), '<clip/>');
  fs.writeFileSync(path.join(karte, 'DCIM', '.versteckt.wav'), 'ton');
  fs.writeFileSync(path.join(karte, '.DS_Store'), 'finder');
  fs.writeFileSync(path.join(karte, 'DCIM', '._C0001M01.XML'), 'appledouble');
  fs.mkdirSync(path.join(karte, 'System Volume Information'));

  const scan = await planVon(karte);
  assert.equal(scan.plan.length, 2, 'der Medienplan bleibt, wie er war');
  assert.deepEqual(scan.nichtErfasst.map((p) => path.basename(p)).sort(), ['.versteckt.wav', 'C0001M01.XML']);
  assert.deepEqual(scan.lesefehler, []);
  const saetze = auslassungen(scan);
  assert.equal(saetze.length, 1);
  assert.match(saetze[0], /nicht kopiert: 2 weitere Einträge \(.*C0001M01\.XML/);
});

test('ein nicht lesbarer Ordner ist ein Lesefehler, keine leere Karte', async (t) => {
  // Den Fehler liefert hier das Dateisystem selbst: die „Karte" ist weg.
  const weg = path.join(tempOrdner(t, 'karte-weg-'), 'abgezogen');
  const scan = await planVon(weg);
  assert.equal(scan.plan.length, 0);
  assert.equal(scan.lesefehler.length, 1);
  assert.equal(scan.lesefehler[0].grund, 'ENOENT');
  assert.match(auslassungen(scan)[0], /Nicht lesbar: 1 Ordner \(abgezogen\)/);
});

test('ein gesperrter Unterordner lässt den Rest lesbar und fällt auf', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-sperre-'), 2);
  const gesperrt = path.join(karte, 'DCIM', '101MEDIA');
  fs.mkdirSync(gesperrt);
  const echt = fs.promises.readdir;
  t.mock.method(fs.promises, 'readdir', (ordner, ...rest) => (ordner === gesperrt
    ? Promise.reject(Object.assign(new Error('gesperrt'), { code: 'EACCES' }))
    : echt.call(fs.promises, ordner, ...rest)));
  const scan = await planVon(karte);
  assert.equal(scan.plan.length, 2);
  assert.deepEqual(scan.lesefehler, [{ pfad: gesperrt, grund: 'EACCES' }]);
});

test('gleiche Größe und Zeit, anderer Inhalt: die richtige Fassung kommt daneben', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-schein-'), 2);
  const ziel = tempOrdner(t, 'ziel-schein-');
  const scan = await planVon(karte);
  const [eintrag] = scan.plan;
  const ordner = path.join(ziel, ...eintrag.zielRel.split('/'));
  const falsch = path.join(ordner, eintrag.zielName);
  fs.mkdirSync(ordner, { recursive: true });
  fs.writeFileSync(falsch, 'Bild X'); // so lang wie „Bild 0"
  const zeit = fs.statSync(eintrag.von).mtime;
  fs.utimesSync(falsch, zeit, zeit);

  const lauf = await sichereAufZiel({ plan: scan.plan, zielBasis: ziel });
  assert.equal(lauf.fehlend, 0);
  assert.equal(lauf.geprueft, 2);
  assert.equal(lauf.erledigt, 2);
  assert.equal(lauf.uebersprungen, 0);
  assert.deepEqual(lauf.fehler, []);
  assert.equal(fs.readFileSync(falsch, 'utf8'), 'Bild X', 'nichts wird überschrieben');
  assert.equal(fs.readdirSync(path.join(ziel, '_Import-Protokolle')).length, 2, 'beide Läufe stehen im Protokoll');
});

test('eine Datei über 2 GiB lässt sich nachprüfen', async (t) => {
  // Gestreckte Datei: belegt auf der Platte fast nichts, ist aber zu groß für
  // readFileSync. Genau so eine Aufnahme galt vorher immer als „fehlt".
  const dir = tempOrdner(t, 'gross-');
  const a = path.join(dir, 'a.mp4');
  const b = path.join(dir, 'b.mp4');
  for (const p of [a, b]) {
    const fd = fs.openSync(p, 'w');
    fs.ftruncateSync(fd, 2 ** 31 + 1024);
    fs.closeSync(fd);
  }
  assert.equal(await sindGleich(a, b, 'inhalt'), true);
  const fd = fs.openSync(b, 'r+');
  fs.writeSync(fd, 'x', 2 ** 31);
  fs.closeSync(fd);
  assert.equal(await sindGleich(a, b, 'inhalt'), false, 'ein Byte hinter der Grenze fällt auf');
});

test('verschieben auf eine andere Platte löscht das Original nur nach geprüfter Kopie', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-move-'), 2);
  const ziel = tempOrdner(t, 'ziel-move-');
  const scan = await planVon(karte);
  t.mock.method(fs.promises, 'rename', () => Promise.reject(Object.assign(new Error('andere Platte'), { code: 'EXDEV' })));
  const echt = fs.promises.copyFile;
  const kaputt = scan.plan[0].von;
  t.mock.method(fs.promises, 'copyFile', async (von, nach, ...rest) => {
    await echt.call(fs.promises, von, nach, ...rest);
    if (von === kaputt) fs.writeFileSync(nach, 'Bild X');
  });

  const lauf = await runImport({ plan: scan.plan, zielBasis: ziel, verschieben: true });
  assert.equal(lauf.erledigt, 1);
  assert.equal(lauf.fehler.length, 1);
  assert.match(lauf.fehler[0].grund, /Quelldatei bleibt liegen/);
  assert.equal(fs.existsSync(kaputt), true, 'das Original der kaputten Kopie ist noch da');
  assert.equal(fs.existsSync(scan.plan[1].von), false, 'die geprüfte Datei ist verschoben');
  assert.equal(fs.readdirSync(path.join(ziel, ...scan.plan[0].zielRel.split('/'))).length, 1, 'die kaputte Kopie ist weg');
});

// --- Kartentausch und Serienbilder -------------------------------------------

test('Kartentausch zwischen zwei Zielen wird nie als Erfolg gemeldet', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-tausch-'), 2);
  const ssd = tempOrdner(t, 'ssd-');
  const hdd = tempOrdner(t, 'hdd-');
  const scan = await planVon(karte);
  const auftrag = await new Promise((aufloesen) => {
    const w = new Warteschlange({
      arbeite: async (a, ziel) => {
        const r = await sichereAufZiel({ plan: a.plan, zielBasis: ziel.pfad });
        // Nach dem ersten Ziel: andere Karte, gleicher Name, gleiche Dateinamen.
        for (const n of fs.readdirSync(path.join(karte, 'DCIM'))) fs.writeFileSync(path.join(karte, 'DCIM', n), 'von der zweiten Karte');
        return r;
      },
      melde: (e) => { if (e.art === 'auftragFertig') aufloesen(e.stand.alle[0]); },
    });
    w.stelleEin({ quelle: karte, quelleName: 'Untitled', plan: scan.plan, ziele: [{ pfad: ssd, name: 'SSD' }, { pfad: hdd, name: 'HDD' }] });
  });
  assert.equal(auftrag.alleGeprueft, false);
  assert.equal(auftrag.satzArt, 'fehler');
  assert.match(auftrag.ziele[1].fehler[0].grund, /seit der Aufstellung geändert/);
  assert.equal(fs.existsSync(path.join(hdd, '2026')), false, 'nichts von der fremden Karte kopiert');
});

test('eine getauschte Karte gilt auch dann nicht als geprüft, wenn ihre Dateien am Ziel liegen', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-tausch2-'), 1);
  const ziel = tempOrdner(t, 'ziel-tausch2-');
  const alt = await planVon(karte);
  fs.writeFileSync(alt.plan[0].von, 'von der zweiten Karte');
  await sichereAufZiel({ plan: (await planVon(karte)).plan, zielBasis: ziel });
  const lauf = await sichereAufZiel({ plan: alt.plan, zielBasis: ziel });
  assert.equal(lauf.fehlend, 1);
  assert.equal(lauf.fehler.length, 1);
});

/** Drei gleich große Bilder derselben Sekunde, wie unkomprimierte RAWs einer Serie. */
function serie(ordner, inhalte = ['AAA', 'BBB', 'CCC']) {
  const zeit = new Date(2026, 5, 13, 10, 10, 10);
  inhalte.forEach((inhalt, i) => {
    const p = path.join(ordner, `DSC0000${i}.ARW`);
    fs.writeFileSync(p, inhalt);
    fs.utimesSync(p, zeit, zeit);
  });
  return ordner;
}
const planUmbenannt = (quelle) => scanImport({ quelle, schema: 'datum', ktx: { umbenennen: true } });
const inhalteIn = (ziel) => {
  const ordner = path.join(ziel, '2026', '202606', '20260613');
  return fs.readdirSync(ordner).map((n) => fs.readFileSync(path.join(ordner, n), 'utf8')).sort();
};

test('Serienbilder derselben Sekunde kommen beim Import alle an, auch im zweiten Lauf', async (t) => {
  const karte = serie(tempOrdner(t, 'serie-'));
  const ziel = tempOrdner(t, 'ziel-serie-');
  const { plan } = await planUmbenannt(karte);
  let n = 0;
  await runImport({ plan, zielBasis: ziel, sollAbbrechen: () => { n += 1; return n > 1; } });
  assert.deepEqual(inhalteIn(ziel), ['AAA']);
  assert.equal((await pruefeZiel({ plan, zielBasis: ziel, methode: 'zeitgroesse' })).fehlend, 2, 'die Vorprüfung im Kartenfenster zählt sie einzeln');

  const zweiter = await runImport({ plan, zielBasis: ziel });
  assert.equal(zweiter.erledigt, 2);
  assert.deepEqual(inhalteIn(ziel), ['AAA', 'BBB', 'CCC']);
  assert.equal((await pruefeZiel({ plan, zielBasis: ziel, methode: 'zeitgroesse' })).fehlend, 0);

  const dritter = await runImport({ plan, zielBasis: ziel });
  assert.equal(dritter.uebersprungen, 3);
  assert.deepEqual(inhalteIn(ziel), ['AAA', 'BBB', 'CCC']);

  // Zweite Kamera, dieselbe Sekunde, dieselbe Größe.
  const kameraB = serie(tempOrdner(t, 'serie-b-'), ['DDD']);
  await runImport({ plan: (await planUmbenannt(kameraB)).plan, zielBasis: ziel });
  assert.deepEqual(inhalteIn(ziel), ['AAA', 'BBB', 'CCC', 'DDD']);
});

test('bei besetztem Namen legt ein weiterer Lauf keine weitere Kopie an', async (t) => {
  const karte = karteMit(tempOrdner(t, 'karte-kollision-'), 1);
  const ziel = tempOrdner(t, 'ziel-kollision-');
  const { plan } = await planVon(karte);
  const ordner = path.join(ziel, ...plan[0].zielRel.split('/'));
  fs.mkdirSync(ordner, { recursive: true });
  fs.writeFileSync(path.join(ordner, plan[0].zielName), 'Clip der ersten Karte');
  for (let i = 0; i < 3; i += 1) await sichereAufZiel({ plan, zielBasis: ziel });
  assert.equal(fs.readdirSync(ordner).length, 2);
});

test('liegt eine Aufnahme zweimal auf der Karte, meldet die Vorprüfung nach dem Sichern nichts Fehlendes', async (t) => {
  const karte = serie(tempOrdner(t, 'karte-doppelt-'), ['AAA', 'AAA', 'BBB']);
  const ziel = tempOrdner(t, 'ziel-doppelt-');
  const { plan } = await planUmbenannt(karte);
  const lauf = await sichereAufZiel({ plan, zielBasis: ziel });
  assert.equal(lauf.fehlend, 0);
  assert.deepEqual(inhalteIn(ziel), ['AAA', 'BBB']);
  assert.equal((await pruefeZiel({ plan, zielBasis: ziel, methode: 'zeitgroesse' })).fehlend, 0);
});
