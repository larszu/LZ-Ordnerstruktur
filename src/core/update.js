'use strict';

/**
 * Updates in drei getrennten Schritten: suchen, laden, installieren. Jeden löst
 * der Nutzer aus; von allein passiert höchstens das Suchen beim Start.
 *
 * Quelle sind die Releases auf GitHub. Zu jeder Datei nennt GitHub Größe und
 * SHA-256. Geladen wird nur, was dazu passt — das fängt abgebrochene und
 * veränderte Downloads ab. Es ersetzt **keine Signatur**: Wer das Release
 * austauschen kann, kann auch die Prüfsumme austauschen (offen in #29).
 *
 * Die Pakete tragen kein Entwicklerzertifikat. Deshalb installiert die App
 * nichts selbst, sondern zeigt das geprüfte Paket im Ordner.
 *
 * Reines Modul: Netz (`abruf`) und Zielordner kommen von außen.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'https://github.com/larszu/LZ-Ordnerstruktur';
const QUELLE = {
  api: 'https://api.github.com/repos/larszu/LZ-Ordnerstruktur/releases/latest',
  pakete: `${REPO}/releases/download/`,
  seite: `${REPO}/releases`,
};
const ZEIT_SUCHE = 15_000;
/** So lange darf beim Laden nichts ankommen, bevor der Versuch als gescheitert gilt. */
const ZEIT_STILLSTAND = 60_000;

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/;

/** Ist `a` neuer als `b`? Nach SemVer; Unlesbares ist nie neuer. */
function istNeuer(a, b) {
  const x = VERSION.exec(String(a));
  const y = VERSION.exec(String(b));
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i += 1) {
    if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
  }
  // Gleiche Nummer: Die fertige Version ist neuer als ihre Vorabfassung.
  return !x[4] && Boolean(y[4]);
}

/** Dateiname des Pakets für dieses System — oder '' wenn es keins gibt. */
function paketName(version, { plattform, arch, portable }) {
  const v = String(version).replace(/^v/, '');
  if (plattform === 'darwin') return `LZ-Ordnerstruktur-${v}-${arch === 'arm64' ? 'arm64' : 'x64'}.dmg`;
  // Windows auf ARM führt das x64-Paket aus, ein eigenes gibt es nicht.
  if (plattform === 'win32') return `LZ-Ordnerstruktur-${v}-x64-${portable ? 'portable' : 'Setup'}.exe`;
  return '';
}

/** Was nach dem Laden zu tun ist — je Paket ein Satz. */
function anleitung({ plattform, portable }) {
  if (plattform === 'darwin') return 'Danach das Image öffnen und LZ Ordnerstruktur in „Programme" ziehen.';
  if (portable) return 'Danach die neue Datei an die Stelle der bisherigen legen.';
  return 'Danach das Setup starten. Es ersetzt die installierte Version.';
}

