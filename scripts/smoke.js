'use strict';

/**
 * Headless-Durchlauf durch die fertige App.
 *
 * Startet den echten Hauptprozess, klickt sich durch die Oberfläche, legt eine
 * Ordnerstruktur auf der Platte an, importiert von einer nachgebauten
 * Speicherkarte und lässt die vier Aufräum-Aufgaben laufen. Nebenbei entstehen
 * die Screenshots für die README.
 *
 *   npm run smoke              (unter Linux via xvfb-run)
 *   npm run smoke -- --keep    Arbeitsordner nicht aufräumen
 *
 * Beendet sich mit Code 1, sobald eine Prüfung fehlschlägt.
 */

const crypto = require('crypto');
const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const WURZEL = path.join(__dirname, '..');
const SCREENSHOTS = path.join(WURZEL, 'docs', 'screenshots');
const BEHALTEN = process.argv.includes('--keep');

// Eigene Dateien in einen Wegwerfordner umleiten, damit ein echter
// Benutzerdatenordner vom Testlauf unberührt bleibt.
const arbeitsordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-smoke-'));
process.env.LZ_USER_DATA = path.join(arbeitsordner, 'userdata');
process.env.SOLA_USER_PRESETS = path.join(arbeitsordner, 'userdata', 'presets');

// Auf CI-Runnern gibt es keine GPU. Ohne Software-Rendering liefert
// capturePage() dort nur einen UnknownVizError. Muss vor dem ready-Ereignis
// stehen, also vor dem Laden des Hauptprozesses.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');

require(path.join(WURZEL, 'src', 'main', 'main.js'));

const { buildPlan } = require(path.join(WURZEL, 'src', 'core', 'structure'));
const presetStore = require(path.join(WURZEL, 'src', 'core', 'presetStore'));

const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const fehler = [];

function pruefe(bedingung, beschreibung, detail) {
  if (bedingung) {
    console.log(`  ok   ${beschreibung}`);
  } else {
    console.error(`  FEHL ${beschreibung}${detail ? ` — ${detail}` : ''}`);
    fehler.push(beschreibung);
  }
}

/** Nimmt das Fenster auf, nachdem der Inhalt nach oben gescrollt wurde. */
async function screenshot(win, name, zuAbschnitt) {
  if (zuAbschnitt) {
    await win.webContents.executeJavaScript(
      `document.querySelector(${JSON.stringify(zuAbschnitt)}).scrollIntoView({ block: 'start' })`,
      true,
    );
    await warten(400);
  } else {
    await win.webContents.executeJavaScript(
      "(document.querySelector('main') || document.documentElement).scrollTop = 0",
      true,
    );
    await warten(200);
  }
  // Ein misslungener Screenshot darf die übrigen Prüfungen nicht verschlucken.
  try {
    const bild = await win.webContents.capturePage();
    fs.mkdirSync(SCREENSHOTS, { recursive: true });
    fs.writeFileSync(path.join(SCREENSHOTS, name), bild.toPNG());
    console.log(`  bild ${name}`);
  } catch (err) {
    console.error(`  FEHL Screenshot ${name} — ${err.message}`);
    fehler.push(`Screenshot ${name}`);
  }
}

/** Zählt alle Ordner unterhalb eines Pfades. */
function zaehleOrdner(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .reduce((summe, e) => summe + 1 + zaehleOrdner(path.join(dir, e.name)), 0);
}

/** Die Konfiguration, die der Testlauf in der Oberfläche einstellt. */
const TEST_CONFIG = {
  teens: { start: '2026-06-13', tage: 8, bereiche: ['foto', 'video', 'orga'], fotografen: ['Lars', 'Maja'], videografen: ['Jonas'] },
  kids: { start: '2026-08-01', tage: 8, bereiche: ['showfiles'], fotografen: [], videografen: [] },
  // Kürzere Dauer, damit die Einstellung im Durchlauf wirklich geprüft wird.
  sofa: { start: '2026-09-05', tage: 4, bereiche: ['showfiles'], fotografen: [], videografen: [] },
  next: { start: '2026-10-02', tage: 3, bereiche: ['orga'], fotografen: [], videografen: [] },
};

/** Füllt das Formular so, wie es ein Klick durch die Oberfläche täte. */
const FORMULAR_FUELLEN = `(async () => {
  const config = ${JSON.stringify(TEST_CONFIG)};
  const anhaken = (el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); };

  for (const [schluessel, daten] of Object.entries(config)) {
    const karte = document.querySelector('.projekt[data-projekt="' + schluessel + '"]');
    anhaken(karte.querySelector('.projekt-aktiv'));

    const start = karte.querySelector('.projekt-start');
    start.value = daten.start;
    start.dispatchEvent(new Event('change', { bubbles: true }));

    const tage = karte.querySelector('.projekt-tage');
    tage.value = String(daten.tage);
    tage.dispatchEvent(new Event('input', { bubbles: true }));

    for (const bereich of daten.bereiche) anhaken(karte.querySelector('[data-bereich="' + bereich + '"]'));

    for (const liste of ['fotografen', 'videografen']) {
      daten[liste].forEach((name, i) => {
        const feld = karte.querySelector('.namen-spalte[data-liste="' + liste + '"] input[data-index="' + i + '"]');
        feld.value = name;
        feld.dispatchEvent(new Event('input', { bubbles: true }));
        feld.dispatchEvent(new Event('blur', { bubbles: true }));
      });
    }
  }

  const kuerzel = document.getElementById('kuerzel');
  kuerzel.value = 'L.Z.';
  kuerzel.dispatchEvent(new Event('input', { bubbles: true }));

  await new Promise((r) => setTimeout(r, 600));
  document.getElementById('vorschauBox').open = true;
  await new Promise((r) => setTimeout(r, 300));

  return {
    planInfo: document.getElementById('planInfo').textContent,
    vorschauZeilen: document.getElementById('vorschauBaum').textContent.split('\\n').filter(Boolean).length,
    presetsAktiv: !document.getElementById('btnPresets').disabled,
    projektKarten: document.querySelectorAll('.projekt').length,
    presetAnlaesse: [...document.querySelectorAll('#presetSola option')].map((o) => o.value),
    teensNamenFrei: [...document.querySelectorAll('.projekt[data-projekt="teens"] .namen-spalte input')].filter((i) => !i.disabled).length,
    kidsNamenFrei: [...document.querySelectorAll('.projekt[data-projekt="kids"] .namen-spalte input')].filter((i) => !i.disabled).length,
  };
})()`;

/** Misst, ob der Seiteninhalt in die Fensterbreite passt. */
const LAYOUT_MESSEN = `(() => ({
  breite: document.documentElement.clientWidth,
  inhaltsbreite: document.documentElement.scrollWidth,
  tabelleScrollt: (() => {
    const box = document.querySelector('.tabelle-scroll');
    return box ? box.scrollWidth > box.clientWidth : false;
  })(),
  projektSpalten: getComputedStyle(document.getElementById('projekte')).gridTemplateColumns.split(' ').length,
}))()`;

