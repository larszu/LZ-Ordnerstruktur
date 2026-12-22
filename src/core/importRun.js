'use strict';

// Der unreine Teil des Imports: Dateien sammeln, ihre Metadaten mit ExifTool
// lesen und den von importPlan berechneten Plan auf der Platte umsetzen.
//
// Sicherheitsprinzipien (wie beim Anlegen der Struktur):
//   - nichts wird überschrieben – bei Namensgleichheit wird durchnummeriert
//   - Standard ist KOPIEREN, nicht Verschieben (eine Speicherkarte bleibt heil)
//   - inhaltsgleiche Dateien (gleicher Name, gleiche Größe) werden übersprungen,
//     damit ein zweiter Lauf derselben Karte nichts verdoppelt
//   - jeder Lauf schreibt ein Protokoll in den Zielordner (_Import-Protokolle)
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const exif = require('./exif');
const metadaten = require('./metadaten');
const { buildImportPlan } = require('./importPlan');

// Vergleichsmethoden nach dem Vorbild von FreeFileSync: „Datum & Größe" ist der
// schnelle Standard, „Inhalt" vergleicht Byte für Byte, „Größe" nur die Länge.
// (FreeFileSync ist GPL-Software – hier ist nur die Logik nachgebaut, kein Code
// übernommen.)
const VERGLEICH_METHODEN = [
  { key: 'zeitgroesse', label: 'Datum & Größe' },
  { key: 'inhalt', label: 'Inhalt (Prüfsumme)' },
  { key: 'groesse', label: 'Nur Größe' },
];

const PROTOKOLL_ORDNER = '_Import-Protokolle';
const UEBERSPRINGEN_ORDNER = new Set([PROTOKOLL_ORDNER, '_LZ-Sortierer-Protokolle']);

// Was Betriebssysteme von sich aus auf Datenträger legen. Es gehört nicht zur
// Aufnahme und soll weder als „nicht erfasst" noch als Lesefehler auftauchen.
const SYSTEMEINTRAG = /^(\._.*|\.DS_Store|\.Spotlight-V100|\.Trashes|\.Trash-.*|\.fseventsd|\.TemporaryItems|\.DocumentRevisions-V100|\.apdisk|\.VolumeIcon\.icns|\.metadata_never_index|System Volume Information|\$RECYCLE\.BIN|Thumbs\.db|desktop\.ini)$/i;

const BILD = new Set(['.jpg', '.jpeg', '.png', '.heic', '.heif', '.gif', '.bmp', '.webp', '.dng', '.tif', '.tiff', '.arw', '.sr2', '.raf', '.cr2', '.cr3', '.nef', '.orf', '.rw2']);
const VIDEO = new Set(['.mp4', '.mov', '.3gp', '.mkv', '.m4v', '.avi', '.mts', '.m2ts', '.wmv', '.mpg', '.mpeg', '.flv']);

/** 'bild' | 'video' | '' */
function art(name) {
  const e = path.extname(name).toLowerCase();
  if (BILD.has(e)) return 'bild';
  if (VIDEO.has(e)) return 'video';
  return '';
}

/**
 * Läuft rekursiv durch `wurzel` und teilt auf: Medien, die in den Plan kommen,
 * und alles, was **nicht** mitkommt. Begleitdateien (XML, WAV, unbekannte
 * Formate) und unlesbare Ordner dürfen nicht still verschwinden — sonst hält
 * man eine Karte für gesichert, von der ein Teil fehlt.
 * @returns {Promise<{medien: string[], nichtErfasst: string[], lesefehler: {pfad: string, grund: string}[]}>}
 */
async function durchsuche(wurzel, out = { medien: [], nichtErfasst: [], lesefehler: [] }) {
  let eintraege;
  try {
    eintraege = await fsp.readdir(wurzel, { withFileTypes: true });
  } catch (err) {
    out.lesefehler.push({ pfad: wurzel, grund: err.code || err.message });
    return out;
  }
  for (const e of eintraege) {
    if (SYSTEMEINTRAG.test(e.name)) continue;
    const p = path.join(wurzel, e.name);
    if (e.isDirectory() && UEBERSPRINGEN_ORDNER.has(e.name)) continue;
    // Versteckte Einträge und Verknüpfungen werden nicht verfolgt, aber gezählt.
    if (e.name.startsWith('.')) out.nichtErfasst.push(p);
    else if (e.isDirectory()) await durchsuche(p, out);
    else if (e.isFile() && art(e.name)) out.medien.push(p);
    else out.nichtErfasst.push(p);
  }
  return out;
}