/** Änderungen als kurzer Klartext: GitHub liefert Markdown. */
function notizenText(roh, max = 800) {
  const text = String(roh || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\*\*Full Changelog\*\*.*$/gm, '')
    .replace(/ by @\S+ in https?:\/\/\S+/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[*-]\s+/gm, '• ')
    .replace(/\*\*|`/g, '')
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/**
 * Liest die Antwort der GitHub-API. Entwürfe und Vorabversionen zählen nicht:
 * angeboten wird nur der stabile Kanal.
 * @returns {{version: string, datum: string, notizen: string, paket: object|null}|null}
 */
function leseRelease(json, system, quelle = QUELLE) {
  if (!json || json.draft || json.prerelease || !VERSION.test(String(json.tag_name))) return null;
  const version = String(json.tag_name).replace(/^v/, '');
  const name = paketName(version, system);
  const roh = name && (json.assets || []).find((a) => a.name === name);
  const pruefsumme = /^sha256:([0-9a-f]{64})$/.exec(String((roh && roh.digest) || ''));
  // Ohne Prüfsumme oder mit fremder Adresse gibt es kein Paket, nur die Seite.
  const paket = roh && pruefsumme && Number(roh.size) > 0 && String(roh.browser_download_url).startsWith(quelle.pakete)
    ? { name, groesse: Number(roh.size), sha256: pruefsumme[1], url: roh.browser_download_url }
    : null;
  return { version, datum: String(json.published_at || '').slice(0, 10), notizen: notizenText(json.body), paket };
}

function sha256(pfad) {
  return new Promise((aufloesen) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(pfad)
      .on('data', (b) => h.update(b))
      .on('end', () => aufloesen(h.digest('hex')))
      .on('error', () => aufloesen(''));
  });
}

/** `name.dmg`, sonst `name_1.dmg` … — im Download-Ordner wird nichts überschrieben. */
function freierPfad(ordner, name) {
  const ext = path.extname(name);
  const stamm = path.basename(name, ext);
  let ziel = path.join(ordner, name);
  for (let n = 1; fs.existsSync(ziel); n += 1) ziel = path.join(ordner, `${stamm}_${n}${ext}`);
  return ziel;
}

class Updater {
  /**
   * @param {object} args
   * @param {string} args.version   laufende Version
   * @param {{plattform: string, arch: string, portable: boolean}} args.system
   * @param {string} args.ordner    wohin geladen wird
   * @param {typeof fetch} args.abruf
   * @param {(stand: object) => void} [args.melde]
   * @param {object} [args.quelle]  nur für Tests
   */
  constructor({ version, system, ordner, abruf, melde, quelle = QUELLE }) {
    Object.assign(this, { version, system, ordner, abruf, quelle });
    this.melder = melde || (() => {});
    this.release = null;
    this.datei = '';
    this.laden = null;
    this.zustand = { stand: 'offen', text: '', anteil: 0 };
  }

  stand() {
    const r = this.release;
    return {
      ...this.zustand,
      aktuell: this.version,
      kanal: 'stabil',
      system: { ...this.system },
      neu: r ? { version: r.version, datum: r.datum, notizen: r.notizen, paket: r.paket && { name: r.paket.name, groesse: r.paket.groesse } } : null,
      seite: r ? `${this.quelle.seite}/tag/v${r.version}` : this.quelle.seite,
      anleitung: anleitung(this.system),
    };
  }

  _setze(stand, text = '', anteil = 0) {
    this.zustand = { stand, text, anteil };
    this.melder(this.stand());
    return this.stand();
  }

  /** Schritt 1: nur nachsehen. */
  async suche() {
    // Ein laufender Download oder ein fertiges Paket geht dabei nicht verloren.
    if (['sucht', 'laedt', 'bereit'].includes(this.zustand.stand)) return this.stand();
    this._setze('sucht');
    try {
      const r = await this.abruf(this.quelle.api, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(ZEIT_SUCHE),
      });
      if (!r.ok) throw new Error(`GitHub antwortet mit ${r.status}`);
      const release = leseRelease(await r.json(), this.system, this.quelle);
      if (!release) throw new Error('Das Release ist nicht lesbar');
      this.release = istNeuer(release.version, this.version) ? release : null;
      return this._setze(this.release ? 'verfuegbar' : 'aktuell');
    } catch (err) {
      this.release = null;
      return this._setze('fehler', `Suche nicht möglich: ${err.name === 'TimeoutError' ? 'keine Antwort' : err.message}. Die App läuft unverändert weiter.`);
    }
  }

  /** Schritt 2: Paket laden und prüfen. Erst danach trägt es seinen richtigen Namen. */
  async lade() {
    const paket = this.release && this.release.paket;
    if (!paket || this.laden || this.zustand.stand === 'bereit') return this.stand();
    const abbruch = new AbortController();
    this.laden = abbruch;
    this._setze('laedt');
    let teil = '';
    let datei = null;
    let uhr = null;
    try {
      await fs.promises.mkdir(this.ordner, { recursive: true });
      // Schon einmal geladen („Später")? Dann genügt die Prüfsumme.
      const vorhanden = path.join(this.ordner, paket.name);
      if (fs.existsSync(vorhanden) && await sha256(vorhanden) === paket.sha256) {
        this.datei = vorhanden;
        return this._setze('bereit');
      }

      const wecker = () => {
        clearTimeout(uhr);
        uhr = setTimeout(() => abbruch.abort(new Error('Es kommen keine Daten mehr')), ZEIT_STILLSTAND);
      };
      wecker();
      const r = await this.abruf(paket.url, { signal: abbruch.signal });
      if (!r.ok || !r.body) throw new Error(`GitHub antwortet mit ${r.status}`);
      teil = freierPfad(this.ordner, `${paket.name}.teil`);
      datei = await fs.promises.open(teil, 'wx');
      const h = crypto.createHash('sha256');
      let geladen = 0;
      let gemeldet = 0;
      for await (const block of r.body) {
        abbruch.signal.throwIfAborted();
        wecker();
        geladen += block.length;
        if (geladen > paket.groesse) throw new Error('Das Paket ist größer als angekündigt');
        h.update(block);
        await datei.writeFile(block);
        const anteil = geladen / paket.groesse;
        if (anteil - gemeldet >= 0.01) {
          gemeldet = anteil;
          this._setze('laedt', '', anteil);
        }
      }
      abbruch.signal.throwIfAborted();
      await datei.close();
      datei = null;
      if (geladen !== paket.groesse) throw new Error('Das Paket ist unvollständig');
      if (h.digest('hex') !== paket.sha256) throw new Error('Die Prüfsumme stimmt nicht');
      const ziel = freierPfad(this.ordner, paket.name);
      await fs.promises.rename(teil, ziel);
      teil = '';
      this.datei = ziel;
      return this._setze('bereit');
    } catch (err) {
      if (abbruch.vomNutzer) return this._setze('verfuegbar', 'Laden abgebrochen.');
      const grund = abbruch.signal.aborted && abbruch.signal.reason ? abbruch.signal.reason.message : err.message;
      return this._setze('verfuegbar', `Laden gescheitert: ${grund}. Es wurde nichts installiert.`);
    } finally {
      clearTimeout(uhr);
      if (datei) await datei.close().catch(() => {});
      if (teil) await fs.promises.unlink(teil).catch(() => {});
      this.laden = null;
    }
  }

  abbrechen() {
    if (this.laden) {
      this.laden.vomNutzer = true;
      this.laden.abort();
    }
    return this.stand();
  }

  /**
   * Schritt 3 vorbereiten: Das Paket lag seit dem Laden offen im
   * Download-Ordner — unmittelbar vor der Übergabe wird es noch einmal geprüft.
   * @returns {Promise<string>} Pfad oder '' wenn es nicht mehr stimmt
   */
  async geprueftesPaket() {
    if (this.zustand.stand !== 'bereit') return '';
    if (await sha256(this.datei) === this.release.paket.sha256) return this.datei;
    this.datei = '';
    this._setze('verfuegbar', 'Das geladene Paket fehlt oder wurde verändert. Bitte neu laden.');
    return '';
  }
}

module.exports = { QUELLE, Updater, istNeuer, paketName, leseRelease, notizenText, anleitung };
