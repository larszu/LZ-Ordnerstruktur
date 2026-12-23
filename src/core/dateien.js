'use strict';

// Dateien vergleichen und verschieben — gemeinsam für Import und Einsortieren.
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');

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

/** Prüfsummen für einen Lauf merken: Bei Serienbildern trifft jede Datei auf viele Kandidaten. */
function hashMerker() {
  const bekannt = new Map();
  return (pfad) => {
    if (!bekannt.has(pfad)) bekannt.set(pfad, hashDatei(pfad));
    return bekannt.get(pfad);
  };
}

/**
 * Sind Quell- und Zieldatei „gleich"? Nach FreeFileSync-Art:
 *  - immer verschieden, wenn die Größe abweicht;
 *  - `groesse`: gleiche Größe genügt;
 *  - `zeitgroesse`: zusätzlich Änderungszeit auf 2 s genau (FAT/DST-Toleranz);
 *  - `inhalt`: zusätzlich gleiche Prüfsumme.
 * @param {(pfad: string) => Promise<string|null>} [hash] z. B. aus {@link hashMerker}
 */
async function sindGleich(quelle, ziel, methode = 'zeitgroesse', hash = hashDatei) {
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
    const hq = await hash(quelle);
    const hz = await hash(ziel);
    return Boolean(hq) && hq === hz;
  }
  // zeitgroesse (Standard)
  return Math.abs(sq.mtimeMs - sz.mtimeMs) <= 2000;
}

/** Verschiebt eine Datei, auch über Plattengrenzen. `ziel` muss ein freier Name sein. */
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

module.exports = { sindGleich, hashMerker, verschiebe };