/** Sammelt alle Medien unter `quelle`. */
async function sammleMedien(quelle) {
  return (await durchsuche(quelle)).medien;
}

/** „3 Dateien (a.xml, b.wav, c.txt)" — höchstens drei Beispiele. */
function mitBeispielen(anzahl, einzahl, mehrzahl, pfade) {
  const namen = pfade.slice(0, 3).map((p) => path.basename(p) || p).join(', ');
  return `${anzahl} ${anzahl === 1 ? einzahl : mehrzahl} (${namen}${anzahl > 3 ? ', …' : ''})`;
}

/**
 * Was auf der Quelle liegt, aber nicht im Plan steht — als Sätze für
 * Kartenfenster, Importfenster und Auftragsliste.
 * @returns {string[]} leer, wenn der Plan alles abdeckt
 */
function auslassungen({ nichtErfasst = [], lesefehler = [], uebersprungen = [] } = {}) {
  const out = [];
  if (lesefehler.length) {
    out.push(`Nicht lesbar: ${mitBeispielen(lesefehler.length, 'Ordner', 'Ordner', lesefehler.map((l) => l.pfad))}. Der Inhalt fehlt in dieser Aufstellung.`);
  }
  if (nichtErfasst.length) {
    out.push(`Nicht erfasst und nicht kopiert: ${mitBeispielen(nichtErfasst.length, 'weiterer Eintrag', 'weitere Einträge', nichtErfasst)}.`);
  }
  if (uebersprungen.length) {
    out.push(`Nicht eingeplant: ${mitBeispielen(uebersprungen.length, 'Medium', 'Medien', uebersprungen.map((u) => u.von))} — ${uebersprungen[0].grund}.`);
  }
  return out;
}

/**
 * Liest zu jeder Datei Metadaten (falls ExifTool da ist) sowie das Änderungsdatum.
 * @param {Map<string, object>} [merker] Metadaten früherer Läufe. Eine Datei mit
 *   gleicher Größe und Zeit wird nicht noch einmal gelesen.
 */
async function leseInfos(dateien, melde, merker = new Map()) {
  const stand = new Map();
  for (const p of dateien) {
    try {
      const st = fs.statSync(p);
      stand.set(p, { mtime: st.mtime, marke: `${st.size}/${st.mtimeMs}` });
    } catch (_) {
      stand.set(p, { mtime: null, marke: '' }); // dann greift der Name oder es wird übersprungen
    }
  }
  if (exif.vorhanden) {
    const offen = dateien.filter((p) => !stand.get(p).marke || (merker.get(p) || {}).marke !== stand.get(p).marke);
    const block = 1500;
    for (let i = 0; i < offen.length; i += block) {
      const teil = offen.slice(i, i + block);
      const meta = await exif.leseMetadaten(teil);
      for (const p of teil) {
        merker.set(p, { marke: stand.get(p).marke, exif: meta[exif.schluessel(path.resolve(p))] || meta[exif.schluessel(p)] || null });
      }
      melde && melde(`Aufnahmedaten: ${Math.min(i + block, offen.length)} / ${offen.length}`);
    }
  }
  return dateien.map((p) => ({
    pfad: p,
    name: path.basename(p),
    exif: (merker.get(p) || {}).exif || null,
    mtime: stand.get(p).mtime,
    art: art(p),
  }));
}

/**
 * Trockenlauf: sammelt, liest Metadaten und berechnet den Plan – verändert nichts.
 * @returns {Promise<object>} Rückgabe von buildImportPlan, ergänzt um `gefunden`
 */