/** Wartet, bis eine Aufgabe ihre Vorschau bzw. ihren Lauf beendet hat. */
const aufgabeLaufen = (aufgabe, knopf) => `(async () => {
  const abschnitt = document.getElementById('ansicht-${aufgabe}');
  abschnitt.querySelector('.${knopf}').click();
  for (let i = 0; i < 120; i += 1) {
    await new Promise((r) => setTimeout(r, 100));
    const knopfAn = abschnitt.querySelector('.${knopf}');
    const text = abschnitt.querySelector('.fortschritt').textContent;
    if (!/Prüfe|Arbeite|Durchsuche/.test(knopfAn.textContent + text) && text) break;
  }
  return {
    fortschritt: abschnitt.querySelector('.fortschritt').textContent,
    zusammenfassung: abschnitt.querySelector('.zusammenfassung').textContent,
    zeilen: abschnitt.querySelectorAll('.liste li').length,
    kannAusfuehren: !abschnitt.querySelector('.ausfuehren').disabled,
  };
})()`;

/** Nachgebauter Nummernserver; der Testlauf spricht nie mit der echten Q920. */
const NUMMERN = { zaehler: 1, aufrufe: 0 };
const nummernServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    NUMMERN.aufrufe += 1;
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer smoke-token') return res.writeHead(401).end('{}');
    if (req.method === 'POST' && req.url === '/projektnummer') {
      const nummer = `2026_${String(NUMMERN.zaehler++).padStart(3, '0')}`;
      return res.writeHead(201).end(JSON.stringify({ nummer, name: JSON.parse(body).name }));
    }
    if (req.method === 'GET' && req.url === '/projekte') {
      return res.writeHead(200).end(JSON.stringify([{ nummer: '2026_900', name: 'Bestehendes Projekt', kunde: null }]));
    }
    return res.writeHead(404).end('{}');
  });
});

// Ein erfundenes Release, damit der Durchlauf ohne Internet läuft. Der dritte
// Schritt zeigt sonst das Paket im Dateimanager und beendet die App.
const PAKET = Buffer.alloc(2_000_000, 'LZ');
const uebergeben = [];
let beendet = 0;
shell.showItemInFolder = (pfad) => uebergeben.push(pfad);
app.quit = () => { beendet += 1; };
const updateServer = http.createServer((req, res) => {
  if (req.url !== '/latest') return res.end(PAKET);
  const name = 'LZ-Ordnerstruktur-99.0.0-arm64.dmg';
  return res.end(JSON.stringify({
    tag_name: 'v99.0.0',
    published_at: '2026-12-22T09:00:00Z',
    body: '* Beispiel für eine Änderung',
    assets: [{
      name,
      size: PAKET.length,
      digest: `sha256:${crypto.createHash('sha256').update(PAKET).digest('hex')}`,
      browser_download_url: `${process.env.LZ_UPDATE_PROBE}/${name}`,
    }],
  }));
});
updateServer.listen(0, '127.0.0.1', () => {
  process.env.LZ_UPDATE_PROBE = `http://127.0.0.1:${updateServer.address().port}`;
});

