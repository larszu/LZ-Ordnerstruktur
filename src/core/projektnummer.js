'use strict';

/**
 * Zentrale Projektnummer (Q920, Tailnet).
 *
 * Die App erfindet nie selbst eine Nummer: sie holt sie per
 * `POST /projektnummer`. Geht das nicht (Server aus, kein Token), entsteht der
 * Ordner ohne Nummer; der Marker `.lzm-projekt.json` trägt dann
 * `"nummer": null` und `"nachtragen": true`, und `nachtragen()` holt sie später.
 *
 * Token: macOS-Schlüsselbund (Dienst `lzm-nummern-token`, Konto `lzm`),
 * sonst Umgebungsvariable `LZM_NUMMERN_TOKEN`. Er wird nie geloggt oder gespeichert.
 * Serveradresse: Einstellung `projektnummer.server` oder `LZM_NUMMERN_URL`.
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const MARKER = '.lzm-projekt.json';
// Neu: 2026_003 (Software: S2026_003). Altformat P2026-003 / S2026-003 bleibt lesbar, wird nie umbenannt.
const NUMMER_MUSTER = /^(?:S?\d{4}_\d{3,}|[PS]\d{4}-\d{3,})$/;
/** Platzhalter für die Vorschau, solange keine echte Nummer geholt ist. */
const NUMMER_PLATZHALTER = 'JJJJ_NNN';
const ZEITLIMIT_MS = 5000;

/** Token aus Umgebung oder (macOS) Schlüsselbund; leer, wenn keines da ist. */
function holeToken(env = process.env) {
  if (env.LZM_NUMMERN_TOKEN) return Promise.resolve(env.LZM_NUMMERN_TOKEN.trim());
  if (process.platform !== 'darwin') return Promise.resolve('');
  return new Promise((resolve) => {
    execFile('security', ['find-generic-password', '-s', 'lzm-nummern-token', '-a', 'lzm', '-w'],
      { timeout: 5000 }, (err, stdout) => resolve(err ? '' : String(stdout).trim()));
  });
}

/** Adresse des Nummernservers ohne Schrägstrich am Ende; leer, wenn keine bekannt ist. */
function serverAdresse(einstellung, env = process.env) {
  return String(env.LZM_NUMMERN_URL || einstellung || '').trim().replace(/\/+$/, '');
}

async function anfrage(adresse, token, methode, pfad, body, fetchFn) {
  if (!adresse || !token) throw new Error('Kein Server oder kein Token eingerichtet.');
  const antwort = await fetchFn(`${adresse}${pfad}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(ZEITLIMIT_MS),
  });
  if (!antwort.ok) throw new Error(`Server antwortet mit ${antwort.status}.`);
  return antwort.json();
}

/**
 * Holt eine neue Nummer.
 * @returns {Promise<{ok: true, nummer: string, name: string, kunde: string|null}|{ok: false, grund: string}>}
 */
async function neueNummer({ name, kunde }, { adresse, token, fetchFn = fetch }) {
  try {
    const d = await anfrage(adresse, token, 'POST', '/projektnummer',
      { name: String(name || ''), kunde: kunde || null, quelle: 'lz-ordnerstruktur' }, fetchFn);
    if (!d || !NUMMER_MUSTER.test(String(d.nummer))) throw new Error('Unerwartete Antwort.');
    return { ok: true, nummer: d.nummer, name: d.name || name || '', kunde: d.kunde == null ? (kunde || null) : d.kunde };
  } catch (err) {
    return { ok: false, grund: err.message };
  }
}

/** Bestehende Projekte (neueste zuerst) für die Auswahl. */
async function listeProjekte({ adresse, token, fetchFn = fetch }) {
  try {
    const d = await anfrage(adresse, token, 'GET', '/projekte', null, fetchFn);
    const liste = Array.isArray(d) ? d : (d && d.projekte) || [];
    return {
      ok: true,
      projekte: liste
        .map((p) => ({ nummer: String((p && (p.nummer || p.nr)) || ''), name: (p && (p.name || p.titel)) || '', kunde: p && p.kunde != null ? p.kunde : null }))
        .filter((p) => NUMMER_MUSTER.test(p.nummer)),
    };
  } catch (err) {
    return { ok: false, grund: err.message, projekte: [] };
  }
}

/** Marker nach dem Schema aus lzm-operations/docs/projekte.md. */
function baueMarker({ nummer, name, kunde, jetzt = new Date() }) {
  const marker = {
    nummer: nummer || null,
    name: String(name || ''),
    kunde: kunde || null,
    angelegt: jetzt.toISOString(),
    quelle: 'lz-ordnerstruktur',
  };
  if (!nummer) marker.nachtragen = true;
  return marker;
}

function schreibeMarker(wurzelPfad, marker) {
  fs.writeFileSync(path.join(wurzelPfad, MARKER), `${JSON.stringify(marker, null, 2)}\n`, 'utf8');
}

function leseMarker(wurzelPfad) {
  try {
    return JSON.parse(fs.readFileSync(path.join(wurzelPfad, MARKER), 'utf8'));
  } catch (_) {
    return null;
  }
}

/**
 * Setzt die Nummer in den Namen des Projektordners: hinter das Datum
 * (`20261201_Name` -> `20261201_2026_003_Name`), sonst davor. Datumsebenen bleiben unberührt.
 */
function ordnerNameMitNummer(name, nummer) {
  const m = /^(\d{8})_(.+)$/.exec(name);
  return m ? `${m[1]}_${nummer}_${m[2]}` : `${nummer}_${name}`;
}

/**
 * Holt die fehlende Nummer für einen Ordner mit `nachtragen: true`, stellt sie dem
 * Ordnernamen voran und aktualisiert den Marker. Bei Misserfolg bleibt alles unverändert.
 * @returns {Promise<{ok: boolean, pfad?: string, nummer?: string, grund?: string}>}
 */
async function nachtragen(wurzelPfad, opt) {
  const marker = leseMarker(wurzelPfad);
  if (!marker) return { ok: false, grund: 'Kein Projektmarker im Ordner.' };
  if (marker.nummer) return { ok: true, pfad: wurzelPfad, nummer: marker.nummer };
  const r = await neueNummer({ name: marker.name, kunde: marker.kunde }, opt);
  if (!r.ok) return r;
  const neuerPfad = path.join(path.dirname(wurzelPfad), ordnerNameMitNummer(path.basename(wurzelPfad), r.nummer));
  if (fs.existsSync(neuerPfad)) return { ok: false, grund: `${path.basename(neuerPfad)} existiert schon.` };
  fs.renameSync(wurzelPfad, neuerPfad);
  const { nachtragen: _weg, ...rest } = marker;
  schreibeMarker(neuerPfad, { ...rest, nummer: r.nummer });
  return { ok: true, pfad: neuerPfad, nummer: r.nummer };
}

module.exports = { MARKER, NUMMER_MUSTER, NUMMER_PLATZHALTER, ordnerNameMitNummer, holeToken, serverAdresse, neueNummer, listeProjekte, baueMarker, schreibeMarker, leseMarker, nachtragen };