async function scanImport({ quelle, schema, ktx, config, melde, merker }) {
  const { medien: dateien, nichtErfasst, lesefehler } = await durchsuche(quelle);
  melde && melde(
    `${dateien.length} Dateien gefunden` +
    (exif.vorhanden ? ', lese Aufnahmedaten …' : ' (ohne ExifTool – Datum aus Name/Änderungsdatum)'),
  );
  const infos = await leseInfos(dateien, melde, merker);
  const ergebnis = buildImportPlan({ dateien: infos, schema, ktx, config });
  // Die gelesenen Metadaten mitgeben: daraus erkennt die App, welche Kameras
  // auf der Karte waren — auch die, die noch keiner Person zugeordnet sind.
  return {
    ...ergebnis,
    gefunden: dateien.length,
    nichtErfasst,
    lesefehler,
    metadaten: infos.map((i) => i.exif).filter(Boolean),
  };
}

/**
 * Vergleich vor dem Kopieren (wie FreeFileSync): ordnet jede Quelldatei einer
 * Kategorie zu, ohne etwas zu verändern.
 *   - `neu`    : am Ziel noch nicht vorhanden → wird kopiert
 *   - `gleich` : schon vorhanden und identisch → wird übersprungen
 *   - `anders` : Zielname vorhanden, aber anderer Inhalt → wird als Kopie angelegt
 *
 * @returns {Promise<object>} Kategorien, Beispieleinträge und der volle Plan
 */
async function vergleicheImport({ quelle, zielBasis, schema, ktx, config, methode = 'zeitgroesse', melde }) {
  const scan = await scanImport({ quelle, schema, ktx, config, melde });
  const kategorien = { neu: 0, gleich: 0, anders: 0 };
  const eintraege = [];

  if (zielBasis) {
    melde && melde('Vergleiche mit dem Zielordner …');
    for (const s of scan.plan) {
      const direkt = path.join(zielBasis, ...s.zielRel.split('/'), s.zielName);
      let kategorie = 'neu';
      if (fs.existsSync(direkt)) kategorie = await sindGleich(s.von, direkt, methode) ? 'gleich' : 'anders';
      kategorien[kategorie] += 1;
      eintraege.push({
        name: path.basename(s.von),
        ziel: `${s.zielRel}/${s.zielName}`,
        datum: s.datum,
        quelle: s.quelle,
        kategorie,
      });
    }
  }

  return {
    plan: scan.plan,
    kategorien,
    eintraege,
    gefunden: scan.gefunden,
    quellen: scan.zusammenfassung.quellen,
    uebersprungenDatum: scan.uebersprungen,
    // Das Ausgelassene ohne Datum listet das Importfenster schon selbst auf.
    warnungen: [...scan.warnungen, ...auslassungen({ nichtErfasst: scan.nichtErfasst, lesefehler: scan.lesefehler })],
    jahr: scan.jahr,
    metadaten: scan.metadaten,
    zielBekannt: Boolean(zielBasis),
  };
}

// ---- Ausführen --------------------------------------------------------------

async function freierName(ordner, name) {
  const ext = path.extname(name);
  const stamm = path.basename(name, ext);
  let ziel = path.join(ordner, name);
  let n = 1;
  while (fs.existsSync(ziel)) {
    ziel = path.join(ordner, `${stamm}_${n}${ext}`);
    n += 1;
  }
  return ziel;
}

/**
 * Prüfsumme als Datenstrom: `readFileSync` bricht oberhalb von 2 GiB ab, und
 * genau solche Dateien liegen auf Videokarten.
 */
function hashDatei(pfad) {
  return new Promise((aufloesen) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(pfad, { highWaterMark: 1 << 20 })
      .on('data', (block) => h.update(block))
      .on('end', () => aufloesen(h.digest('hex')))
      .on('error', () => aufloesen(null));
  });
}

/**
 * Sind Quell- und Zieldatei „gleich"? Nach FreeFileSync-Art:
 *  - immer verschieden, wenn die Größe abweicht;
 *  - `groesse`: gleiche Größe genügt;
 *  - `zeitgroesse`: zusätzlich Änderungszeit auf 2 s genau (FAT/DST-Toleranz);
 *  - `inhalt`: zusätzlich gleiche Prüfsumme.
 */