app.whenReady().then(async () => {
  await new Promise((r) => nummernServer.listen(0, '127.0.0.1', r));
  process.env.LZM_NUMMERN_TOKEN = 'smoke-token';
  process.env.LZM_NUMMERN_URL = `http://127.0.0.1:${nummernServer.address().port}`;
  const ziel = path.join(arbeitsordner, 'ziel');
  try {
    await warten(2500);
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) throw new Error('Es wurde kein Fenster geöffnet.');

    win.webContents.on('console-message', (e) => {
      if (e.level === 'error' || e.level === 3) {
        console.error(`  FEHL Renderer-Fehler: ${e.message}`);
        fehler.push('Renderer-Fehler');
      }
    });
    const imFenster = (js) => win.webContents.executeJavaScript(js, true);
    const geheZu = async (ansicht) => {
      await imFenster(`zeigeAnsicht(${JSON.stringify(ansicht)})`);
      await warten(250);
    };

    console.log('\n· Darstellung');
    // Headless Chrome meldet immer „dunkel". Die Aufnahmen für die README
    // sollen hell sein, also wird hier über den Schalter der App umgestellt —
    // und dabei gleich geprüft, dass er wirkt.
    const dunkelZuerst = await imFenster("document.documentElement.dataset.theme || 'auto'");
    const nachHell = await imFenster(`(async () => {
      document.querySelector('.themen button[data-thema="hell"]').click();
      await new Promise((r) => setTimeout(r, 300));
      return {
        theme: document.documentElement.dataset.theme,
        gedrueckt: document.querySelector('.themen button[data-thema="hell"]').getAttribute('aria-pressed'),
        grund: getComputedStyle(document.body).backgroundColor,
        gemerkt: (await lz.einstellungenLesen()).thema,
      };
    })()`);
    pruefe(dunkelZuerst === 'auto', 'ohne Wahl folgt die Oberfläche dem System', dunkelZuerst);
    pruefe(nachHell.theme === 'light', 'der Schalter stellt auf Hell um', nachHell.theme);
    pruefe(nachHell.gedrueckt === 'true', 'der gewählte Knopf ist als gedrückt markiert');
    pruefe(nachHell.gemerkt === 'hell', 'die Wahl wird gemerkt', nachHell.gemerkt);

    console.log('\n· Startseite');
    const schritteStand = await imFenster(`({
      sichtbar: !document.getElementById('schritte').hidden,
      stand: document.getElementById('schritteStand').textContent,
      punkte: document.querySelectorAll('#schritteListe li').length,
      offen: document.querySelectorAll('#schritteListe li:not([data-erledigt])').length,
    })`);
    pruefe(schritteStand.sichtbar, 'die Liste „Erste Schritte" steht auf der Startseite');
    pruefe(schritteStand.punkte === 4, 'sie hat vier Punkte', String(schritteStand.punkte));
    pruefe(schritteStand.offen === 4, 'am Anfang ist noch keiner erledigt', `offen: ${schritteStand.offen}`);
    await screenshot(win, '01-start.png');
    const vorlagenNamen = await imFenster('zustand.vorlagen.map((v) => v.id).join(", ")');
    pruefe(
      vorlagenNamen === 'sola, projekt, reise, privat, leer',
      'die fünf mitgelieferten Vorlagen stehen zur Auswahl',
      vorlagenNamen,
    );
    const startVorgaben = await imFenster('zustand.vorgaben.length');
    pruefe(startVorgaben === 5, 'die fünf mitgelieferten Lightroom-Vorgaben sind gelistet', `gelistet: ${startVorgaben}`);

    const werkzeuge = await imFenster('JSON.stringify(zustand.info.werkzeuge)').then(JSON.parse);
    pruefe(werkzeuge.exiftool === true, 'ExifTool steht bereit');
    pruefe(
      werkzeuge.exiftoolQuelle === 'mitgeliefert',
      'ExifTool kommt aus dem Paket, nicht vom Rechner',
      werkzeuge.exiftoolQuelle,
    );

    console.log('\n· Ordnerstruktur ausfüllen');
    await geheZu('struktur');
    const zustand = await imFenster(FORMULAR_FUELLEN);
    const plan = buildPlan(
      Object.fromEntries(
        Object.entries(TEST_CONFIG).map(([key, daten]) => [
          key,
          {
            aktiv: true,
            start: daten.start,
            tage: daten.tage,
            bereiche: Object.fromEntries(daten.bereiche.map((b) => [b, true])),
            fotografen: daten.fotografen,
            videografen: daten.videografen,
          },
        ]),
      ),
    );
    pruefe(
      zustand.vorschauZeilen === plan.ordner.length,
      'die Vorschau zeigt genau den geplanten Baum',
      `Vorschau ${zustand.vorschauZeilen}, Plan ${plan.ordner.length}`,
    );
    pruefe(zustand.planInfo.includes('Sola_2026'), 'das Jahr kommt aus dem Startdatum', zustand.planInfo);
    pruefe(zustand.projektKarten === 4, 'alle vier Solas stehen zur Auswahl', `${zustand.projektKarten} Karten`);
    pruefe(
      zustand.presetAnlaesse.join(', ') === 'Teens, Kids, SOFA, Sola next',
      'die Lightroom-Vorgaben lassen sich für jeden Block erzeugen',
      zustand.presetAnlaesse.join(', '),
    );
    pruefe(zustand.teensNamenFrei === 20, 'Foto und Video geben je zehn Namensfelder frei', String(zustand.teensNamenFrei));
    pruefe(zustand.kidsNamenFrei === 0, 'ohne Foto/Video bleiben die Namensfelder gesperrt', String(zustand.kidsNamenFrei));
    await screenshot(win, '02-ausgefuellt.png');

    console.log('\n· Ordnerstruktur anlegen');
    fs.mkdirSync(ziel, { recursive: true });
    const meldung = await imFenster(`(async () => {
      zustand.pfad = ${JSON.stringify(ziel)};
      await aktualisiereStruktur();
      document.getElementById('btnErstellen').click();
      await new Promise((r) => setTimeout(r, 1500));
      return document.getElementById('meldungen').textContent;
    })()`);
    const aufPlatte = zaehleOrdner(ziel);
    pruefe(aufPlatte === plan.ordner.length, 'jeder geplante Ordner liegt auf der Platte', `${aufPlatte} von ${plan.ordner.length}`);
    pruefe(/angelegt/.test(meldung), 'die Erfolgsmeldung bleibt stehen', meldung.slice(0, 80));

    const tagesordner = fs
      .readdirSync(path.join(ziel, 'Sola_2026', '01_Teens', '01_Foto'))
      .sort((a, b) => a.localeCompare(b, 'de'));
    pruefe(
      tagesordner[0] === '1_Tag_13-06-2026' && tagesordner[7] === '8_Tag_20-06-2026',
      'die Tagesordner sortieren nach Tag',
      tagesordner.join(', '),
    );
    pruefe(tagesordner[8] === 'LR Kataloge', '"LR Kataloge" steht hinter den Tagesordnern', tagesordner[8]);
    const solaOrdner = fs.readdirSync(path.join(ziel, 'Sola_2026')).sort();
    pruefe(
      solaOrdner.join(', ') === '01_Teens, 02_Kids, 03_SOFA, 04_Sola_next',
      'jedes Sola bekommt seinen festen Ordner',
      solaOrdner.join(', '),
    );
    const sofaTage = fs.readdirSync(path.join(ziel, 'Sola_2026', '03_SOFA', '01_Showfiles'));
    pruefe(sofaTage.length === 4, 'die eingestellte Dauer schlägt auf die Tagesordner durch', `${sofaTage.length} statt 4`);
    await screenshot(win, '03-erstellt.png');

    console.log('\n· Vorlage wechseln und anpassen');
    const privatZiel = path.join(arbeitsordner, 'privat');
    fs.mkdirSync(privatZiel, { recursive: true });
    const privat = await imFenster(`(async () => {
      const wahl = document.getElementById('vorlageWahl');
      wahl.value = 'projekt';
      wahl.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      const name = document.getElementById('projektName');
      name.value = 'Hochzeit Meier';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      const datum = document.getElementById('datum');
      datum.value = '2026-12-01';
      datum.dispatchEvent(new Event('input', { bubbles: true }));
      const karte = document.querySelector('.projekt');
      karte.querySelector('.projekt-aktiv').checked = true;
      karte.querySelector('.projekt-aktiv').dispatchEvent(new Event('change', { bubbles: true }));
      for (const b of ['foto', 'video', 'unterlagen']) {
        const box = karte.querySelector('[data-bereich="' + b + '"]');
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 400));
      zustand.pfad = ${JSON.stringify(privatZiel)};
      await aktualisiereStruktur();
      document.getElementById('btnErstellen').click();
      await new Promise((r) => setTimeout(r, 1200));
      return { wurzel: zustand.letzterPlan.wurzel, datumSichtbar: !document.getElementById('feldDatum').hidden, nameSichtbar: !document.getElementById('feldName').hidden };
    })()`);
    pruefe(privat.wurzel === '2026/202612/20261201_JJJJ_NNN_Hochzeit Meier', 'die Vorschau zeigt Datumsebenen, Nummer und Namen im Projektordner', privat.wurzel);
    pruefe(privat.datumSichtbar, 'das Datumsfeld erscheint bei Vorlagen mit Datumsebenen');
    pruefe(privat.nameSichtbar, 'das Namensfeld erscheint nur, wenn die Vorlage es braucht');
    pruefe(
      fs.existsSync(path.join(privatZiel, '2026', '202612', '20261201_2026_001_Hochzeit Meier', '01_Foto', '01_Original')),
      'die Bereiche der privaten Vorlage liegen auf der Platte',
    );
    pruefe(
      !fs.existsSync(path.join(privatZiel, '2026', '202612', '20261201_2026_001_Hochzeit Meier', '03_Grafik')),
      'nicht angewählte Bereiche entstehen nicht',
    );

    await screenshot(win, '16-projektnummer.png');
    const marker = JSON.parse(fs.readFileSync(path.join(privatZiel, '2026', '202612', '20261201_2026_001_Hochzeit Meier', '.lzm-projekt.json'), 'utf8'));
    pruefe(marker.nummer === '2026_001' && marker.name === 'Hochzeit Meier' && !marker.nachtragen, 'der Projektmarker trägt die gezogene Nummer', JSON.stringify(marker));
    const liste = await imFenster("[...document.getElementById('nummerWahl').options].map((o) => o.value)");
    pruefe(liste.includes('2026_900'), 'bestehende Projekte stehen zur Auswahl', liste.join(', '));

    // Server nicht erreichbar: Ordner ohne Nummer, markiert, später nachtragen
    const echterServer = process.env.LZM_NUMMERN_URL;
    process.env.LZM_NUMMERN_URL = 'http://127.0.0.1:1';
    const aus = await imFenster(`(async () => {
      const name = document.getElementById('projektName');
      name.value = 'Ohne Server';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      document.getElementById('btnErstellen').click();
      await new Promise((r) => setTimeout(r, 1500));
      return document.getElementById('meldungen').textContent;
    })()`);
    const ohneNummer = path.join(privatZiel, '2026', '202612', '20261201_Ohne Server');
    pruefe(/Ohne Projektnummer/.test(aus) && fs.existsSync(ohneNummer), 'ohne Server entsteht der Ordner ohne Nummer', aus.slice(0, 90));
    const offlineMarker = JSON.parse(fs.readFileSync(path.join(ohneNummer, '.lzm-projekt.json'), 'utf8'));
    pruefe(offlineMarker.nummer === null && offlineMarker.nachtragen === true, 'der Marker merkt sich „nachtragen“', JSON.stringify(offlineMarker));
    process.env.LZM_NUMMERN_URL = echterServer;
    await imFenster("nummerNachtragen(" + JSON.stringify(ohneNummer) + ")");
    await warten(800);
    pruefe(fs.existsSync(path.join(privatZiel, '2026', '202612', '20261201_2026_002_Ohne Server')), 'Nummer nachtragen benennt den Ordner um');

    await geheZu('vorlagen');
    const eigene = await imFenster(`(async () => {
      document.getElementById('editorWahl').value = 'projekt';
      oeffneEditor('projekt');
      const name = document.getElementById('editorName');
      name.value = 'Meine Hochzeitsvorlage';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      // Über den Knopf anlegen und dann füllen — genau der Weg der Oberfläche.
      document.getElementById('btnBereichNeu').click();
      const neu = zustand.entwurf.bereiche[zustand.entwurf.bereiche.length - 1];
      neu.label = 'Gastgeschenke';
      neu.unterordner = ['01_Ideen'];
      zeichneBereichZeilen();
      await new Promise((r) => setTimeout(r, 500));
      const probeVorher = document.getElementById('editorProbe').textContent;
      document.getElementById('btnVorlageKopie').click();
      await new Promise((r) => setTimeout(r, 900));
      return {
        ids: zustand.vorlagen.map((v) => v.id),
        aktiv: zustand.vorlage.id,
        bereiche: zustand.vorlage.bereiche.map((b) => b.label),
        probe: probeVorher,
      };
    })()`);
    pruefe(eigene.ids.includes('meine-hochzeitsvorlage'), 'eine eigene Vorlage lässt sich speichern', eigene.ids.join(', '));
    pruefe(eigene.bereiche.includes('Gastgeschenke'), 'der neue Bereich steht in der eigenen Vorlage', eigene.bereiche.join(', '));
    pruefe(eigene.ids.includes('projekt'), 'die mitgelieferte Vorlage bleibt unverändert erhalten');
    pruefe(
      eigene.probe.includes('Gastgeschenke') && eigene.probe.includes('01_Ideen'),
      'der Editor zeigt den Baum, den der Entwurf ergäbe',
      eigene.probe.split('\n').slice(0, 3).join(' / '),
    );
    await screenshot(win, '07-vorlage.png');
    await screenshot(win, '10-vorlage-probe.png', '#editorProbe');

    // Zurück auf Sola, damit Import und Screenshots darauf aufsetzen.
    await geheZu('struktur');
    await imFenster(`(async () => {
      const wahl = document.getElementById('vorlageWahl');
      wahl.value = 'sola';
      wahl.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 500));
      zustand.pfad = ${JSON.stringify(ziel)};
      await aktualisiereStruktur();
    })()`);

    console.log('\n· Lightroom-Vorgaben verwalten');
    await geheZu('lightroom');
    // Den Dateidialog überspringen und stattdessen direkt einlesen; alles
    // Weitere läuft danach über die echten IPC-Aufrufe der Oberfläche.
    const eigeneQuelle = path.join(arbeitsordner, 'Sonnenuntergang.xmp');
    fs.copyFileSync(path.join(WURZEL, 'resources', 'presets', 'SOLA_Draussen.xmp'), eigeneQuelle);
    const importiert = presetStore.importPreset({
      quellPfad: eigeneQuelle,
      userDir: process.env.SOLA_USER_PRESETS,
      bundledDir: path.join(WURZEL, 'resources', 'presets'),
    });
    pruefe(importiert.ok, 'eine eigene Vorgabe lässt sich einlesen', importiert.grund);

    const nachImport = await imFenster(`(async () => {
      zeigeVorgaben(await lz.presetsListe());
      await new Promise((r) => setTimeout(r, 200));
      const zeilen = [...document.querySelectorAll('#vorgabenListe tr')];
      return {
        anzahl: zeilen.length,
        eigene: zeilen.filter((z) => z.textContent.includes('eigen')).length,
        entfernenKnoepfe: document.querySelectorAll('#vorgabenListe .knopf-klein').length,
      };
    })()`);
    pruefe(nachImport.anzahl === 6, 'die eigene Vorgabe erscheint in der Tabelle', `Zeilen: ${nachImport.anzahl}`);
    pruefe(nachImport.eigene === 1, 'sie ist als "eigen" gekennzeichnet', String(nachImport.eigene));
    pruefe(nachImport.entfernenKnoepfe === 1, 'nur eigene Vorgaben lassen sich entfernen', String(nachImport.entfernenKnoepfe));
    await screenshot(win, '04-vorgaben.png');

    // Abwählen über die Oberfläche, inklusive Rückweg über das Manifest.
    const nachAbwahl = await imFenster(`(async () => {
      const zeile = [...document.querySelectorAll('#vorgabenListe tr')].find((z) => z.dataset.datei === 'RAW.lrtemplate');
      const box = zeile.querySelector('input[type=checkbox]');
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      return zustand.vorgaben.filter((v) => v.aktiv).length;
    })()`);
    pruefe(nachAbwahl === 5, 'eine abgewählte Vorgabe zählt nicht mehr mit', String(nachAbwahl));

    const nachEntfernen = await imFenster(`(async () => {
      const zeile = [...document.querySelectorAll('#vorgabenListe tr')].find((z) => z.dataset.datei === 'Sonnenuntergang.xmp');
      zeile.querySelector('.knopf-klein').click();
      await new Promise((r) => setTimeout(r, 500));
      return document.querySelectorAll('#vorgabenListe tr').length;
    })()`);
    pruefe(nachEntfernen === 5, 'nach dem Entfernen bleiben die mitgelieferten übrig', String(nachEntfernen));

    console.log('\n· Importfenster');
    // Quelle mit datierten Dateinamen, damit der Import auch ohne ExifTool
    // (auf dem CI-Runner ist keines installiert) das Datum bestimmen kann.
    const importQuelle = path.join(arbeitsordner, 'karte');
    fs.mkdirSync(path.join(importQuelle, 'DCIM'), { recursive: true });
    fs.writeFileSync(path.join(importQuelle, '20260613_101010_a.jpg'), 'AAA'); // Tag 1
    fs.writeFileSync(path.join(importQuelle, 'DCIM', '20260615_120000_b.jpg'), 'BBBB'); // Tag 3, rekursiv
    fs.writeFileSync(path.join(importQuelle, '20260501_090000_c.jpg'), 'CC'); // außerhalb der Sola-Woche

    await geheZu('import');
    await imFenster("document.getElementById('btnImportFenster').click()");
    await warten(1200);
    const importWin = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('import.html'));
    pruefe(Boolean(importWin), 'das Importfenster öffnet sich als eigenes Fenster');

    if (importWin) {
      importWin.webContents.on('console-message', (e) => {
        if (e.level === 'error' || e.level === 3) {
          console.error(`  FEHL Importfenster-Fehler: ${e.message}`);
          fehler.push('Importfenster-Fehler');
        }
      });
      await warten(600); // Kontext + Geräteliste laden lassen
      const imImport = (js) => importWin.webContents.executeJavaScript(js, true);

      const importErg = await imImport(`(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const setSel = (id, val) => { const el = document.getElementById(id); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
        setSel('schema', 'sola'); await sleep(100);
        setSel('sola', 'teens'); await sleep(50);
        setSel('bereich', 'foto'); await sleep(50);
        setSel('person', 'Lars'); await sleep(50);
        setzeQuelle(${JSON.stringify(importQuelle)});
        await sleep(50);
        document.getElementById('btnVergleichen').click();
        await sleep(900);
        const kacheln = document.getElementById('kacheln').textContent;
        const zeilen = document.querySelectorAll('#ergebnisListe tr').length;
        const kannKopieren = !document.getElementById('btnKopieren').disabled;
        document.getElementById('btnKopieren').click();
        await sleep(1400);
        return { kacheln, zeilen, kannKopieren, fortschritt: document.getElementById('fortschritt').textContent };
      })()`);

      pruefe(/2/.test(importErg.kacheln), 'der Vergleich zählt die neuen Dateien', importErg.kacheln.replace(/\s+/g, ' '));
      pruefe(importErg.zeilen >= 2, 'das Vergleichsergebnis listet die Dateien', `Zeilen: ${importErg.zeilen}`);
      pruefe(importErg.kannKopieren, 'nach dem Vergleich lässt sich kopieren', importErg.fortschritt);
      await screenshot(importWin, '06-import.png');

      const importRaw1 = path.join(ziel, 'Sola_2026', '01_Teens', '01_Foto', '1_Tag_13-06-2026', '05_Lars', '01_ImportRAW');
      const importRaw3 = path.join(ziel, 'Sola_2026', '01_Teens', '01_Foto', '3_Tag_15-06-2026', '05_Lars', '01_ImportRAW');
      pruefe(fs.existsSync(path.join(importRaw1, '20260613_101010_a.jpg')), 'das Tag-1-Foto landet im ImportRAW-Ordner');
      pruefe(fs.existsSync(path.join(importRaw3, '20260615_120000_b.jpg')), 'das Datum trifft den Tag-3-Ordner (auch aus einem Unterordner)');
      pruefe(fs.existsSync(path.join(importQuelle, '20260613_101010_a.jpg')), 'die Quelldatei bleibt erhalten (kopiert, nicht verschoben)');
      pruefe(fs.existsSync(path.join(ziel, '_Import-Protokolle')), 'der Import schreibt ein Protokoll');

      // Ein zweiter Vergleich muss alles als „schon vorhanden" erkennen.
      const zweit = await imImport(`(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById('btnVergleichen').click();
        await sleep(900);
        return document.getElementById('kacheln').textContent;
      })()`);
      pruefe(/vorhanden/.test(zweit), 'der zweite Vergleich erkennt die Dateien als schon vorhanden', zweit.replace(/\s+/g, ' '));

      importWin.close();
      await warten(300);
    }

    // ---------------------------------------------------------------------
    console.log('\n· Fotos einsortieren');
    const chaos = path.join(arbeitsordner, 'chaos');
    fs.mkdirSync(path.join(chaos, 'kram'), { recursive: true });
    fs.writeFileSync(path.join(chaos, '20240712_140000.jpg'), 'foto-a');
    fs.writeFileSync(path.join(chaos, 'kram', '20240712_150000.jpg'), 'foto-b');
    fs.writeFileSync(path.join(chaos, '20251224_180000.mp4'), 'video-c');
    const fotoZiel = path.join(arbeitsordner, 'fotos-sortiert');

    await geheZu('fotos');
    const fotoVorschau = await imFenster(`(async () => {
      const a = document.getElementById('ansicht-fotos');
      a.querySelector('input[data-rolle="quelle"]').value = ${JSON.stringify(chaos)};
      a.querySelector('input[data-rolle="ziel"]').value = ${JSON.stringify(fotoZiel)};
      a.querySelector('[data-opt="schema"]').value = 'jahr-monat-tag';
      return true;
    })()`);
    pruefe(fotoVorschau === true, 'die Felder der Aufgabe lassen sich setzen');

    const fotoGeprueft = await imFenster(aufgabeLaufen('fotos', 'pruefen'));
    pruefe(/3/.test(fotoGeprueft.zusammenfassung), 'die Vorschau findet alle drei Dateien', fotoGeprueft.zusammenfassung.replace(/\s+/g, ' '));
    pruefe(fotoGeprueft.zeilen === 3, 'jede Datei steht einzeln in der Liste', String(fotoGeprueft.zeilen));
    pruefe(fotoGeprueft.kannAusfuehren, 'nach der Vorschau lässt sich einsortieren', fotoGeprueft.fortschritt);
    await screenshot(win, '08-fotos.png');

    const fotoFertig = await imFenster(aufgabeLaufen('fotos', 'ausfuehren'));
    pruefe(/Fertig/.test(fotoFertig.fortschritt), 'das Einsortieren meldet sich fertig', fotoFertig.fortschritt);
    pruefe(
      fs.existsSync(path.join(fotoZiel, '2024', '202407', '20240712', '20240712_140000.jpg')),
      'das Foto liegt im Datumsbaum JJJJ/JJJJMM/JJJJMMDD',
    );
    pruefe(
      fs.existsSync(path.join(fotoZiel, '2024', '202407', '20240712', '20240712_150000.jpg')),
      'auch die Datei aus dem Unterordner ist einsortiert',
    );
    pruefe(
      fs.existsSync(path.join(fotoZiel, '2025', '202512', '20251224', '20251224_180000.mp4')),
      'Videos landen im selben Baum',
    );
    pruefe(!fs.existsSync(path.join(chaos, '20240712_140000.jpg')), 'die Quelldatei wurde verschoben, nicht kopiert');
    pruefe(fs.existsSync(path.join(fotoZiel, '_Sortier-Protokolle')), 'das Einsortieren schreibt ein Protokoll');

    console.log('\n· Abbrechen');
    const abbruchKnoepfe = await imFenster(
      "[...document.querySelectorAll('.aufgabe .abbrechen')].length",
    );
    pruefe(abbruchKnoepfe === 4, 'jede Aufgabe hat einen Abbrechen-Knopf', String(abbruchKnoepfe));
    const abbruchVersteckt = await imFenster(
      "[...document.querySelectorAll('.aufgabe .abbrechen')].every((k) => k.hidden)",
    );
    pruefe(abbruchVersteckt, 'er taucht erst auf, wenn wirklich etwas läuft');

    console.log('\n· Kameras und Metadaten');
    await geheZu('kameras');
    const kameraStand = await imFenster(`(async () => {
      const setzen = (id, wert) => {
        const el = document.getElementById(id);
        el.value = wert;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      setzen('metaUrheber', 'Lars Zumpe');
      setzen('metaStichworte', 'Sola 2026, Teens');
      const gps = document.getElementById('metaGps');
      gps.checked = true;
      gps.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 700));
      const frisch = await lz.einstellungenLesen();
      return { metadaten: frisch.metadaten, leerText: document.getElementById('kameraListe').textContent };
    })()`);
    pruefe(kameraStand.metadaten.urheber === 'Lars Zumpe', 'der Urheber wird gemerkt', kameraStand.metadaten.urheber);
    pruefe(kameraStand.metadaten.gpsEntfernen === true, 'das GPS-Häkchen wird gemerkt');
    pruefe(
      /Noch keine Kamera gesehen/.test(kameraStand.leerText),
      'ohne gesehene Kamera steht dort, was zu tun ist',
      kameraStand.leerText.slice(0, 60),
    );
    await screenshot(win, '11-kameras.png');

    console.log('\n· Doppelte Dateien');
    // Endgültig löschen statt in den Papierkorb: Der Arbeitsordner liegt unter
    // /tmp, und `gio` lehnt den Papierkorb auf solchen Einhängepunkten ab
    // („Trashing on system internal mounts is not supported"). Geprüft werden
    // soll hier die Aufräumlogik, nicht der Papierkorb des Laufwerks.
    await imFenster(`(async () => {
      const box = document.getElementById('optPapierkorb');
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 500));
    })()`);
    const doppelt = path.join(arbeitsordner, 'doppelt');
    fs.mkdirSync(path.join(doppelt, 'unten'), { recursive: true });
    fs.writeFileSync(path.join(doppelt, 'brief.txt'), 'derselbe Inhalt');
    fs.writeFileSync(path.join(doppelt, 'unten', 'brief_kopie.txt'), 'derselbe Inhalt');
    fs.writeFileSync(path.join(doppelt, 'anders.txt'), 'etwas anderes');

    await geheZu('duplikate');
    await imFenster(`document.querySelector('#ansicht-duplikate input[data-rolle="quelle"]').value = ${JSON.stringify(doppelt)}`);
    const dupGeprueft = await imFenster(aufgabeLaufen('duplikate', 'pruefen'));
    pruefe(dupGeprueft.zeilen === 1, 'genau ein Doppelgänger wird gefunden', String(dupGeprueft.zeilen));
    await imFenster(aufgabeLaufen('duplikate', 'ausfuehren'));
    const uebrig = [
      fs.existsSync(path.join(doppelt, 'brief.txt')),
      fs.existsSync(path.join(doppelt, 'unten', 'brief_kopie.txt')),
    ];
    pruefe(uebrig[0] && !uebrig[1], 'die kürzer benannte Fassung bleibt erhalten', uebrig.join('/'));
    pruefe(fs.existsSync(path.join(doppelt, 'anders.txt')), 'eine inhaltlich andere Datei bleibt unberührt');

    console.log('\n· Aufräumen');
    const muell = path.join(arbeitsordner, 'muell');
    fs.mkdirSync(muell, { recursive: true });
    fs.writeFileSync(path.join(muell, 'folder.jpg'), 'cover');
    fs.writeFileSync(path.join(muell, 'com.hersteller.app.png'), 'icon');
    fs.writeFileSync(path.join(muell, 'leer.txt'), '');
    fs.writeFileSync(path.join(muell, 'urlaub.jpg'), 'ein echtes Foto, das bleiben muss');

    await geheZu('aufraeumen');
    await imFenster(`document.querySelector('#ansicht-aufraeumen input[data-rolle="quelle"]').value = ${JSON.stringify(muell)}`);
    const muellGeprueft = await imFenster(aufgabeLaufen('aufraeumen', 'pruefen'));
    pruefe(muellGeprueft.zeilen === 3, 'Cover, Icon und leere Datei werden erkannt', String(muellGeprueft.zeilen));
    await screenshot(win, '09-aufraeumen.png');
    await imFenster(aufgabeLaufen('aufraeumen', 'ausfuehren'));
    pruefe(fs.existsSync(path.join(muell, 'urlaub.jpg')), 'das echte Foto bleibt liegen');
    pruefe(!fs.existsSync(path.join(muell, 'folder.jpg')), 'das Album-Cover ist weg');


    // ---------------------------------------------------------------------
    console.log('\n· Sichern auf zwei Ziele (Hintergrundauftrag)');
    const karte = path.join(arbeitsordner, 'drehtag-karte');
    fs.mkdirSync(path.join(karte, 'DCIM'), { recursive: true });
    for (let i = 0; i < 5; i += 1) {
      fs.writeFileSync(path.join(karte, 'DCIM', `20261022_1200${String(i).padStart(2, '0')}.jpg`), `Aufnahme ${i}`);
    }
    // Eine Begleitdatei, wie Kameras sie neben die Clips legen: Sie wird nicht
    // kopiert und muss deshalb genannt werden.
    fs.mkdirSync(path.join(karte, 'PRIVATE'));
    fs.writeFileSync(path.join(karte, 'PRIVATE', 'MEDIAPRO.XML'), '<medien/>');
    const arbeitsLaufwerk = path.join(arbeitsordner, 'T7-Shield');
    const archivLaufwerk = path.join(arbeitsordner, 'Archiv');
    const abgezogen = path.join(arbeitsordner, 'nicht-angeschlossen');
    fs.mkdirSync(arbeitsLaufwerk, { recursive: true });
    fs.mkdirSync(archivLaufwerk, { recursive: true });

    console.log('\n· Updates');
    await geheZu('hilfe');
    const updateBis = (stand) => imFenster(`(async () => {
      for (let i = 0; i < 100 && (await lz.updateStand()).stand !== ${JSON.stringify(stand)}; i += 1) await new Promise((r) => setTimeout(r, 50));
      return {
        stand: (await lz.updateStand()).stand,
        satz: document.getElementById('updateSatz').textContent,
        info: document.getElementById('updateInfo').textContent,
        knoepfe: [...document.querySelectorAll('#update button')].filter((b) => !b.hidden).map((b) => b.textContent),
      };
    })()`);
    const updateVorher = await updateBis('offen');
    pruefe(updateVorher.stand === 'offen', 'ohne Zutun wird nicht gesucht (aus dem Quelltext gestartet)', updateVorher.stand);
    await imFenster("document.getElementById('btnUpdateSuchen').click()");
    const gefunden = await updateBis('verfuegbar');
    pruefe(/99\.0\.0 ist verfügbar/.test(gefunden.satz), 'die Suche findet die neue Version', gefunden.satz);
    pruefe(/22\.12\.2026.*stabil.*arm64\.dmg/.test(gefunden.info), 'Datum, Kanal und Paket stehen vor dem Laden da', gefunden.info);
    pruefe(!fs.existsSync(path.join(process.env.LZ_USER_DATA, 'downloads')), 'bis hierher ist nichts geladen');
    await screenshot(win, '17-update.png', '#update');
    await imFenster("document.getElementById('btnUpdateLaden').click()");
    const geladen = await updateBis('bereit');
    pruefe(/geladen und geprüft/.test(geladen.satz), 'nach Zustimmung wird geladen und geprüft', geladen.satz);
    pruefe(uebergeben.length === 0 && beendet === 0, 'und noch nichts installiert');

    await geheZu('ziele');
    const zieleStand = await imFenster(`(async () => {
      await lz.zielHinzufuegen({ pfad: ${JSON.stringify(arbeitsLaufwerk)}, name: 'T7 Shield', rolle: 'arbeit' });
      await lz.zielHinzufuegen({ pfad: ${JSON.stringify(archivLaufwerk)}, name: 'Archiv', rolle: 'archiv' });
      await lz.zielHinzufuegen({ pfad: ${JSON.stringify(abgezogen)}, name: 'Bandarchiv', rolle: 'archiv' });
      await ladeZiele();
      await new Promise((r) => setTimeout(r, 200));
      return {
        zeilen: document.querySelectorAll('#zieleListe .zielkarte').length,
        hinweis: document.getElementById('zieleHinweis').textContent,
        rollen: [...document.querySelectorAll('#zieleListe select')].map((s) => s.value),
        bereit: zustand.ziele.filter((z) => z.angeschlossen).length,
      };
    })()`);
    pruefe(zieleStand.zeilen === 3, 'alle drei Ziele stehen in der Liste', String(zieleStand.zeilen));
    pruefe(zieleStand.rollen.join(', ') === 'arbeit, archiv, archiv', 'die Rollen stehen am Ziel', zieleStand.rollen.join(', '));
    pruefe(zieleStand.bereit === 2, 'ein nicht angeschlossenes Ziel wird als solches erkannt', String(zieleStand.bereit));
    pruefe(/2 Ziele bereit/.test(zieleStand.hinweis), 'der Hinweis nennt die einsatzbereiten Ziele', zieleStand.hinweis);
    await screenshot(win, '12-ziele.png');

    // Das Fenster, das beim Einstecken aufgeht — hier von Hand geöffnet.
    await imFenster(`lz.karteOeffnen(${JSON.stringify(karte)})`);
    await warten(1500);
    const karteWin = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('karte.html'));
    pruefe(Boolean(karteWin), 'das Kartenfenster öffnet sich als eigenes Fenster');

    if (karteWin) {
      karteWin.webContents.on('console-message', (e) => {
        if (e.level === 'error' || e.level === 3) {
          console.error(`  FEHL Kartenfenster-Fehler: ${e.message}`);
          fehler.push('Kartenfenster-Fehler');
        }
      });
      const imKarte = (js) => karteWin.webContents.executeJavaScript(js, true);
      // Auf die erste Prüfung warten, die beim Öffnen von allein läuft.
      for (let i = 0; i < 40; i += 1) {
        const fertig = await imKarte("!document.getElementById('btnSichern').disabled");
        if (fertig) break;
        await warten(250);
      }
      const vorher = await imKarte(`({
        satz: document.getElementById('satz').textContent,
        ziele: [...document.querySelectorAll('#zielliste .zielzeile')].map((li) => [
          li.querySelector('.zielzeile-name').textContent,
          li.querySelector('.zielzeile-stand').textContent,
        ].join(' — ')),
        knopf: document.getElementById('btnSichern').textContent,
        ausgelassen: document.getElementById('auslassungen').textContent,
        zielHinweis: document.getElementById('zielHinweis').textContent,
      })`);
      pruefe(/5 von 5/.test(vorher.satz), 'das Kartenfenster zählt, was noch fehlt', vorher.satz);
      pruefe(/nicht formatieren/i.test(vorher.satz), 'und sagt ausdrücklich: nicht formatieren', vorher.satz);
      pruefe(/nicht kopiert.*MEDIAPRO\.XML/.test(vorher.ausgelassen), 'die Begleitdatei steht als nicht mitgesichert da', vorher.ausgelassen);
      // Im Durchlauf liegen beide Ziele im selben Arbeitsordner.
      pruefe(/auf demselben Datenträger/.test(vorher.zielHinweis), 'zwei Ordner auf einer Platte gelten nicht als zwei Kopien', vorher.zielHinweis);
      pruefe(/2 Ziele/.test(vorher.knopf), 'der Knopf nennt die Zahl der Ziele', vorher.knopf);
      pruefe(
        vorher.ziele.some((z) => /Bandarchiv .*nicht angeschlossen/.test(z)),
        'das fehlende Ziel steht als nicht angeschlossen da',
        vorher.ziele.join(' | '),
      );
      await screenshot(karteWin, '13-karte-gesteckt.png');

      await imKarte("document.getElementById('btnSichern').click()");
      const waehrend = await imFenster('lz.updateInstallieren()');
      pruefe(waehrend.ok === false && beendet === 0, 'während einer Sicherung wird nicht für ein Update beendet', waehrend.text);
      // Der Auftrag läuft im Hauptprozess weiter — das Fenster darf dabei zugehen.
      await warten(600);
      const zu = !BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('karte.html'));
      pruefe(zu, 'nach dem Start schließt das Kartenfenster und der Auftrag läuft weiter');
    }

    const auftrag = await imFenster(`(async () => {
      for (let i = 0; i < 120; i += 1) {
        const stand = await lz.auftraegeStand();
        const a = stand.alle[0];
        if (a && (a.status === 'fertig' || a.status === 'fehler' || a.status === 'abgebrochen')) return a;
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    })()`);
    pruefe(Boolean(auftrag), 'der Hintergrundauftrag kommt zum Ende');
    if (auftrag) {
      pruefe(auftrag.status === 'fertig', 'er meldet sich fertig', `${auftrag.status} — ${auftrag.fehlerText || ''}`);
      pruefe(auftrag.alleGeprueft === true, 'geplante Medien auf den Auftragszielen geprüft', auftrag.satz);
      pruefe(/Nicht angeschlossen: Bandarchiv.*Keine vollständige Kartenprüfung.*Original behalten/.test(auftrag.satz), 'der Satz nennt das fehlende Ziel und beschränkt die Aussage auf den Medienplan', auftrag.satz);
      pruefe(auftrag.satzArt === 'warnung' && auftrag.hinweise.some((h) => /MEDIAPRO\.XML/.test(h)), 'mit Ausgelassenem bleibt der Auftrag gelb', auftrag.hinweise.join(' '));
      pruefe(
        auftrag.ziele.length === 2 && auftrag.ziele.every((z) => z.status === 'fertig' && z.geprueft === 5),
        'jedes angeschlossene Ziel ist einzeln nachgeprüft',
        auftrag.ziele.map((z) => `${z.name}:${z.status}/${z.geprueft}`).join(', '),
      );
    }
    for (const basis of [arbeitsLaufwerk, archivLaufwerk]) {
      const tagesordner = path.join(basis, '2026', '202610', '20261022');
      pruefe(
        fs.existsSync(tagesordner) && fs.readdirSync(tagesordner).length === 5,
        `alle fünf Aufnahmen liegen auf ${path.basename(basis)}`,
        fs.existsSync(tagesordner) ? String(fs.readdirSync(tagesordner).length) : 'Ordner fehlt',
      );
    }
    pruefe(
      fs.readdirSync(path.join(karte, 'DCIM')).length === 5,
      'die Karte bleibt unangetastet — kopiert, nicht verschoben',
    );
    pruefe(!fs.existsSync(abgezogen), 'ein nicht angeschlossenes Ziel wird nicht angelegt');

    const nachher = await imFenster(`(async () => {
      await ladeZiele();
      await new Promise((r) => setTimeout(r, 200));
      return {
        auftraege: document.querySelectorAll('#auftragsListe .auftrag').length,
        satz: document.querySelector('#auftragsListe .satz').textContent,
      };
    })()`);
    pruefe(nachher.auftraege === 1, 'der Auftrag steht in der Liste', String(nachher.auftraege));
    pruefe(nachher.satz === auftrag?.satz, 'die Ansicht zeigt denselben begrenzten Prüfstatus', nachher.satz);
    await screenshot(win, '14-auftrag-fertig.png', '#auftragsListe');

    console.log('\n· Drehtag anlegen');
    fs.mkdirSync(path.join(archivLaufwerk, '2025', 'Müller Bau'), { recursive: true });
    await imFenster(`lz.karteOeffnen(${JSON.stringify(karte)})`);
    await warten(1500);
    const drehWin = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('karte.html'));
    pruefe(Boolean(drehWin), 'das Kartenfenster geht ein zweites Mal auf');
    if (drehWin) {
      const imDreh = (js) => drehWin.webContents.executeJavaScript(js, true);
      const ruhe = `for (let i = 0; i < 100 && (zustand.laeuft || zustand.nochmal); i += 1) await new Promise((r) => setTimeout(r, 100));`;
      const dreh = await imDreh(`(async () => {
        const setze = (id, wert) => {
          document.getElementById(id).value = wert;
          document.getElementById(id).dispatchEvent(new Event('change', { bubbles: true }));
        };
        ${ruhe}
        document.getElementById('ablageDrehtag').click();
        ${ruhe}
        const leer = { satz: document.getElementById('satz').textContent, gesperrt: document.getElementById('btnSichern').disabled };
        // Zwei Eingaben kurz nacheinander: Die zweite fällt mitten ins Lesen.
        setze('kunde', 'Mueller Bau');
        setze('drehName', 'Imagefilm');
        ${ruhe}
        const hinweis = document.getElementById('schreibweiseText').textContent;
        document.getElementById('btnSchreibweise').click();
        ${ruhe}
        return {
          leer,
          hinweis,
          datum: document.getElementById('drehDatum').value,
          herkunft: document.getElementById('datumHerkunft').textContent,
          vorschlaege: [...document.querySelectorAll('#kundenListe option')].map((o) => o.value + ' · ' + o.label),
          baum: [...document.querySelectorAll('#baum .baumzeile')].map((li) => [...li.children].map((s) => s.textContent).join(' ')),
          breit: document.documentElement.scrollWidth <= window.innerWidth + 1,
        };
      })()`);
      pruefe(dreh.leer.gesperrt && /Kunde, Name des Drehs/.test(dreh.leer.satz), 'ohne Kunde und Namen lässt sich nicht sichern', dreh.leer.satz);
      pruefe(dreh.datum === '2026-10-22' && /von der Karte/.test(dreh.herkunft), 'das Datum kommt von der Karte', `${dreh.datum} ${dreh.herkunft}`);
      pruefe(dreh.vorschlaege.join() === 'Müller Bau · 2025', 'der Kunde steht mit Jahr in der Vorschlagsliste', dreh.vorschlaege.join());
      pruefe(/„Müller Bau“/.test(dreh.hinweis), 'die zweite Schreibweise fällt auf', dreh.hinweis);
      pruefe(
        dreh.baum.join(' / ') === '2026 / Müller Bau neu / 20261022_Imagefilm neu / Foto neu 5 Dateien',
        'der Baum zeigt neue Ordner und die Dateizahl, leere Zweige fehlen',
        dreh.baum.join(' / '),
      );
      pruefe(dreh.breit, 'das Kartenfenster scrollt nicht seitlich');
      await screenshot(drehWin, '18-drehtag.png', '#ablageDatum');
      await imDreh("document.getElementById('btnSichern').click()");
      const zweiter = await imFenster(`(async () => {
        for (let i = 0; i < 120; i += 1) {
          const a = (await lz.auftraegeStand()).alle.find((x) => x.notiz === 'Müller Bau — Imagefilm');
          if (a && a.status === 'fertig') return a;
          await new Promise((r) => setTimeout(r, 250));
        }
        return null;
      })()`);
      pruefe(Boolean(zweiter), 'der Drehtag wird gesichert');
      for (const basis of [arbeitsLaufwerk, archivLaufwerk]) {
        const ordner = path.join(basis, '2026', 'Müller Bau', '20261022_Imagefilm');
        const da = fs.existsSync(ordner) ? fs.readdirSync(ordner) : [];
        pruefe(
          da.join() === 'Foto' && fs.readdirSync(path.join(ordner, 'Foto')).length === 5,
          `der Drehtag liegt auf ${path.basename(basis)}, ohne leere Ordner`,
          da.join(),
        );
      }
    }

    const schritteDanach = await imFenster(`(async () => {
      zeigeAnsicht('start');
      await new Promise((r) => setTimeout(r, 300));
      return {
        stand: document.getElementById('schritteStand').textContent,
        erledigt: document.querySelectorAll('#schritteListe li[data-erledigt]').length,
      };
    })()`);
    pruefe(
      schritteDanach.erledigt >= 3,
      'die Erste-Schritte-Liste hakt sich durch die Arbeit selbst ab',
      `${schritteDanach.stand} — ${schritteDanach.erledigt} erledigt`,
    );

    const danach = await imFenster('lz.updateInstallieren()');
    await warten(500);
    pruefe(
      danach.ok && beendet === 1 && uebergeben.length === 1 && fs.readFileSync(uebergeben[0]).equals(PAKET),
      'danach zeigt die App das geprüfte Paket und beendet sich',
      `${danach.text} ${uebergeben.join(', ')}`,
    );

    // Eine Aufnahme in Dunkel, damit beide Fassungen belegt sind.
    await imFenster(`(async () => {
      document.querySelector('.themen button[data-thema="dunkel"]').click();
      await new Promise((r) => setTimeout(r, 300));
    })()`);
    const dunkel = await imFenster("document.documentElement.dataset.theme");
    pruefe(dunkel === 'dark', 'der Schalter stellt auf Dunkel um', dunkel);
    await screenshot(win, '15-dunkel.png');
    await imFenster(`(async () => {
      document.querySelector('.themen button[data-thema="hell"]').click();
      await new Promise((r) => setTimeout(r, 250));
    })()`);

    console.log('\n· Layout');
    for (const [breite, hoehe, name] of [[1240, 920, null], [900, 900, null], [620, 900, '05-schmal.png']]) {
      win.setSize(breite, hoehe);
      await warten(500);
      const layout = await imFenster(LAYOUT_MESSEN);
      pruefe(
        layout.inhaltsbreite <= layout.breite + 1,
        `bei ${breite} px scrollt die Seite nicht seitlich`,
        `Inhalt ${layout.inhaltsbreite} px, Fenster ${layout.breite} px`,
      );
      if (breite <= 900) {
        pruefe(layout.projektSpalten === 1, `bei ${breite} px stehen die Blöcke untereinander`, `${layout.projektSpalten} Spalten`);
      }
      if (name) {
        await geheZu('struktur');
        await screenshot(win, name);
      }
    }
  } catch (err) {
    console.error('\nAbbruch:', err && err.stack ? err.stack : err);
    fehler.push(String(err));
  }

  if (BEHALTEN) {
    console.log(`\nArbeitsordner behalten: ${arbeitsordner}`);
  } else {
    fs.rmSync(arbeitsordner, { recursive: true, force: true });
  }

  console.log(fehler.length === 0 ? '\nAlle Prüfungen bestanden.' : `\n${fehler.length} Prüfung(en) fehlgeschlagen.`);
  nummernServer.close();
  updateServer.close();
  app.exit(fehler.length === 0 ? 0 : 1);
});
