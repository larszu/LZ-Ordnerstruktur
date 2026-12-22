'use strict';

/**
 * Drehtag beim Einstecken der Karte anlegen: Kunde, Name und Datum ergeben den
 * Ordner, die Karte liefert Datum und Kameras.
 *
 *   2026/Müller Bau/20261022_Imagefilm/Video/FX3/C0001.MP4
 *
 * Kunden stehen nirgends extra: Bekannt ist, wer auf einem Ziel schon einen
 * Ordner unter einem Jahr hat. Es entstehen nur Ordner, in die etwas kommt.
 */

const fs = require('fs');
const path = require('path');
const { sanitizeSegment } = require('./validate');

const JAHR = /^(19|20)\d{2}$/;
/** So heißen die Monatsordner des Datumsbaums, der dieselben Jahresordner nutzt. */
const MONAT = /^(19|20)\d{4}$/;
const MAX_ZEILEN = 60;

/** Woran zwei Schreibweisen als derselbe Name gelten: „Müller" = „Mueller" = „müller ". */
function vergleichsform(name) {
  return String(name || '')
    .toLowerCase()
    // Zerlegt „ü" in „u" und Punkte — macOS liefert Dateinamen teils schon so.
    .normalize('NFKD')
    .replace(/([aou])\u0308/g, '$1e')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function ordnerIn(pfad) {
  try {
    return fs.readdirSync(pfad, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !/^[._$]/.test(e.name))
      .map((e) => e.name.normalize('NFC'));
  } catch (_) {
    return [];
  }
}

/**
 * Bekannte Kunden mit ihren Jahren, der jüngste zuerst.
 * @param {string[]} basen Pfade der angeschlossenen Ziele
 * @returns {Array<{name: string, jahre: string[]}>}
 */
function sammleKunden(basen) {
  const jeName = new Map();
  for (const basis of basen || []) {
    for (const jahr of ordnerIn(basis).filter((n) => JAHR.test(n))) {
      for (const name of ordnerIn(path.join(basis, jahr))) {
        if (MONAT.test(name)) continue;
        if (!jeName.has(name)) jeName.set(name, new Set());
        jeName.get(name).add(jahr);
      }
    }
  }
  return [...jeName]
    .map(([name, jahre]) => ({ name, jahre: [...jahre].sort().reverse() }))
    .sort((a, b) => b.jahre[0].localeCompare(a.jahre[0]) || a.name.localeCompare(b.name, 'de'));
}

/** Ein bekannter Kunde, der bis auf die Schreibweise gleich heißt — sonst ''. */
function andereSchreibweise(name, kunden) {
  const form = vergleichsform(name);
  const liste = kunden || [];
  if (!form || liste.some((k) => k.name === sanitizeSegment(name))) return '';
  const treffer = liste.find((k) => vergleichsform(k.name) === form);
  return treffer ? treffer.name : '';
}

/**
 * Ältestes Aufnahmedatum als `JJJJ-MM-TT`. Angaben aus den Metadaten gehen vor:
 * Ein Änderungsdatum kann vom Kopieren stammen.
 * @param {Array<{ts: Date, quelle: string}>} plan
 */
function aeltestesDatum(plan) {
  for (const quelle of ['exif', 'name', 'mtime']) {
    const zeiten = (plan || []).filter((s) => s.quelle === quelle).map((s) => s.ts.getTime());
    if (zeiten.length === 0) continue;
    const d = new Date(zeiten.reduce((a, b) => Math.min(a, b)));
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return '';
}

/** Prüft die Eingaben. `fehler` ist leer, wenn der Ordner damit feststeht. */
function pruefe(eingabe) {
  const kunde = sanitizeSegment(eingabe && eingabe.kunde).replace(/^\.+/, '');
  const name = sanitizeSegment(eingabe && eingabe.name);
  const datum = String((eingabe && eingabe.datum) || '');
  const [j, mo, t] = datum.split('-').map(Number);
  const tag = new Date(j, mo - 1, t);
  const datumGueltig = /^(19|20)\d{2}-\d{2}-\d{2}$/.test(datum) && tag.getMonth() === mo - 1 && tag.getDate() === t;
  const fehlt = [!kunde && 'Kunde', !name && 'Name des Drehs', !datumGueltig && 'Datum'].filter(Boolean);
  let fehler = fehlt.length ? `Noch offen: ${fehlt.join(', ')}.` : '';
  // Sähe aus wie der Datumsbaum und stünde nie in der Vorschlagsliste.
  if (!fehler && MONAT.test(kunde)) fehler = 'Der Kunde darf nicht wie ein Monatsordner heißen.';
  return { kunde, name, datum, fehler };
}

/** Zielordner einer Datei, mit `/` getrennt. Ohne erkannte Kamera entfällt deren Ebene. */
function zielordner({ kunde, name, datum }, { art, kamera }) {
  return [
    datum.slice(0, 4),
    kunde,
    `${datum.replace(/-/g, '')}_${name}`,
    art === 'video' ? 'Video' : 'Foto',
    sanitizeSegment(kamera),
  ].filter(Boolean).join('/');
}

/**
 * Der Ordnerbaum, den ein Plan ergibt — für die Vorschau.
 * @param {Array<{zielRel: string}>} plan
 * @param {Array<{name: string, pfad: string}>} zieleBereit
 * @returns {{zeilen: Array<{tiefe: number, name: string, dateien: number, neu: boolean, neuAuf: string[]}>, weitere: number}}
 */
function baum(plan, zieleBereit) {
  const jeOrdner = new Map();
  for (const s of plan || []) {
    const teile = s.zielRel.split('/');
    for (let i = 1; i <= teile.length; i += 1) {
      const rel = teile.slice(0, i).join('/');
      if (!jeOrdner.has(rel)) jeOrdner.set(rel, 0);
    }
    jeOrdner.set(s.zielRel, jeOrdner.get(s.zielRel) + 1);
  }
  const bereit = zieleBereit || [];
  const alle = [...jeOrdner].sort(([a], [b]) => {
    const x = a.split('/');
    const y = b.split('/');
    for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
      if (x[i] !== y[i]) return x[i].localeCompare(y[i], 'de');
    }
    return x.length - y.length;
  });
  const zeilen = alle.slice(0, MAX_ZEILEN).map(([rel, dateien]) => {
    const teile = rel.split('/');
    const neuAuf = bereit.filter((z) => !fs.existsSync(path.join(z.pfad, ...teile))).map((z) => z.name);
    return { tiefe: teile.length - 1, name: teile.at(-1), dateien, neu: bereit.length > 0 && neuAuf.length === bereit.length, neuAuf };
  });
  return { zeilen, weitere: alle.length - zeilen.length };
}

module.exports = { vergleichsform, sammleKunden, andereSchreibweise, aeltestesDatum, pruefe, zielordner, baum };