async function sindGleich(quelle, ziel, methode = 'zeitgroesse') {
  let sq;
  let sz;
  try {
    sq = fs.statSync(quelle);
    sz = fs.statSync(ziel);
  } catch (_) {
    return false;
  }
  if (sq.size !== sz.size) return false;
  if (methode === 'groesse') return true;
  if (methode === 'inhalt') {
    const hq = await hashDatei(quelle);
    const hz = await hashDatei(ziel);
    return Boolean(hq) && hq === hz;
  }
  // zeitgroesse (Standard)
  return Math.abs(sq.mtimeMs - sz.mtimeMs) <= 2000;
}

async function verschiebe(von, ziel) {
  await fsp.rename(von, ziel).catch(async (e) => {
    if (e.code === 'EXDEV') {
      // Auf einen anderen Datenträger heißt „verschieben" kopieren und löschen.
      // Gelöscht wird erst, wenn die Kopie nachweislich denselben Inhalt hat.
      await fsp.copyFile(von, ziel, fs.constants.COPYFILE_EXCL);
      if (!(await sindGleich(von, ziel, 'inhalt'))) {
        await fsp.unlink(ziel).catch(() => {});
        throw new Error('Kopie weicht vom Original ab — die Quelldatei bleibt liegen');
      }
      await fsp.unlink(von);
    } else {
      throw e;
    }
  });
}

async function protokoll(zielBasis, zeilen) {
  const ordner = path.join(zielBasis, PROTOKOLL_ORDNER);
  await fsp.mkdir(ordner, { recursive: true });
  const stempel = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const datei = await freierName(ordner, `import_${stempel}.txt`);
  await fsp.writeFile(datei, zeilen.join('\n'), 'utf8');
  return datei;
}

/**
 * Setzt den Plan um. Kopiert (Standard) oder verschiebt die Dateien in den
 * jeweiligen Zielordner unter `zielBasis`.
 *
 * @param {object} args
 * @param {object[]} args.plan       aus {@link scanImport}
 * @param {string}   args.zielBasis  Basisordner (bei Sola der gewählte Zielordner)
 * @param {boolean}  [args.verschieben=false]
 * @param {string}   [args.methode='zeitgroesse']  wie „schon vorhanden" erkannt wird
 * @param {(text: string) => void} [args.melde]
 */
async function runImport({ plan, zielBasis, verschieben = false, methode = 'zeitgroesse', melde, sollAbbrechen, metadatenWunsch }) {
  const modus = verschieben ? 'verschoben' : 'kopiert';
  const log = [
    `Import am ${new Date().toLocaleString('de-DE')}`,
    `Modus: ${verschieben ? 'verschoben' : 'kopiert'} · Zielbasis: ${zielBasis}`,
    '',
  ];
  let erledigt = 0;
  let uebersprungen = 0;
  let abgebrochen = false;
  const fehler = [];
  // Die Kopien im Zielordner — nur in sie werden später Metadaten geschrieben,
  // nie in die Dateien auf der Karte.
  const geschrieben = [];

  if (!zielBasis) {
    return { erledigt: 0, uebersprungen: 0, abgebrochen: false, fehler: [{ von: '', grund: 'Kein Zielordner gewählt.' }], protokoll: '', modus };
  }

  for (const s of plan) {
    // Abbrechen wirkt zwischen zwei Dateien: die laufende wird fertig
    // geschrieben, danach hört der Lauf auf. So bleibt keine halbe Datei liegen.
    if (sollAbbrechen && sollAbbrechen()) {
      abgebrochen = true;
      log.push('', `ABGEBROCHEN nach ${erledigt} Dateien.`);
      break;
    }
    const zielOrdner = path.join(zielBasis, ...s.zielRel.split('/'));
    try {
      const direkt = path.join(zielOrdner, s.zielName);
      if (fs.existsSync(direkt) && await sindGleich(s.von, direkt, methode)) {
        uebersprungen += 1;
        log.push(`schon vorhanden: ${s.von}`);
      } else {
        // Änderungszeit der Quelle vor dem (möglichen) Verschieben merken.
        let quellZeit = null;
        try {
          quellZeit = fs.statSync(s.von).mtime;
        } catch (_) {
          // nicht kritisch
        }
        await fsp.mkdir(zielOrdner, { recursive: true });
        const ziel = await freierName(zielOrdner, s.zielName);
        if (verschieben) await verschiebe(s.von, ziel);
        else await fsp.copyFile(s.von, ziel, fs.constants.COPYFILE_EXCL);
        // Nach dem Kopieren nachsehen, ob wirklich alles angekommen ist. Eine
        // volle Platte oder eine mitten im Lauf abgezogene Karte fällt sonst
        // erst Wochen später auf.
        const soll = fs.statSync(ziel).size;
        const quellGroesse = verschieben ? soll : fs.statSync(s.von).size;
        if (soll !== quellGroesse) {
          throw new Error(`unvollständig kopiert (${soll} statt ${quellGroesse} Byte)`);
        }
        // Die Änderungszeit der Quelle erhalten (wie FreeFileSync) – so erkennt
        // ein späterer Vergleich dieselbe Datei wieder.
        if (quellZeit) {
          try {
            await fsp.utimes(ziel, quellZeit, quellZeit);
          } catch (_) {
            // nicht kritisch
          }
        }
        log.push(`${s.von}  ->  ${ziel}`);
        geschrieben.push(ziel);
        erledigt += 1;
      }
    } catch (err) {
      fehler.push({ von: s.von, grund: err.message });
      log.push(`FEHLER ${s.von}: ${err.message}`);
    }
    if ((erledigt + uebersprungen) % 50 === 0) {
      melde && melde(`${modus}: ${erledigt} · übersprungen: ${uebersprungen} / ${plan.length}`);
    }
  }

  // Metadaten erst nach dem Kopieren, und nur in die Kopien.
  let metaErgebnis = { geschrieben: 0, fehler: [] };
  if (!metadaten.istLeer(metadatenWunsch) && geschrieben.length > 0) {
    melde && melde(`Schreibe Metadaten in ${geschrieben.length} Dateien …`);
    metaErgebnis = await metadaten.schreibe(geschrieben, metadatenWunsch, melde);
    log.push('', `Metadaten geschrieben: ${metaErgebnis.geschrieben} Dateien`);
    for (const f of metaErgebnis.fehler) {
      fehler.push({ von: '', grund: `Metadaten: ${f.grund}` });
      log.push(`FEHLER Metadaten: ${f.grund}`);
    }
  }

  let protokollDatei = '';
  try {
    protokollDatei = await protokoll(zielBasis, log);
  } catch (err) {
    fehler.push({ von: PROTOKOLL_ORDNER, grund: `Protokoll nicht geschrieben: ${err.message}` });
  }

  return {
    erledigt,
    uebersprungen,
    abgebrochen,
    metadaten: metaErgebnis.geschrieben,
    fehler,
    protokoll: protokollDatei,
    modus,
  };
}


// ---- Prüfen und mehrere Ziele ----------------------------------------------

/**
 * Prüft, welche Dateien eines Plans auf einem Ziel schon liegen — ohne etwas zu
 * verändern. Sie prüft nur Dateien des Plans, nicht die gesamte Quellkarte.
 *
 * Gesucht wird der direkte Zielname und die durchnummerierten Varianten
 * (`name_1.jpg`), weil {@link freierName} beim Kopieren so ausweicht.
 *
 * @param {object} args
 * @param {object[]} args.plan
 * @param {string}   args.zielBasis
 * @param {string}   [args.methode='inhalt']  Vergleich; beim Prüfen ist die
 *   Prüfsumme der Standard — hier geht es um Gewissheit, nicht um Tempo.
 * @returns {Promise<{gesamt: number, vorhanden: number, fehlend: number,
 *   offen: object[], fehlendeNamen: string[]}>} `offen` sind die Planeinträge, die am Ziel fehlen
 */
async function pruefeZiel({ plan = [], zielBasis, methode = 'inhalt', melde, sollAbbrechen } = {}) {
  let vorhanden = 0;
  const offen = [];
  if (!zielBasis) {
    return { gesamt: plan.length, vorhanden: 0, fehlend: plan.length, offen: [...plan], fehlendeNamen: plan.slice(0, 40).map((s) => path.basename(s.von)) };
  }
  let i = 0;
  for (const s of plan) {
    if (sollAbbrechen && sollAbbrechen()) break;
    const ordner = path.join(zielBasis, ...s.zielRel.split('/'));
    const ext = path.extname(s.zielName);
    const stamm = path.basename(s.zielName, ext);
    let gefunden = false;
    for (let n = 0; n < 50; n += 1) {
      const kandidat = path.join(ordner, n === 0 ? s.zielName : `${stamm}_${n}${ext}`);
      // Fehlt schon der direkte Name, liegt die Datei gar nicht am Ziel —
      // durchnummeriert wird nur, wenn der Name besetzt war.
      if (!fs.existsSync(kandidat)) break;
      if (await sindGleich(s.von, kandidat, methode)) {
        gefunden = true;
        break;
      }
    }
    if (gefunden) vorhanden += 1;
    else offen.push(s);
    i += 1;
    if (i % 100 === 0) melde && melde(`geprüft: ${i} / ${plan.length}`);
  }
  return {
    gesamt: plan.length,
    vorhanden,
    fehlend: plan.length - vorhanden,
    offen,
    fehlendeNamen: offen.slice(0, 40).map((s) => path.basename(s.von)),
  };
}

/**
 * Kopiert einen Plan auf ein Ziel und prüft danach nach. Rückgabe wie
 * {@link runImport}, ergänzt um das Prüfergebnis.
 *
 * Verschoben wird hier nie: bei mehreren Zielen wäre die Karte nach dem ersten
 * Ziel leer und das zweite bekäme nichts mehr.
 */
async function sichereAufZiel({ plan, zielBasis, methode = 'zeitgroesse', melde, sollAbbrechen, metadatenWunsch }) {
  const lauf = await runImport({ plan, zielBasis, verschieben: false, methode, melde, sollAbbrechen, metadatenWunsch });
  melde && melde('Prüfe die Kopien gegen die Karte …');
  let pruefung = await pruefeZiel({ plan, zielBasis, methode: 'inhalt', melde, sollAbbrechen });
  // Der schnelle Vergleich kann eine Datei für vorhanden halten, die am Ziel
  // einen anderen Inhalt hat. Solche Dateien kommen jetzt daneben — sonst
  // bliebe die Karte bei jedem weiteren Lauf an derselben Stelle hängen.
  if (pruefung.offen.length > 0 && lauf.uebersprungen > 0 && methode !== 'inhalt' && !(sollAbbrechen && sollAbbrechen())) {
    const nachtrag = await runImport({ plan: pruefung.offen, zielBasis, methode: 'inhalt', melde, sollAbbrechen, metadatenWunsch });
    const nachPruefung = await pruefeZiel({ plan: pruefung.offen, zielBasis, methode: 'inhalt', melde, sollAbbrechen });
    lauf.erledigt += nachtrag.erledigt;
    lauf.uebersprungen = Math.max(0, lauf.uebersprungen - nachtrag.erledigt);
    lauf.abgebrochen = lauf.abgebrochen || nachtrag.abgebrochen;
    // Für diese Dateien gilt das Ergebnis des zweiten Anlaufs.
    const wiederholt = new Set(pruefung.offen.map((s) => s.von));
    lauf.fehler = [...lauf.fehler.filter((f) => !wiederholt.has(f.von)), ...nachtrag.fehler];
    pruefung = { ...nachPruefung, gesamt: plan.length, vorhanden: plan.length - nachPruefung.fehlend };
  }
  return { ...lauf, pruefung, geprueft: pruefung.vorhanden, fehlend: pruefung.fehlend };
}

module.exports = {
  BILD,
  VIDEO,
  art,
  durchsuche,
  auslassungen,
  sammleMedien,
  leseInfos,
  scanImport,
  vergleicheImport,
  runImport,
  pruefeZiel,
  sichereAufZiel,
  freierName,
  sindGleich,
  VERGLEICH_METHODEN,
  PROTOKOLL_ORDNER,
};
