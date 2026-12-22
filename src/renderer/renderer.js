'use strict';

/* global lz */

// ---------------------------------------------------------------------------
// Zustand der Oberfläche
// ---------------------------------------------------------------------------

const zustand = {
  ansicht: 'start',
  info: null,
  vorlagen: [],
  vorlage: null, // die aktive Vorlage für das Anlegen
  config: null,
  pfad: '',
  einstellungen: null,
  letzterPlan: { ordner: [], jahr: '', warnungen: [] },
  vorgaben: [],
  lrPfade: {},
  // Vorlagen-Editor: eigene Arbeitskopie, damit Verwerfen wirklich verwirft
  entwurf: null,
  gruppen: [],
  aufraeumKategorien: {},
  kameras: [],
  ziele: [],
  rollen: [],
  wache: {},
  auftraege: { aktiv: [], erledigt: [], alle: [] },
};

const $ = (id) => document.getElementById(id);
/** Heute als `yyyy-MM-dd` (Ortszeit) – Standard für das Projektdatum. */
const heuteIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const $$ = (sel, wurzel = document) => [...wurzel.querySelectorAll(sel)];

// Muss zur Prüfung in src/core/validate.js passen.
const NAME_MUSTER = /^[A-Za-zÀ-ÖØ-öø-ÿẞß]+(?:[ '.-][A-Za-zÀ-ÖØ-öø-ÿẞß]+)*$/;
const KUERZEL_MUSTER = /^(?:[A-Za-zÀ-ÖØ-öø-ÿ]{1,2}\.)+$/;
const nameOk = (wert) => NAME_MUSTER.test(String(wert).trim());

// ---------------------------------------------------------------------------
// Aufbau
// ---------------------------------------------------------------------------

async function init() {
  const info = await lz.appInfo();
  zustand.info = info;
  zustand.vorlagen = info.vorlagen;
  zustand.einstellungen = info.einstellungen;
  zustand.gruppen = info.einstellungen.gruppen;
  zustand.aufraeumKategorien = info.einstellungen.aufraeumKategorien;
  zustand.kameras = info.einstellungen.kameras;
  zustand.pfad = info.einstellungen.zielordner || '';

  $('version').textContent = `v${info.version}`;
  $('optPapierkorb').checked = info.einstellungen.inPapierkorb !== false;
  $('optUpdateSuche').checked = info.einstellungen.updateSuche !== false;
  lz.aufUpdate(zeigeUpdate);
  zeigeUpdate(await lz.updateStand());
  $('kuerzel').value = info.einstellungen.kuerzel || '';
  $('presetJahr').value = String(new Date().getFullYear()).slice(-2);

  fuelleSelect($('fotoSchema'), info.datumSchemata.map((s) => ({ value: s.key, text: `${s.label}  —  ${s.beispiel}` })));
  $('fotoSchema').value = info.einstellungen.datumSchema || info.datumSchemata[0].key;

  baueNavigation();
  baueVorlagenAuswahl();
  await waehleVorlage(info.einstellungen.vorlage, { stillSpeichern: true });
  baueKategorien();
  baueGruppenListe();
  baueKameraListe();
  verdrahteMetadaten();
  verdrahteStruktur();
  verdrahteAufgaben();
  verdrahtePresets();
  verdrahteHilfe();

  await zeigeLightroomPfad();
  zeigeVorgaben(await lz.presetsListe());
  zeigeWerkzeugStand();

  lz.aufSortierFortschritt(({ aufgabe, text }) => {
    const ziel = document.querySelector(`#ansicht-${aufgabe} .fortschritt`);
    if (ziel) {
      ziel.className = 'fortschritt';
      ziel.textContent = text;
    }
  });

  // Der Import meldet neu gesehene Kameras — dann die Liste auffrischen.
  // Im Kartenfenster benannt — sonst schriebe diese Ansicht den alten Stand zurück.
  lz.aufGeaenderteKameras((kameras) => {
    zustand.kameras = kameras;
    zustand.einstellungen = { ...zustand.einstellungen, kameras };
    baueKameraListe();
  });
  lz.aufNeueKameras((kameras) => {
    zustand.kameras = kameras;
    zustand.einstellungen = { ...zustand.einstellungen, kameras };
    baueKameraListe();
    zeigeMeldungen('kameraMeldungen', [{
      art: 'erfolg',
      text: 'Beim Vergleichen wurde eine neue Kamera gesehen. Trag unten ein, wem sie gehört.',
    }]);
  });

  // Der eigene Stand muss mitwandern: `merke` schreibt die ganzen
  // Einstellungen zurück und würde sonst die alte Wahl wiederherstellen.
  await themaStarten(info.einstellungen.thema, (wahl) => {
    zustand.einstellungen.thema = wahl;
  });
  verdrahteZiele();
  await ladeZiele();
  lz.aufAuftraege((stand) => {
    zustand.auftraege = stand;
    zeigeAuftraege();
    zeichneSchritte();
  });
  // Die Menüleiste kann direkt in eine Ansicht springen.
  lz.aufAnsicht((name) => {
    zeigeAnsicht(name);
    if (name === 'ziele') ladeZiele();
  });

  lz.onMenu('menu:save', speichernAlsDatei);
  lz.onMenu('menu:load', ladenAusDatei);
  lz.onMenu('menu:import', importFensterOeffnen);

  for (const link of $$('[data-link]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      lz.linkOeffnen(link.dataset.link);
    });
  }

  await aktualisiereStruktur();
  zeichneSchritte();
}

// ---------------------------------------------------------------------------
// Erste Schritte — leise Gamification: zeigt, was zum vollständigen Aufbau
// noch fehlt, und führt mit einem Klick dorthin. Nichts davon blockiert etwas;
// die Liste verschwindet, sobald alle vier Punkte stehen.
// ---------------------------------------------------------------------------

function schritte() {
  const config = zustand.config || {};
  const vorlage = zustand.vorlage;
  const einBlockAn = Boolean(vorlage && vorlage.projekte.some((p) => config[p.key] && config[p.key].aktiv));
  const zieleGenug = zustand.ziele.length >= 2;
  const schonGesichert = Boolean(zustand.einstellungen.schonGesichert)
    || (zustand.auftraege.alle || []).some((a) => a.alleGeprueft);

  return [
    { text: 'Vorlage wählen und einen Block anhaken', erledigt: einBlockAn, ansicht: 'struktur' },
    { text: 'Zielordner für die Struktur wählen', erledigt: Boolean(zustand.pfad), ansicht: 'struktur' },
    { text: 'Zwei Sicherungsziele einrichten', erledigt: zieleGenug, ansicht: 'ziele' },
    { text: 'Eine Karte sichern und prüfen lassen', erledigt: schonGesichert, ansicht: 'ziele' },
  ];
}

function zeichneSchritte() {
  const liste = schritte();
  const fertig = liste.filter((s) => s.erledigt).length;
  const box = $('schritte');
  // Alles erledigt: Die Liste hat ihre Arbeit getan und geht weg.
  box.hidden = fertig === liste.length;
  if (box.hidden) return;

  $('schritteStand').textContent = `${fertig} von ${liste.length}`;
  const ol = $('schritteListe');
  ol.textContent = '';
  for (const schritt of liste) {
    const li = document.createElement('li');
    if (schritt.erledigt) li.dataset.erledigt = 'ja';
    const knopf = document.createElement('button');
    knopf.type = 'button';
    const text = document.createElement('span');
    text.textContent = schritt.text;
    knopf.appendChild(text);
    knopf.addEventListener('click', () => zeigeAnsicht(schritt.ansicht));
    li.appendChild(knopf);
    ol.appendChild(li);
  }
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

function baueNavigation() {
  for (const knopf of $$('[data-ansicht]')) {
    knopf.addEventListener('click', () => zeigeAnsicht(knopf.dataset.ansicht));
  }
}

function zeigeAnsicht(name) {
  zustand.ansicht = name;
  for (const knopf of $$('.nav-knopf')) knopf.classList.toggle('aktiv', knopf.dataset.ansicht === name);
  for (const ansicht of $$('.ansicht')) ansicht.classList.toggle('aktiv', ansicht.id === `ansicht-${name}`);
  document.querySelector('main').scrollTop = 0;
  if (name === 'vorlagen') oeffneEditor();
  if (name === 'ziele') ladeZiele();
}

// ---------------------------------------------------------------------------
// Kleine Helfer
// ---------------------------------------------------------------------------

function fuelleSelect(select, eintraege, leerText) {
  const vorher = select.value;
  select.textContent = '';
  if (leerText) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = leerText;
    select.appendChild(option);
  }
  for (const eintrag of eintraege) {
    const option = document.createElement('option');
    option.value = eintrag.value;
    option.textContent = eintrag.text;
    select.appendChild(option);
  }
  if (eintraege.some((e) => e.value === vorher)) select.value = vorher;
}

function zeigeMeldungen(zielId, meldungen) {
  const ziel = typeof zielId === 'string' ? $(zielId) : zielId;
  ziel.textContent = '';
  for (const meldung of meldungen) {
    const div = document.createElement('div');
    div.className = `meldung meldung-${meldung.art}`;
    const text = document.createElement('span');
    text.textContent = meldung.text;
    div.appendChild(text);
    if (meldung.knopf) {
      const knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'knopf knopf-klein knopf-still';
      knopf.textContent = meldung.knopf.text;
      knopf.addEventListener('click', meldung.knopf.aktion);
      div.appendChild(knopf);
    }
    ziel.appendChild(div);
  }
}

/** Einstellungen merken — gesammelt, damit nicht bei jedem Tastendruck geschrieben wird. */
let merkZeit = null;
function merke(aenderungen) {
  zustand.einstellungen = { ...zustand.einstellungen, ...aenderungen };
  clearTimeout(merkZeit);
  merkZeit = setTimeout(async () => {
    zustand.einstellungen = await lz.einstellungenSchreiben(zustand.einstellungen);
  }, 400);
}

const zahl = (n) => Number(n || 0).toLocaleString('de-DE');

function kachelHtml(wert, etikett) {
  const div = document.createElement('div');
  div.className = 'zahlkachel';
  const z = document.createElement('span');
  z.className = 'zahl';
  z.textContent = wert;
  const e = document.createElement('span');
  e.className = 'etikett';
  e.textContent = etikett;
  div.append(z, e);
  return div;
}

// ---------------------------------------------------------------------------
// Ordnerstruktur: Vorlage wählen und ausfüllen
// ---------------------------------------------------------------------------

function baueVorlagenAuswahl() {
  const eintraege = zustand.vorlagen.map((v) => ({ value: v.id, text: v.eingebaut ? v.name : `${v.name} (eigene)` }));
  fuelleSelect($('vorlageWahl'), eintraege);
  fuelleSelect($('editorWahl'), eintraege);
}

/** Wechselt die aktive Vorlage und holt die zuletzt benutzte Konfiguration dazu. */
async function waehleVorlage(id, { stillSpeichern = false } = {}) {
  const vorlage = zustand.vorlagen.find((v) => v.id === id) || zustand.vorlagen[0];
  zustand.vorlage = vorlage;
  $('vorlageWahl').value = vorlage.id;
  $('vorlageBeschreibung').textContent = vorlage.beschreibung;

  // Die gemerkte Konfiguration kann älter sein als die Vorlage — etwa wenn
  // inzwischen ein Block dazugekommen ist. Deshalb erst auffüllen lassen.
  const gemerkt = (zustand.einstellungen.configs || {})[vorlage.id];
  zustand.config = gemerkt
    ? await lz.configPruefen(gemerkt, vorlage.id)
    : await lz.leereConfig(vorlage.id);
  // Eine neue Vorlage ohne Anwahl wäre leer — der erste Block wird aktiv.
  if (!vorlage.projekte.some((p) => zustand.config[p.key] && zustand.config[p.key].aktiv) && vorlage.projekte.length === 1) {
    zustand.config[vorlage.projekte[0].key].aktiv = true;
  }

  $('feldJahr').hidden = !vorlage.jahrNutzen;
  $('feldName').hidden = !vorlage.nameNutzen;
  $('feldDatum').hidden = !vorlage.datumEbenen;
  if (vorlage.datumEbenen && !zustand.config.datum) zustand.config.datum = heuteIso();
  $('datum').value = zustand.config.datum || '';
  await ladeNummernListe(vorlage);
  $('projektName').value = zustand.config.name || '';
  $('jahr').value = zustand.config.jahr || '';

  // Der Anlass der Lightroom-Vorgaben folgt den Blöcken der Vorlage.
  fuelleSelect($('presetSola'), vorlage.projekte.map((p) => ({ value: p.label, text: p.label })));

  baueProjekte();
  if (!stillSpeichern) merke({ vorlage: vorlage.id });
}

function baueProjekte() {
  const ziel = $('projekte');
  ziel.textContent = '';
  for (const projekt of zustand.vorlage.projekte) {
    ziel.appendChild(baueProjekt(projekt));
  }
  // Ein einzelner Block ohne eigenen Ordner braucht keine Überschrift mit Haken.
  ziel.classList.toggle('einzeln', zustand.vorlage.projekte.length === 1);
}

function baueProjekt(projekt) {
  const knoten = $('projektVorlage').content.cloneNode(true);
  const artikel = knoten.querySelector('.projekt');
  const key = projekt.key;
  artikel.dataset.projekt = key;
  knoten.querySelector('.projekt-titel').textContent = projekt.ordner
    ? `${projekt.titel} (${projekt.ordner})`
    : projekt.titel;

  const aktiv = knoten.querySelector('.projekt-aktiv');
  aktiv.addEventListener('change', () => {
    zustand.config[key].aktiv = aktiv.checked;
    aktualisiereStruktur();
  });

  const start = knoten.querySelector('.projekt-start');
  start.addEventListener('change', () => {
    zustand.config[key].start = start.value;
    aktualisiereStruktur();
  });

  const tage = knoten.querySelector('.projekt-tage');
  tage.min = String(zustand.info.tage.min);
  tage.max = String(zustand.info.tage.max);
  tage.addEventListener('input', () => {
    const n = Number(tage.value);
    const gueltig = Number.isFinite(n) && n >= zustand.info.tage.min && n <= zustand.info.tage.max;
    tage.classList.toggle('ungueltig', !gueltig);
    if (!gueltig) return;
    zustand.config[key].tage = n;
    aktualisiereStruktur({ ohneFelder: true });
  });
  tage.addEventListener('blur', () => {
    tage.value = String(zustand.config[key].tage);
    tage.classList.remove('ungueltig');
  });
  // Braucht kein Bereich Tagesordner, ist der Zeitraum belanglos.
  const brauchtZeitraum = zustand.vorlage.bereiche.some((b) => b.tage);
  knoten.querySelector('.projekt-zeitraum').hidden = !brauchtZeitraum;

  const bereichsListe = knoten.querySelector('.bereiche-liste');
  for (const bereich of zustand.vorlage.bereiche) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.bereich = bereich.key;
    box.addEventListener('change', () => {
      zustand.config[key].bereiche[bereich.key] = box.checked;
      aktualisiereStruktur();
    });
    label.append(box, document.createTextNode(bereich.label));
    bereichsListe.appendChild(label);
  }

  const namen = knoten.querySelector('.namen');
  for (const liste of zustand.vorlage.namenslisten) {
    const spalte = document.createElement('fieldset');
    spalte.className = 'namen-spalte';
    spalte.dataset.liste = liste.key;
    const legende = document.createElement('legend');
    legende.textContent = liste.label;
    spalte.appendChild(legende);
    const felder = document.createElement('div');
    felder.className = 'namen-liste';
    for (let i = 0; i < zustand.info.anzahlNamen; i += 1) {
      const feld = document.createElement('input');
      feld.type = 'text';
      feld.dataset.index = String(i);
      feld.placeholder = `${String(i + 1).padStart(2, '0')} · Name`;
      feld.addEventListener('input', () => {
        zustand.config[key][liste.key][i] = feld.value;
        feld.classList.toggle('ungueltig', feld.value.trim() !== '' && !nameOk(feld.value));
        aktualisiereStruktur({ ohneFelder: true });
      });
      // Beim Verlassen die Lücken schließen, damit die Nummerierung stimmt.
      feld.addEventListener('blur', () => {
        rueckeNamenAuf(key, liste.key);
        aktualisiereStruktur();
      });
      felder.appendChild(feld);
    }
    spalte.appendChild(felder);
    namen.appendChild(spalte);
  }
  namen.hidden = zustand.vorlage.namenslisten.length === 0;

  return knoten;
}

/** Leere Einträge zwischen Namen entfernen, damit die Nummerierung lückenlos bleibt. */
function rueckeNamenAuf(projektKey, listenKey) {
  const gefuellt = zustand.config[projektKey][listenKey].map((n) => String(n || '').trim()).filter(Boolean);
  while (gefuellt.length < zustand.info.anzahlNamen) gefuellt.push('');
  zustand.config[projektKey][listenKey] = gefuellt;
}

function verdrahteStruktur() {
  $('vorlageWahl').addEventListener('change', async () => {
    await waehleVorlage($('vorlageWahl').value);
    await aktualisiereStruktur();
  });
  $('btnVorlageBearbeiten').addEventListener('click', () => {
    $('editorWahl').value = zustand.vorlage.id;
    zeigeAnsicht('vorlagen');
  });

  $('btnPfad').addEventListener('click', async () => {
    const pfad = await lz.ordnerWaehlen('Zielordner für die Ordnerstruktur wählen');
    if (!pfad) return;
    zustand.pfad = pfad;
    merke({ zielordner: pfad });
    aktualisiereStruktur();
  });

  $('jahr').addEventListener('input', () => {
    zustand.config.jahr = $('jahr').value.trim();
    aktualisiereStruktur({ ohneFelder: true });
  });
  $('datum').addEventListener('input', () => {
    zustand.config.datum = $('datum').value;
    aktualisiereStruktur({ ohneFelder: true });
  });
  $('projektName').addEventListener('input', () => {
    zustand.config.name = $('projektName').value;
    aktualisiereStruktur({ ohneFelder: true });
  });

  $('btnVorschau').addEventListener('click', () => aktualisiereStruktur());
  $('btnErstellen').addEventListener('click', erstellen);
  $('btnSpeichern').addEventListener('click', speichernAlsDatei);
  $('btnNachtragen').addEventListener('click', nummerNachtragen);
  $('nummerWahl').addEventListener('change', () => aktualisiereStruktur({ ohneFelder: true }));
  $('btnLaden').addEventListener('click', ladenAusDatei);
  $('btnImportFenster').addEventListener('click', importFensterOeffnen);
}

/** @param {{ohneFelder?: boolean}} [optionen] */
async function aktualisiereStruktur(optionen = {}) {
  $('pfadAnzeige').textContent = zustand.pfad || 'Noch kein Ordner gewählt';

  for (const artikel of $$('.projekt')) {
    const key = artikel.dataset.projekt;
    const daten = zustand.config[key];
    if (!daten) continue;
    artikel.dataset.aktiv = String(daten.aktiv);
    artikel.querySelector('.projekt-aktiv').checked = daten.aktiv;

    if (!optionen.ohneFelder) {
      artikel.querySelector('.projekt-start').value = daten.start || '';
      const tageFeld = artikel.querySelector('.projekt-tage');
      if (document.activeElement !== tageFeld) tageFeld.value = String(daten.tage);
      for (const box of artikel.querySelectorAll('[data-bereich]')) {
        box.checked = Boolean(daten.bereiche[box.dataset.bereich]);
      }
      for (const spalte of artikel.querySelectorAll('.namen-spalte')) {
        for (const feld of spalte.querySelectorAll('input')) {
          const wert = daten[spalte.dataset.liste][Number(feld.dataset.index)] || '';
          if (document.activeElement !== feld) feld.value = wert;
          feld.classList.toggle('ungueltig', wert.trim() !== '' && !nameOk(wert));
        }
      }
    }

    // Namensfelder nur freigeben, wenn ein Bereich sie überhaupt benutzt.
    for (const spalte of artikel.querySelectorAll('.namen-spalte')) {
      const frei = daten.aktiv
        && zustand.vorlage.bereiche.some(
          (b) => daten.bereiche[b.key]
            && (b.personenListe === spalte.dataset.liste
              || (b.festeOrdner || []).some((f) => f.personenListe === spalte.dataset.liste)),
        );
      spalte.dataset.frei = String(frei);
      for (const feld of spalte.querySelectorAll('input')) feld.disabled = !frei;
    }
  }

  if (!optionen.ohneFelder) {
    $('jahr').value = zustand.config.jahr || '';
    $('projektName').value = zustand.config.name || '';
    $('datum').value = zustand.config.datum || '';
  }

  const plan = await lz.vorschau(zustand.config, zustand.vorlage.id, $('nummerWahl').value);
  zustand.letzterPlan = plan;

  const bereit = Boolean(zustand.pfad) && plan.ordner.length > 1;
  $('btnErstellen').disabled = !bereit;
  $('planInfo').textContent = plan.ordner.length
    ? `${zahl(plan.ordner.length)} Ordner · ${plan.wurzel}`
    : 'Noch nichts anzulegen';
  $('wurzelInfo').textContent = plan.wurzel ? `Hauptordner: ${plan.wurzel}` : '';
  $('vorschauAnzahl').textContent = plan.ordner.length ? `(${zahl(plan.ordner.length)} Ordner)` : '';
  $('vorschauBaum').textContent = baumText(plan.ordner);

  zeigeMeldungen('meldungen', plan.warnungen.map((text) => ({ art: 'warnung', text })));

  const jahr = String(plan.jahr || zustand.config.jahr || '');
  if (jahr.length === 4 && document.activeElement !== $('presetJahr')) $('presetJahr').value = jahr.slice(-2);
  pruefePresetKnopf();

  merke({ configs: { ...(zustand.einstellungen.configs || {}), [zustand.vorlage.id]: zustand.config } });
}

/** Zeichnet die flache Pfadliste als eingerückten Baum. */
function baumText(ordner) {
  if (!ordner.length) return '';
  return ordner
    .map((pfad) => {
      const teile = pfad.split('/');
      return `${'    '.repeat(teile.length - 1)}${teile.length > 1 ? '└─ ' : ''}${teile[teile.length - 1]}`;
    })
    .join('\n');
}

/** Zeigt die Nummernauswahl nur bei Vorlagen mit `{projektnummer}` und füllt sie aus der Projektliste. */
async function ladeNummernListe(vorlage) {
  const wahl = $('nummerWahl');
  const nutzt = /\{projektnummer\}/.test(vorlage.wurzel || '');
  $('feldNummer').hidden = !nutzt;
  wahl.textContent = '';
  wahl.appendChild(new Option('Neue Nummer holen', ''));
  if (!nutzt) return;
  const r = await lz.projektListe();
  for (const p of r.projekte || []) wahl.appendChild(new Option(`${p.nummer} · ${p.name}`, p.nummer));
}

/** Holt für einen Ordner ohne Nummer die zentrale Nummer und benennt ihn um. */
async function nummerNachtragen(pfad) {
  const ordner = typeof pfad === 'string' ? pfad : await lz.ordnerWaehlen('Projektordner ohne Nummer wählen');
  if (!ordner) return;
  const r = await lz.projektNachtragen(ordner);
  zeigeMeldungen('meldungen', [r.ok
    ? { art: 'erfolg', text: `Nummer ${r.nummer} eingetragen. Ordner: ${r.pfad}`, knopf: { text: 'Im Finder/Explorer zeigen', aktion: () => lz.ordnerOeffnen(r.pfad) } }
    : { art: 'warnung', text: `Nummer nicht nachgetragen: ${r.grund}` }]);
}

async function erstellen() {
  $('btnErstellen').disabled = true;
  let ergebnis;
  try {
    ergebnis = await lz.strukturErstellen(zustand.pfad, zustand.config, zustand.vorlage.id, $('nummerWahl').value);
  } catch (err) {
    await aktualisiereStruktur();
    zeigeMeldungen('meldungen', [{ art: 'fehler', text: `Anlegen fehlgeschlagen: ${err.message}` }]);
    return;
  }

  // Erst auffrischen, dann melden – sonst überschreibt die Auffrischung
  // die Erfolgsmeldung sofort wieder.
  await aktualisiereStruktur();

  const meldungen = [
    ...ergebnis.warnungen.map((text) => ({ art: 'warnung', text })),
    ...ergebnis.fehler.map((f) => ({ art: 'fehler', text: `${f.pfad}: ${f.grund}` })),
  ];
  if (ergebnis.erstellt > 0 || ergebnis.vorhanden > 0) {
    meldungen.unshift({
      art: ergebnis.fehler.length ? 'warnung' : 'erfolg',
      text:
        `${zahl(ergebnis.erstellt)} Ordner angelegt`
        + (ergebnis.vorhanden ? `, ${zahl(ergebnis.vorhanden)} waren schon vorhanden` : '')
        + `. Hauptordner: ${ergebnis.wurzel}`,
      knopf: { text: 'Im Finder/Explorer zeigen', aktion: () => lz.ordnerOeffnen(ergebnis.wurzel) },
    });
  }
  const pn = ergebnis.projektnummer || {};
  if (pn.status === 'neu' || pn.status === 'uebernommen' || pn.status === 'vorhanden') {
    meldungen.push({ art: 'erfolg', text: `Projektnummer ${pn.nummer}` });
  } else if (pn.status === 'offline') {
    meldungen.push({
      art: 'warnung',
      text: `Ohne Projektnummer angelegt (${pn.grund}). Der Ordner ist markiert und lässt sich später nummerieren.`,
      knopf: { text: 'Nummer nachtragen', aktion: () => nummerNachtragen(ergebnis.wurzel) },
    });
  }
  zeigeMeldungen('meldungen', meldungen);
}

async function speichernAlsDatei() {
  const ergebnis = await lz.configSpeichern(zustand.config, zustand.vorlage.id);
  if (ergebnis.gespeichert) {
    zeigeMeldungen('meldungen', [{ art: 'erfolg', text: `Gespeichert: ${ergebnis.pfad}` }]);
  } else if (ergebnis.fehler) {
    zeigeMeldungen('meldungen', [{ art: 'fehler', text: `Speichern fehlgeschlagen: ${ergebnis.fehler}` }]);
  }
}

async function ladenAusDatei() {
  const ergebnis = await lz.configLaden();
  if (ergebnis.geladen) {
    if (ergebnis.vorlageId !== zustand.vorlage.id) await waehleVorlage(ergebnis.vorlageId);
    zustand.config = ergebnis.config;
    baueProjekte();
    await aktualisiereStruktur();
    const meldungen = [{ art: 'erfolg', text: `Geladen: ${ergebnis.pfad}` }];
    if (ergebnis.format === 'csv') {
      // CSV lässt sich nur noch lesen — darauf hinweisen, solange der Stand
      // noch nicht als JSON gesichert ist.
      meldungen.push({
        art: 'warnung',
        text: 'Das ist eine CSV des Windows-Originals. Sie lässt sich öffnen, aber nicht mehr '
          + 'schreiben — bitte einmal als JSON speichern, dann bleibt alles erhalten.',
        knopf: { text: 'Jetzt als JSON speichern …', aktion: speichernAlsDatei },
      });
    }
    zeigeMeldungen('meldungen', meldungen);
  } else if (ergebnis.fehler) {
    zeigeMeldungen('meldungen', [{ art: 'fehler', text: `Laden fehlgeschlagen: ${ergebnis.fehler}` }]);
  }
}

/** Öffnet das eigene Importfenster und gibt ihm den aktuellen Stand mit. */
function importFensterOeffnen() {
  lz.importFensterOeffnen({ config: zustand.config, zielordner: zustand.pfad, vorlageId: zustand.vorlage.id });
}

// ---------------------------------------------------------------------------
// Vorlagen-Editor
// ---------------------------------------------------------------------------

function oeffneEditor(id) {
  const wahl = id || $('editorWahl').value || zustand.vorlage.id;
  $('editorWahl').value = wahl;
  const vorlage = zustand.vorlagen.find((v) => v.id === wahl) || zustand.vorlage;
  zustand.entwurf = JSON.parse(JSON.stringify(vorlage));
  zeichneEditor();
}

/** Zeigt im Editor den Baum, den der Entwurf ergäbe. */
async function zeichneProbe() {
  const plan = await lz.vorlageProbe(zustand.entwurf);
  $('editorProbe').textContent = plan.ordner.length
    ? baumText(plan.ordner)
    : plan.warnungen.join('\n') || 'Noch nichts anzulegen.';
}

function zeichneEditor() {
  const e = zustand.entwurf;
  $('editorName').value = e.name;
  $('editorBeschreibung').value = e.beschreibung;
  $('editorWurzel').value = e.wurzel;
  $('editorTage').value = String(e.standardTage);
  $('editorJahr').checked = e.jahrNutzen;
  $('editorNameNutzen').checked = e.nameNutzen;
  $('editorNummern').checked = e.nummeriereBereiche;
  $('btnVorlageLoeschen').disabled = e.eingebaut;

  zeichneProjektZeilen();
  zeichneListenZeilen();
  zeichneBereichZeilen();
  zeichneProbe();
}

/** Eine beschriftete Eingabezeile im Editor. */
function editorFeld(beschriftung, wert, beiAenderung, { breit = false, platzhalter = '' } = {}) {
  const label = document.createElement('label');
  label.className = `feld ${breit ? 'feld-breit' : ''}`;
  const span = document.createElement('span');
  span.textContent = beschriftung;
  const input = document.createElement('input');
  input.type = 'text';
  input.value = wert || '';
  input.placeholder = platzhalter;
  input.addEventListener('input', () => beiAenderung(input.value));
  label.append(span, input);
  return label;
}

function editorZeile(inhalt, entfernen) {
  const zeile = document.createElement('div');
  zeile.className = 'editorzeile';
  for (const teil of inhalt) zeile.appendChild(teil);
  if (entfernen) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'knopf knopf-klein knopf-still';
    knopf.textContent = 'Entfernen';
    knopf.addEventListener('click', entfernen);
    zeile.appendChild(knopf);
  }
  return zeile;
}

function zeichneProjektZeilen() {
  const ziel = $('editorProjekte');
  ziel.textContent = '';
  zeichneProbe();
  zustand.entwurf.projekte.forEach((projekt, i) => {
    ziel.appendChild(
      editorZeile(
        [
          editorFeld('Bezeichnung', projekt.titel, (v) => {
            projekt.titel = v;
            projekt.label = v;
            zeichneProbe();
          }, { breit: true }),
          editorFeld('Ordnername', projekt.ordner, (v) => {
            projekt.ordner = v;
            zeichneProbe();
          }, { breit: true, platzhalter: 'leer = direkt im Hauptordner' }),
        ],
        zustand.entwurf.projekte.length > 1
          ? () => {
              zustand.entwurf.projekte.splice(i, 1);
              zeichneProjektZeilen();
            }
          : null,
      ),
    );
  });
}

function zeichneListenZeilen() {
  const ziel = $('editorListen');
  ziel.textContent = '';
  zeichneProbe();
  zustand.entwurf.namenslisten.forEach((liste, i) => {
    ziel.appendChild(
      editorZeile(
        [
          editorFeld('Bezeichnung', liste.label, (v) => {
            liste.label = v;
          }, { breit: true }),
        ],
        () => {
          const entfernt = zustand.entwurf.namenslisten.splice(i, 1)[0];
          // Bereiche, die auf die Liste zeigten, verlieren ihre Personenordner.
          for (const b of zustand.entwurf.bereiche) {
            if (b.personenListe === entfernt.key) b.personenListe = '';
            for (const f of b.festeOrdner || []) if (f.personenListe === entfernt.key) f.personenListe = '';
          }
          zeichneListenZeilen();
          zeichneBereichZeilen();
        },
      ),
    );
  });
}

function zeichneBereichZeilen() {
  const ziel = $('editorBereiche');
  ziel.textContent = '';
  zeichneProbe();
  zustand.entwurf.bereiche.forEach((bereich, i) => {
    const block = document.createElement('div');
    block.className = 'editorblock';

    const kopf = document.createElement('div');
    kopf.className = 'editorzeile';
    kopf.appendChild(
      editorFeld('Name des Bereichs', bereich.label, (v) => {
        bereich.label = v;
        zeichneProbe();
      }, { breit: true }),
    );

    const art = document.createElement('label');
    art.className = 'feld feld-breit';
    const artText = document.createElement('span');
    artText.textContent = 'Aufbau';
    const artWahl = document.createElement('select');
    fuelleSelect(artWahl, [
      { value: 'einfach', text: 'Ein Ordner mit festen Unterordnern' },
      { value: 'tage', text: 'Je Tag ein Ordner' },
    ]);
    artWahl.value = bereich.tage ? 'tage' : 'einfach';
    artWahl.addEventListener('change', () => {
      bereich.tage = artWahl.value === 'tage';
      zeichneBereichZeilen();
    });
    art.append(artText, artWahl);
    kopf.appendChild(art);

    const weg = document.createElement('button');
    weg.type = 'button';
    weg.className = 'knopf knopf-klein knopf-still';
    weg.textContent = 'Entfernen';
    weg.addEventListener('click', () => {
      zustand.entwurf.bereiche.splice(i, 1);
      zeichneBereichZeilen();
    });
    kopf.appendChild(weg);
    block.appendChild(kopf);

    if (bereich.tage) {
      block.appendChild(
        editorFeld('Name der Tagesordner', bereich.tagMuster, (v) => {
          bereich.tagMuster = v;
          zeichneProbe();
        }, { breit: true, platzhalter: '{nr}_Tag_{datum}' }),
      );
    }

    const unterSchluessel = bereich.tage ? 'tagUnterordner' : 'unterordner';
    block.appendChild(
      mehrzeilig(
        bereich.tage ? 'Feste Ordner in jedem Tagesordner' : 'Feste Unterordner',
        bereich[unterSchluessel],
        (liste) => {
          bereich[unterSchluessel] = liste;
          fuellePersonenIn();
        },
      ),
    );

    // Personenordner
    const personen = document.createElement('div');
    personen.className = 'editorzeile';
    const listenWahl = document.createElement('label');
    listenWahl.className = 'feld feld-breit';
    const lText = document.createElement('span');
    lText.textContent = 'Eigener Ordner je Person aus';
    const lSel = document.createElement('select');
    fuelleSelect(lSel, zustand.entwurf.namenslisten.map((l) => ({ value: l.key, text: l.label })), 'keine Personenordner');
    lSel.value = bereich.personenListe || '';
    lSel.addEventListener('change', () => {
      bereich.personenListe = lSel.value;
      zeichneBereichZeilen();
    });
    listenWahl.append(lText, lSel);
    personen.appendChild(listenWahl);

    const inWahl = document.createElement('label');
    inWahl.className = 'feld feld-breit';
    const iText = document.createElement('span');
    iText.textContent = 'Die Personenordner liegen in';
    const iSel = document.createElement('select');
    const fuellePersonenIn = () => {
      fuelleSelect(
        iSel,
        (bereich.tage ? bereich.tagUnterordner : bereich.unterordner).map((u) => ({ value: u, text: u })),
        bereich.tage ? 'direkt im Tagesordner' : 'direkt im Bereich',
      );
      iSel.value = bereich.personenIn || '';
    };
    fuellePersonenIn();
    iSel.addEventListener('change', () => {
      bereich.personenIn = iSel.value;
      zeichneProbe();
    });
    inWahl.append(iText, iSel);
    personen.appendChild(inWahl);
    personen.hidden = !bereich.personenListe;
    block.appendChild(personen);

    if (bereich.personenListe) {
      block.appendChild(
        mehrzeilig('Unterordner je Person', bereich.personenUnterordner, (liste) => {
          bereich.personenUnterordner = liste;
        }),
      );
    }

    ziel.appendChild(block);
  });
}

/** Mehrzeiliges Feld: eine Zeile je Ordnername. */
function mehrzeilig(beschriftung, liste, beiAenderung) {
  const label = document.createElement('label');
  label.className = 'feld feld-breit';
  const span = document.createElement('span');
  span.textContent = beschriftung;
  const feld = document.createElement('textarea');
  feld.rows = Math.max(2, (liste || []).length + 1);
  feld.value = (liste || []).join('\n');
  feld.placeholder = 'einen Ordnernamen je Zeile';
  feld.addEventListener('change', () => {
    beiAenderung(feld.value.split('\n').map((z) => z.trim()).filter(Boolean));
    zeichneProbe();
  });
  label.append(span, feld);
  return label;
}

function verdrahteEditor() {
  $('editorWahl').addEventListener('change', () => oeffneEditor($('editorWahl').value));

  const binde = (id, schluessel, alsZahl = false) => {
    $(id).addEventListener('input', () => {
      const feld = $(id);
      zustand.entwurf[schluessel] = feld.type === 'checkbox' ? feld.checked : alsZahl ? Number(feld.value) : feld.value;
      zeichneProbe();
    });
  };
  binde('editorName', 'name');
  binde('editorBeschreibung', 'beschreibung');
  binde('editorWurzel', 'wurzel');
  binde('editorTage', 'standardTage', true);
  $('editorJahr').addEventListener('change', () => {
    zustand.entwurf.jahrNutzen = $('editorJahr').checked;
    zeichneProbe();
  });
  $('editorNameNutzen').addEventListener('change', () => {
    zustand.entwurf.nameNutzen = $('editorNameNutzen').checked;
    zeichneProbe();
  });
  $('editorNummern').addEventListener('change', () => {
    zustand.entwurf.nummeriereBereiche = $('editorNummern').checked;
    zeichneProbe();
  });

  $('btnProjektNeu').addEventListener('click', () => {
    const n = zustand.entwurf.projekte.length + 1;
    zustand.entwurf.projekte.push({ key: `block${n}`, label: `Block ${n}`, titel: `Block ${n}`, ordner: `0${n}_Block` });
    zeichneProjektZeilen();
  });
  $('btnListeNeu').addEventListener('click', () => {
    const n = zustand.entwurf.namenslisten.length + 1;
    zustand.entwurf.namenslisten.push({ key: `liste${n}`, label: `Namensliste ${n}` });
    zeichneListenZeilen();
    zeichneBereichZeilen();
  });
  $('btnBereichNeu').addEventListener('click', () => {
    const n = zustand.entwurf.bereiche.length + 1;
    zustand.entwurf.bereiche.push({
      key: `bereich${n}`,
      label: `Neuer Bereich ${n}`,
      tage: false,
      tagMuster: '{nr}_Tag_{datum}',
      tagUnterordner: [],
      unterordner: [],
      personenListe: '',
      personenIn: '',
      personenUnterordner: [],
      festeOrdner: [],
    });
    zeichneBereichZeilen();
  });

  $('btnVorlageNeu').addEventListener('click', async () => {
    zustand.entwurf = {
      id: 'eigen',
      name: 'Meine Vorlage',
      beschreibung: '',
      wurzel: '{name}',
      jahrNutzen: false,
      nameNutzen: true,
      nummeriereBereiche: false,
      standardTage: 1,
      eingebaut: false,
      namenslisten: [],
      projekte: [{ key: 'projekt', label: 'Projekt', titel: 'Projekt', ordner: '' }],
      bereiche: [{ key: 'ordner1', label: 'Neuer Ordner', tage: false, tagUnterordner: [], unterordner: [], personenListe: '', personenIn: '', personenUnterordner: [], festeOrdner: [] }],
    };
    zeichneEditor();
    await speichereVorlage(true);
  });

  $('btnVorlageSpeichern').addEventListener('click', () => speichereVorlage(zustand.entwurf.eingebaut));
  $('btnVorlageKopie').addEventListener('click', () => speichereVorlage(true));
  $('btnVorlageVerwerfen').addEventListener('click', () => {
    oeffneEditor($('editorWahl').value);
    zeigeMeldungen('vorlagenMeldungen', [{ art: 'erfolg', text: 'Änderungen verworfen.' }]);
  });

  $('btnVorlageLoeschen').addEventListener('click', async () => {
    const ergebnis = await lz.vorlageLoeschen(zustand.entwurf.id);
    if (!ergebnis.ok) {
      zeigeMeldungen('vorlagenMeldungen', [{ art: 'fehler', text: ergebnis.grund }]);
      return;
    }
    zustand.vorlagen = ergebnis.vorlagen;
    baueVorlagenAuswahl();
    await waehleVorlage(zustand.vorlagen[0].id);
    await aktualisiereStruktur();
    oeffneEditor(zustand.vorlagen[0].id);
    zeigeMeldungen('vorlagenMeldungen', [{ art: 'erfolg', text: 'Vorlage gelöscht.' }]);
  });
}

/**
 * Sichert den Entwurf. `alsKopie` legt eine neue Vorlage an — das passiert
 * automatisch, sobald eine mitgelieferte Vorlage geändert wurde.
 */
async function speichereVorlage(alsKopie) {
  const ergebnis = await lz.vorlageSpeichern(zustand.entwurf, alsKopie);
  if (!ergebnis.ok) {
    zeigeMeldungen('vorlagenMeldungen', [{ art: 'fehler', text: `Speichern fehlgeschlagen: ${ergebnis.grund}` }]);
    return;
  }
  zustand.vorlagen = ergebnis.vorlagen;
  baueVorlagenAuswahl();
  $('editorWahl').value = ergebnis.id;
  oeffneEditor(ergebnis.id);
  await waehleVorlage(ergebnis.id);
  await aktualisiereStruktur();
  zeigeMeldungen('vorlagenMeldungen', [
    {
      art: 'erfolg',
      text: alsKopie
        ? 'Als eigene Vorlage gespeichert — die mitgelieferte bleibt unverändert.'
        : 'Vorlage gespeichert.',
      knopf: { text: 'Jetzt anwenden', aktion: () => zeigeAnsicht('struktur') },
    },
  ]);
}

// ---------------------------------------------------------------------------
// Die vier Aufgaben: Fotos, Dokumente, Duplikate, Aufräumen
// ---------------------------------------------------------------------------

const AUFGABEN_TEXTE = {
  fotos: { pruefen: 'Vorschau erstellen', ausfuehren: 'Einsortieren' },
  dokumente: { pruefen: 'Vorschau erstellen', ausfuehren: 'Einsortieren' },
  duplikate: { pruefen: 'Doppelte suchen', ausfuehren: 'Kopien entfernen' },
  aufraeumen: { pruefen: 'Suchen', ausfuehren: 'Entfernen' },
};

function verdrahteAufgaben() {
  verdrahteEditor();

  for (const abschnitt of $$('.aufgabe')) {
    const aufgabe = abschnitt.dataset.aufgabe;
    const pfade = (zustand.einstellungen.sortierPfade || {})[aufgabe] || {};

    for (const feld of $$('[data-rolle]', abschnitt)) {
      if (feld.tagName === 'INPUT') feld.value = pfade[feld.dataset.rolle] || '';
    }

    for (const knopf of $$('.waehlen', abschnitt)) {
      knopf.addEventListener('click', async () => {
        const rolle = knopf.dataset.rolle;
        const pfad = await lz.ordnerWaehlen(rolle === 'quelle' ? 'Ordner mit den Dateien wählen' : 'Zielordner wählen');
        if (!pfad) return;
        abschnitt.querySelector(`input[data-rolle="${rolle}"]`).value = pfad;
        const alle = { ...(zustand.einstellungen.sortierPfade || {}) };
        alle[aufgabe] = { ...(alle[aufgabe] || {}), [rolle]: pfad };
        merke({ sortierPfade: alle });
        setzeBereit(abschnitt, false);
      });
    }

    // Jede Änderung an den Optionen macht die alte Vorschau ungültig.
    for (const feld of $$('[data-opt]', abschnitt)) {
      feld.addEventListener('change', () => {
        setzeBereit(abschnitt, false);
        if (feld.dataset.opt === 'schema') merke({ datumSchema: feld.value });
      });
    }

    abschnitt.querySelector('.pruefen').addEventListener('click', () => pruefe(abschnitt, aufgabe));
    abschnitt.querySelector('.ausfuehren').addEventListener('click', () => fuehreAus(abschnitt, aufgabe));
    abschnitt.querySelector('.abbrechen').addEventListener('click', (e) => {
      e.currentTarget.disabled = true;
      e.currentTarget.textContent = 'Halte an …';
      lz.abbrechen(aufgabe);
    });
  }

  $('btnGruppeNeu').addEventListener('click', () => {
    zustand.gruppen = [...zustand.gruppen, { name: 'Neue Gruppe', worte: [] }];
    merke({ gruppen: zustand.gruppen });
    baueGruppenListe();
  });
  $('btnGruppenZurueck').addEventListener('click', () => {
    zustand.gruppen = zustand.info.standardGruppen.map((g) => ({ name: g.name, worte: [...g.worte] }));
    merke({ gruppen: zustand.gruppen });
    baueGruppenListe();
  });
}

function optionenVon(abschnitt, aufgabe) {
  const optionen = {};
  const quelle = abschnitt.querySelector('input[data-rolle="quelle"]');
  const ziel = abschnitt.querySelector('input[data-rolle="ziel"]');
  optionen.ziel = (ziel && ziel.value) || (quelle && quelle.value) || '';
  for (const feld of $$('[data-opt]', abschnitt)) {
    optionen[feld.dataset.opt] = feld.type === 'checkbox' ? feld.checked : feld.value;
  }
  if (aufgabe === 'dokumente') optionen.gruppen = zustand.gruppen;
  if (aufgabe === 'aufraeumen') optionen.kategorien = zustand.aufraeumKategorien;
  return { quelle: (quelle && quelle.value) || '', optionen };
}

function setzeBereit(abschnitt, bereit) {
  abschnitt.querySelector('.ausfuehren').disabled = !bereit;
  if (!bereit) lz.sortierenVerwerfen(abschnitt.dataset.aufgabe);
}

function meldeIn(abschnitt, art, text) {
  const ziel = abschnitt.querySelector('.fortschritt');
  ziel.className = `fortschritt fortschritt-${art}`;
  ziel.textContent = text;
}

async function pruefe(abschnitt, aufgabe) {
  const { quelle, optionen } = optionenVon(abschnitt, aufgabe);
  if (!quelle) {
    meldeIn(abschnitt, 'fehler', 'Bitte zuerst einen Ordner wählen.');
    return;
  }
  const knopf = abschnitt.querySelector('.pruefen');
  abschnitt.querySelector('.zusammenfassung').textContent = '';
  abschnitt.querySelector('.liste').textContent = '';
  setzeBereit(abschnitt, false);
  knopf.disabled = true;
  knopf.textContent = 'Prüfe …';
  meldeIn(abschnitt, '', 'Durchsuche den Ordner …');

  const r = await lz.sortierenPruefen({ aufgabe, quelle, optionen });

  knopf.disabled = false;
  knopf.textContent = AUFGABEN_TEXTE[aufgabe].pruefen;
  if (!r.ok) {
    meldeIn(abschnitt, 'fehler', `Fehler: ${r.fehler}`);
    return;
  }

  zeigeZusammenfassung(abschnitt, aufgabe, r.zusammenfassung);
  const liste = abschnitt.querySelector('.liste');
  liste.textContent = '';
  for (const eintrag of r.vorschau) {
    const li = document.createElement('li');
    li.textContent = eintrag;
    liste.appendChild(li);
  }
  if (r.gesamt > r.vorschau.length) {
    const li = document.createElement('li');
    li.className = 'mehr';
    li.textContent = `… und ${zahl(r.gesamt - r.vorschau.length)} weitere`;
    liste.appendChild(li);
  }

  abschnitt.querySelector('.ausfuehren').disabled = r.gesamt === 0;
  meldeIn(
    abschnitt,
    r.gesamt === 0 ? 'fertig' : '',
    r.gesamt === 0
      ? 'Nichts zu tun — hier ist alles in Ordnung.'
      : `Vorschau fertig: ${zahl(r.gesamt)} Dateien. Liste prüfen, dann ausführen.`,
  );
}

async function fuehreAus(abschnitt, aufgabe) {
  const knopf = abschnitt.querySelector('.ausfuehren');
  const halt = abschnitt.querySelector('.abbrechen');
  knopf.disabled = true;
  knopf.textContent = 'Arbeite …';
  halt.hidden = false;
  halt.disabled = false;
  halt.textContent = 'Abbrechen';

  const r = await lz.sortierenAusfuehren({ aufgabe, inPapierkorb: $('optPapierkorb').checked });

  knopf.textContent = AUFGABEN_TEXTE[aufgabe].ausfuehren;
  halt.hidden = true;

  if (!r.ok) {
    meldeIn(abschnitt, 'fehler', `Fehler: ${r.fehler}`);
    knopf.disabled = false;
    return;
  }
  abschnitt.querySelector('.liste').textContent = '';
  abschnitt.querySelector('.zusammenfassung').textContent = '';
  if (r.abgebrochen) {
    // Der Rest des Plans steht noch — ein Klick macht dort weiter.
    knopf.disabled = false;
    knopf.textContent = `Weitermachen (${AUFGABEN_TEXTE[aufgabe].ausfuehren})`;
    meldeIn(abschnitt, '', `Abgebrochen nach ${zahl(r.erledigt)} Dateien. Protokoll: ${r.protokoll}`);
    return;
  }
  meldeIn(abschnitt, 'fertig', `Fertig — ${zahl(r.erledigt)} Dateien. Protokoll: ${r.protokoll}`);
}

function zeigeZusammenfassung(abschnitt, aufgabe, z) {
  const ziel = abschnitt.querySelector('.zusammenfassung');
  ziel.textContent = '';
  const wirdEntfernt = aufgabe === 'duplikate' || aufgabe === 'aufraeumen';
  ziel.appendChild(kachelHtml(zahl(z.anzahl), wirdEntfernt ? 'zu entfernen' : 'Dateien'));
  if (z.frei) ziel.appendChild(kachelHtml(`${zahl(Math.round(z.frei / 1e6))} MB`, 'werden frei'));
  if (z.quellen) {
    ziel.appendChild(kachelHtml(zahl(z.quellen.exif), 'aus Aufnahmedaten'));
    ziel.appendChild(kachelHtml(zahl(z.quellen.name), 'aus dem Dateinamen'));
    ziel.appendChild(kachelHtml(zahl(z.quellen.mtime), 'aus dem Änderungsdatum'));
  }
  if (z.verteilung) {
    for (const [name, n] of Object.entries(z.verteilung).sort((a, b) => b[1] - a[1])) {
      ziel.appendChild(kachelHtml(zahl(n), name));
    }
  }
  if (z.kategorien) {
    for (const [name, n] of Object.entries(z.kategorien)) if (n) ziel.appendChild(kachelHtml(zahl(n), name));
  }
}

function baueKategorien() {
  const ziel = $('kategorienListe');
  ziel.textContent = '';
  for (const kategorie of zustand.info.aufraeumKategorien) {
    const label = document.createElement('label');
    label.className = 'schalter';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = zustand.aufraeumKategorien[kategorie.key] !== false;
    box.addEventListener('change', () => {
      zustand.aufraeumKategorien = { ...zustand.aufraeumKategorien, [kategorie.key]: box.checked };
      merke({ aufraeumKategorien: zustand.aufraeumKategorien });
      setzeBereit($('ansicht-aufraeumen'), false);
    });
    const text = document.createElement('span');
    text.innerHTML = '';
    const stark = document.createElement('strong');
    stark.textContent = kategorie.label;
    const erklaerung = document.createElement('em');
    erklaerung.textContent = ` ${kategorie.erklaerung}`;
    text.append(stark, erklaerung);
    label.append(box, text);
    ziel.appendChild(label);
  }
}

function baueGruppenListe() {
  const ziel = $('gruppenListe');
  ziel.textContent = '';
  zustand.gruppen.forEach((gruppe, i) => {
    const zeile = editorZeile(
      [
        editorFeld('Ordnername', gruppe.name, (v) => {
          gruppe.name = v;
          merke({ gruppen: zustand.gruppen });
        }, { breit: true }),
        editorFeld('Stichwörter', gruppe.worte.join(', '), (v) => {
          gruppe.worte = v.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
          merke({ gruppen: zustand.gruppen });
        }, { breit: true, platzhalter: 'rechnung, invoice, gesamtbetrag' }),
      ],
      () => {
        zustand.gruppen.splice(i, 1);
        merke({ gruppen: zustand.gruppen });
        baueGruppenListe();
      },
    );
    ziel.appendChild(zeile);
  });
}


// ---------------------------------------------------------------------------
// Sichern & Ziele: mehrere Ziele je Karte, Aufträge im Hintergrund
// ---------------------------------------------------------------------------

function verdrahteZiele() {
  $('btnZielOrdnerWaehlen').addEventListener('click', async () => {
    const antwort = await lz.zielHinzufuegen(null);
    if (antwort && antwort.ok) await ladeZiele();
    else if (antwort && antwort.fehler) $('zieleHinweis').textContent = antwort.fehler;
  });
  $('btnLaufwerkeAktualisieren').addEventListener('click', ladeZiele);
  $('btnAuftraegeAufraeumen').addEventListener('click', async () => {
    zustand.auftraege = await lz.auftraegeAufraeumen();
    zeigeAuftraege();
  });

  for (const [id, feld] of [['wacheAktiv', 'aktiv'], ['wacheNurKameras', 'nurKameras'], ['wacheSofort', 'sofort']]) {
    $(id).addEventListener('change', async () => {
      const antwort = await lz.wacheSetzen({ [feld]: $(id).checked });
      zustand.wache = antwort.wache;
    });
  }
  $('wacheTakt').addEventListener('change', async () => {
    const antwort = await lz.wacheSetzen({ takt: Number($('wacheTakt').value) || 4 });
    zustand.wache = antwort.wache;
    $('wacheTakt').value = String(antwort.wache.takt);
  });
}

async function ladeZiele() {
  const stand = await lz.zieleStand();
  zustand.ziele = stand.ziele;
  zustand.rollen = stand.rollen;
  zustand.wache = stand.wache;
  $('wacheAktiv').checked = Boolean(stand.wache.aktiv);
  $('wacheNurKameras').checked = Boolean(stand.wache.nurKameras);
  $('wacheSofort').checked = Boolean(stand.wache.sofort);
  $('wacheTakt').value = String(stand.wache.takt);
  $('zieleHinweis').textContent = stand.aufstellung.hinweis;
  baueZieleListe();
  zeigeLaufwerke(stand.laufwerke, stand.ziele);
  zeigeKarten(stand.karten);
  zustand.auftraege = await lz.auftraegeStand();
  zeigeAuftraege();
}

function baueZieleListe() {
  const ziel = $('zieleListe');
  ziel.textContent = '';
  if (zustand.ziele.length === 0) {
    const leer = document.createElement('p');
    leer.className = 'hinweis';
    leer.textContent = 'Noch kein Ziel eingerichtet. Unten ein Laufwerk anklicken oder einen Ordner wählen — '
      + 'das erste Ziel ist das Arbeitslaufwerk, jedes weitere eine Sicherung.';
    ziel.appendChild(leer);
    return;
  }

  for (const z of zustand.ziele) {
    const name = document.createElement('label');
    name.className = 'feld feld-breit';
    const nText = document.createElement('span');
    nText.textContent = 'Name';
    const nWert = document.createElement('input');
    nWert.type = 'text';
    nWert.value = z.name;
    nWert.addEventListener('change', async () => {
      await lz.zielAendern(z.pfad, { name: nWert.value.trim() || z.name });
      await ladeZiele();
    });
    name.append(nText, nWert);

    const rolle = document.createElement('label');
    rolle.className = 'feld feld-schmal';
    const rText = document.createElement('span');
    rText.textContent = 'Rolle';
    const rWahl = document.createElement('select');
    for (const r of zustand.rollen) {
      const opt = document.createElement('option');
      opt.value = r.key;
      opt.textContent = r.label;
      rWahl.appendChild(opt);
    }
    rWahl.value = z.rolle;
    rWahl.addEventListener('change', async () => {
      await lz.zielAendern(z.pfad, { rolle: rWahl.value });
      await ladeZiele();
    });
    rolle.append(rText, rWahl);

    const mit = document.createElement('label');
    mit.className = 'schalter';
    const mWert = document.createElement('input');
    mWert.type = 'checkbox';
    mWert.checked = z.aktiv;
    mWert.addEventListener('change', async () => {
      await lz.zielAendern(z.pfad, { aktiv: mWert.checked });
      await ladeZiele();
    });
    mit.append(mWert, document.createTextNode(' sichern'));

    const stand = document.createElement('span');
    stand.className = z.angeschlossen ? 'zielstand gut' : 'zielstand warn';
    stand.textContent = z.angeschlossen
      ? `angeschlossen · ${lesbar(z.frei)} frei`
      : 'nicht angeschlossen';

    const pfad = document.createElement('code');
    pfad.className = 'pfad pfad-klein';
    pfad.textContent = z.pfad;

    const weg = document.createElement('button');
    weg.type = 'button';
    weg.className = 'knopf knopf-klein knopf-still';
    weg.textContent = 'Entfernen';
    weg.addEventListener('click', async () => {
      await lz.zielEntfernen(z.pfad);
      await ladeZiele();
    });

    const zeile = document.createElement('div');
    zeile.className = 'editorzeile';
    zeile.append(name, rolle, mit, stand, weg);

    const umschlag = document.createElement('div');
    umschlag.className = 'zielkarte';
    umschlag.append(zeile, pfad);
    ziel.appendChild(umschlag);
  }
}

/** Der Abschnitt „Updates" und der Hinweis im Kopf. Jeder Stand hat höchstens eine Hauptaktion. */
function zeigeUpdate(u) {
  const neu = u.neu;
  const paket = neu && neu.paket;
  $('updateSatz').textContent = {
    offen: `Version ${u.aktuell} ist installiert.`,
    sucht: 'Suche nach einer neuen Version …',
    aktuell: `Version ${u.aktuell} ist die neueste.`,
    verfuegbar: neu ? `Version ${neu.version} ist verfügbar.` : '',
    laedt: neu ? `Version ${neu.version} wird geladen … ${Math.floor(u.anteil * 100)} %` : '',
    bereit: neu ? `Version ${neu.version} ist geladen und geprüft.` : '',
    fehler: `Version ${u.aktuell} ist installiert.`,
  }[u.stand];
  $('updateInfo').textContent = neu ? [
    `installiert ist ${u.aktuell}`,
    neu.datum ? `erschienen am ${neu.datum.split('-').reverse().join('.')}` : '',
    `Kanal ${u.kanal}`,
    paket ? `${paket.name}, ${lesbar(paket.groesse)}` : 'kein Paket für dieses System',
  ].filter(Boolean).join(' · ') : '';
  $('updateNotizen').textContent = neu ? neu.notizen : '';
  $('updateNotizen').hidden = !neu || !neu.notizen;
  $('updateText').textContent = u.text || (u.stand === 'bereit' ? u.anleitung : '');
  $('updateBalken').hidden = u.stand !== 'laedt';
  $('updateBalken').firstElementChild.style.setProperty('--p', String(u.anteil));

  $('btnUpdateSuchen').hidden = ['verfuegbar', 'laedt', 'bereit'].includes(u.stand);
  $('btnUpdateSuchen').disabled = u.stand === 'sucht';
  $('btnUpdateLaden').hidden = u.stand !== 'verfuegbar' || !paket;
  $('btnUpdateAbbrechen').hidden = u.stand !== 'laedt';
  $('btnUpdateInstallieren').hidden = u.stand !== 'bereit';
  $('btnUpdateSeite').hidden = !neu;

  $('btnUpdateHinweis').hidden = !neu;
  $('btnUpdateHinweis').textContent = neu ? `Version ${neu.version} verfügbar` : '';
}

/** Bytes lesbar — dieselbe Schreibweise wie im Kern (ziele.js). */
function lesbar(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  const einheiten = ['B', 'KB', 'MB', 'GB', 'TB'];
  let wert = Number(bytes);
  let i = 0;
  while (wert >= 1024 && i < einheiten.length - 1) {
    wert /= 1024;
    i += 1;
  }
  return `${wert.toFixed(wert < 10 && i > 0 ? 1 : 0).replace('.', ',')} ${einheiten[i]}`;
}

function zeigeLaufwerke(laufwerke, zieleListe) {
  const ziel = $('laufwerkeListe');
  ziel.textContent = '';
  const schon = new Set(zieleListe.map((z) => z.pfad));
  const uebrig = laufwerke.filter((l) => !schon.has(l.pfad));
  if (uebrig.length === 0) {
    const p = document.createElement('p');
    p.className = 'hinweis';
    p.textContent = 'Keine weiteren Laufwerke gefunden.';
    ziel.appendChild(p);
    return;
  }
  for (const l of uebrig) {
    // Das Startvolume steht nur zur Kenntnis da: eine Sicherung in die Wurzel
    // der Systemplatte wäre keine. Wer das wirklich will, wählt einen Ordner.
    const karte = document.createElement(l.start ? 'div' : 'button');
    karte.className = l.start ? 'geraet geraet-still' : 'geraet';
    if (!l.start) karte.type = 'button';
    const name = document.createElement('span');
    name.className = 'geraet-name';
    name.textContent = l.name;
    const info = document.createElement('span');
    info.className = 'geraet-info';
    info.textContent = [
      l.kamera ? 'Kamera / SD-Karte' : (l.start ? 'Systemplatte' : 'Laufwerk'),
      l.frei === null ? '' : `${lesbar(l.frei)} frei`,
      l.start ? 'kein Ziel — dafür einen Ordner wählen' : 'als Ziel übernehmen',
    ].filter(Boolean).join(' · ');
    karte.append(name, info);
    if (!l.start) {
      karte.addEventListener('click', async () => {
        const antwort = await lz.zielHinzufuegen({ pfad: l.pfad, name: l.name });
        if (antwort && antwort.fehler) $('zieleHinweis').textContent = antwort.fehler;
        await ladeZiele();
      });
    }
    ziel.appendChild(karte);
  }
}

function zeigeKarten(karten) {
  const ziel = $('kartenListe');
  ziel.textContent = '';
  if (!karten.length) {
    const p = document.createElement('p');
    p.className = 'hinweis';
    p.textContent = 'Keine Karte gesteckt.';
    ziel.appendChild(p);
    return;
  }
  for (const k of karten) {
    const karte = document.createElement('button');
    karte.type = 'button';
    karte.className = 'geraet';
    const name = document.createElement('span');
    name.className = 'geraet-name';
    name.textContent = k.name;
    const info = document.createElement('span');
    info.className = 'geraet-info';
    info.textContent = k.kamera ? 'Kamera / SD-Karte · prüfen und sichern' : 'Datenträger · prüfen und sichern';
    karte.append(name, info);
    karte.addEventListener('click', () => lz.karteOeffnen(k.pfad));
    ziel.appendChild(karte);
  }
}

function zeigeAuftraege() {
  const ziel = $('auftragsListe');
  ziel.textContent = '';
  const alle = zustand.auftraege.alle || [];
  if (alle.length === 0) {
    const p = document.createElement('p');
    p.className = 'hinweis';
    p.textContent = 'Kein Auftrag. Eine gesteckte Karte oben anklicken — das Kopieren läuft dann im '
      + 'Hintergrund weiter, auch wenn dieses Fenster zu ist.';
    ziel.appendChild(p);
    return;
  }
  for (const a of alle) {
    const box = document.createElement('div');
    box.className = `auftrag auftrag-${a.status}`;

    const satz = document.createElement('p');
    satz.className = `satz satz-${a.satzArt}`;
    satz.textContent = a.satz;
    box.appendChild(satz);

    if ((a.hinweise || []).length > 0) {
      const auslassungen = document.createElement('ul');
      auslassungen.className = 'auslassungen';
      for (const hinweis of a.hinweise) {
        const li = document.createElement('li');
        li.textContent = hinweis;
        auslassungen.appendChild(li);
      }
      box.appendChild(auslassungen);
    }

    if (a.text) {
      const text = document.createElement('p');
      text.className = 'hinweis';
      text.textContent = a.text;
      box.appendChild(text);
    }

    const liste = document.createElement('ul');
    liste.className = 'zielliste';
    for (const z of a.ziele) {
      const li = document.createElement('li');
      li.className = 'zielzeile';
      const kopf = document.createElement('div');
      kopf.className = 'zielzeile-kopf';
      const name = document.createElement('span');
      name.className = 'zielzeile-name';
      name.textContent = z.name;
      const rolle = document.createElement('span');
      rolle.className = 'rolle';
      rolle.textContent = z.rolleLabel;
      kopf.append(name, rolle);
      const stand = document.createElement('span');
      stand.className = `zielzeile-stand ${z.status === 'fertig' ? 'gut' : (z.status === 'fehler' ? 'warn' : '')}`;
      stand.textContent = beschreibeZielstand(z, a.gesamt);
      li.append(kopf, stand);
      // Während ein Ziel läuft, zeigt der Balken, wie weit es ist.
      if (z.status === 'laeuft' && a.gesamt > 0) {
        const balken = document.createElement('span');
        balken.className = 'balken';
        balken.style.flexBasis = '100%';
        const fuellung = document.createElement('span');
        fuellung.style.setProperty('--p', String(Math.min(1, (z.erledigt + z.uebersprungen) / a.gesamt)));
        balken.appendChild(fuellung);
        li.appendChild(balken);
      }
      liste.appendChild(li);
    }
    box.appendChild(liste);

    if (a.status === 'laeuft' || a.status === 'wartet') {
      const stopp = document.createElement('button');
      stopp.type = 'button';
      stopp.className = 'knopf knopf-klein knopf-still';
      stopp.textContent = 'Abbrechen';
      stopp.addEventListener('click', async () => {
        zustand.auftraege = await lz.auftragAbbrechen(a.id);
        zeigeAuftraege();
      });
      box.appendChild(stopp);
    }
    ziel.appendChild(box);
  }
}

function beschreibeZielstand(z, gesamt) {
  if (z.status === 'wartet') return 'wartet';
  if (z.status === 'laeuft') return `kopiert … ${zahl(z.erledigt)} von ${zahl(gesamt)}`;
  if (z.status === 'fertig') {
    return `${zahl(z.geprueft)} von ${zahl(gesamt)} geprüft`
      + (z.uebersprungen ? ` · ${zahl(z.uebersprungen)} lagen schon hier` : '');
  }
  if (z.fehler && z.fehler.length) return `Fehler: ${z.fehler[0].grund}`;
  return z.fehlend ? `${zahl(z.fehlend)} fehlen noch` : 'nicht fertig';
}

// ---------------------------------------------------------------------------
// Kameras und Metadaten
// ---------------------------------------------------------------------------

function baueKameraListe() {
  const ziel = $('kameraListe');
  ziel.textContent = '';

  if (zustand.kameras.length === 0) {
    const leer = document.createElement('p');
    leer.className = 'hinweis';
    leer.textContent = 'Noch keine Kamera gesehen. Sobald du im Importfenster einmal vergleichst, '
      + 'stehen die Kameras der Speicherkarte hier.';
    ziel.appendChild(leer);
    return;
  }

  for (const kamera of zustand.kameras) {
    const kennung = document.createElement('label');
    kennung.className = 'feld feld-breit';
    const kText = document.createElement('span');
    kText.textContent = 'Kamera';
    const kWert = document.createElement('input');
    kWert.type = 'text';
    kWert.value = kamera.modell ? `${kamera.modell} · ${kamera.id}` : kamera.id;
    kWert.readOnly = true;
    kennung.append(kText, kWert);

    const name = editorFeld('Name', kamera.name || '', (v) => {
      kamera.name = v;
      merkeKameras();
    }, { platzhalter: kamera.modell || 'z. B. FX3 A' });

    const person = editorFeld('Gehört', kamera.person, (v) => {
      kamera.person = v;
      merkeKameras();
    }, { breit: true, platzhalter: 'Name wie in der Namensliste' });

    const versatz = document.createElement('label');
    versatz.className = 'feld feld-tage';
    const vText = document.createElement('span');
    vText.textContent = 'Versatz (Min.)';
    const vWert = document.createElement('input');
    vWert.type = 'number';
    vWert.step = '1';
    vWert.min = String(-zustand.info.maxVersatzMinuten);
    vWert.max = String(zustand.info.maxVersatzMinuten);
    vWert.value = String(kamera.versatzMinuten || 0);
    vWert.addEventListener('input', () => {
      kamera.versatzMinuten = Number(vWert.value) || 0;
      merkeKameras();
    });
    versatz.append(vText, vWert);

    const weg = document.createElement('button');
    weg.type = 'button';
    weg.className = 'knopf knopf-klein knopf-still';
    weg.textContent = 'Vergessen';
    weg.addEventListener('click', () => {
      zustand.kameras = zustand.kameras.filter((k) => k !== kamera);
      merkeKameras();
      baueKameraListe();
    });

    const zeile = document.createElement('div');
    zeile.className = 'editorzeile';
    zeile.append(kennung, name, person, versatz, weg);
    ziel.appendChild(zeile);
  }
}

function merkeKameras() {
  merke({ kameras: zustand.kameras });
}

function verdrahteMetadaten() {
  const m = zustand.einstellungen.metadaten || {};
  $('metaUrheber').value = m.urheber || '';
  $('metaRechte').value = m.rechte || '';
  $('metaStichworte').value = m.stichworte || '';
  $('metaGps').checked = Boolean(m.gpsEntfernen);

  const sichern = () => merke({
    metadaten: {
      urheber: $('metaUrheber').value,
      rechte: $('metaRechte').value,
      stichworte: $('metaStichworte').value,
      gpsEntfernen: $('metaGps').checked,
    },
  });
  for (const id of ['metaUrheber', 'metaRechte', 'metaStichworte']) {
    $(id).addEventListener('input', sichern);
  }
  $('metaGps').addEventListener('change', sichern);
}

// ---------------------------------------------------------------------------
// Lightroom-Vorgaben
// ---------------------------------------------------------------------------

function verdrahtePresets() {
  $('kuerzel').addEventListener('input', () => {
    merke({ kuerzel: $('kuerzel').value.trim() });
    pruefePresetKnopf();
  });
  $('presetJahr').addEventListener('input', pruefePresetKnopf);

  $('btnPresetAdd').addEventListener('click', async () => {
    const ergebnis = await lz.presetHinzufuegen();
    if (ergebnis.abgebrochen) return;
    zeigeVorgaben(ergebnis.vorgaben);
    zeigeMeldungen(
      'presetMeldungen',
      ergebnis.ergebnisse.map((e) =>
        (e.ok
          ? { art: 'erfolg', text: `${e.datei} übernommen${e.ersetzt ? ' — ersetzt die mitgelieferte Fassung' : ''}.` }
          : { art: 'fehler', text: `${e.quelle}: ${e.grund}` })),
    );
  });

  $('btnPresetReset').addEventListener('click', async () => {
    const ergebnis = await lz.presetsZuruecksetzen();
    zeigeVorgaben(ergebnis.vorgaben);
    zeigeMeldungen('presetMeldungen', [
      ergebnis.ok
        ? { art: 'erfolg', text: 'Eigene Vorgaben verworfen — es gelten wieder die mitgelieferten.' }
        : { art: 'fehler', text: `Zurücksetzen fehlgeschlagen: ${ergebnis.grund}` },
    ]);
  });

  $('btnPresetOrdner').addEventListener('click', () => {
    if (zustand.lrPfade.eigene) lz.ordnerOeffnen(zustand.lrPfade.eigene);
  });

  $('btnPresets').addEventListener('click', async () => {
    const daten = {
      jahr: $('presetJahr').value.trim(),
      sola: $('presetSola').value,
      kuerzel: $('kuerzel').value.trim(),
    };
    const ergebnis = await lz.presetsInstallieren(daten);
    const meldungen = ergebnis.fehler.map((f) => ({ art: 'fehler', text: `${f.datei}: ${f.grund}` }));
    if (ergebnis.installiert.length) {
      meldungen.unshift({
        art: ergebnis.erfolg ? 'erfolg' : 'warnung',
        text: `${ergebnis.installiert.length} Vorgaben installiert. Lightroom bitte neu starten.`,
        knopf: { text: 'Ordner zeigen', aktion: () => lz.ordnerOeffnen(ergebnis.ziele.exportPresets) },
      });
    }
    zeigeMeldungen('presetMeldungen', meldungen);
  });
}

function pruefePresetKnopf() {
  const kuerzel = $('kuerzel');
  const jahrOk = /^\d{2}$/.test($('presetJahr').value.trim());
  const kuerzelOk = KUERZEL_MUSTER.test(kuerzel.value.trim());
  kuerzel.classList.toggle('ungueltig', kuerzel.value.trim() !== '' && !kuerzelOk);
  const hatAktive = zustand.vorgaben.some((v) => v.aktiv);
  $('btnPresets').disabled = !(jahrOk && kuerzelOk && hatAktive);
}

async function zeigeLightroomPfad() {
  zustand.lrPfade = await lz.lightroomPfade();
  $('lrPfad').textContent =
    `Ziel: ${zustand.lrPfade.exportPresets} · ${zustand.lrPfade.developPresets}`
    + `\nEigene Vorgaben: ${zustand.lrPfade.eigene}`;
}

function zeigeVorgaben(vorgaben) {
  zustand.vorgaben = vorgaben || [];
  const ziel = $('vorgabenListe');
  ziel.textContent = '';

  if (zustand.vorgaben.length === 0) {
    const zeile = document.createElement('tr');
    const zelle = document.createElement('td');
    zelle.colSpan = 6;
    zelle.className = 'leer';
    zelle.textContent = 'Keine Vorgaben vorhanden.';
    zeile.appendChild(zelle);
    ziel.appendChild(zeile);
    pruefePresetKnopf();
    return;
  }

  for (const vorgabe of zustand.vorgaben) ziel.appendChild(baueVorgabenZeile(vorgabe));
  pruefePresetKnopf();
}

function baueVorgabenZeile(vorgabe) {
  const zeile = document.createElement('tr');
  zeile.dataset.datei = vorgabe.datei;

  const zelle = (inhalt, klasse) => {
    const td = document.createElement('td');
    if (klasse) td.className = klasse;
    if (inhalt !== undefined) td.append(inhalt);
    zeile.appendChild(td);
    return td;
  };

  const anAus = document.createElement('input');
  anAus.type = 'checkbox';
  anAus.checked = vorgabe.aktiv;
  anAus.title = 'Beim Installieren berücksichtigen';
  anAus.addEventListener('change', async () => {
    const ergebnis = await lz.presetAktiv(vorgabe.datei, anAus.checked);
    zeigeVorgaben(ergebnis.vorgaben);
  });
  zelle(anAus, 'spalte-aktiv');

  const name = document.createElement('span');
  name.className = 'mono';
  name.textContent = vorgabe.datei;
  zelle(name);

  zelle(vorgabe.typ === 'export' ? 'Export' : 'Entwicklung');

  const quelle = document.createElement('span');
  quelle.className = `marke marke-${vorgabe.quelle}`;
  quelle.textContent = vorgabe.quelle === 'eigen' ? (vorgabe.ersetzt ? 'eigen (ersetzt)' : 'eigen') : 'mitgeliefert';
  zelle(quelle);

  // Nur Exportvorgaben tragen Bezeichnung und Kurzform in die Datei ein.
  if (vorgabe.typ === 'export') {
    const box = document.createElement('div');
    box.className = 'meta-felder';
    const lang = document.createElement('input');
    lang.type = 'text';
    lang.value = vorgabe.lang || '';
    lang.placeholder = 'Bezeichnung';
    lang.setAttribute('aria-label', `Bezeichnung für ${vorgabe.datei}`);
    const kurz = document.createElement('input');
    kurz.type = 'text';
    kurz.value = vorgabe.kurz || '';
    kurz.placeholder = 'Kurz';
    kurz.className = 'kurz';
    kurz.setAttribute('aria-label', `Kurzform für ${vorgabe.datei}`);

    const sichern = async () => {
      const ergebnis = await lz.presetMeta(vorgabe.datei, lang.value, kurz.value);
      zustand.vorgaben = ergebnis.vorgaben;
      pruefePresetKnopf();
    };
    lang.addEventListener('change', sichern);
    kurz.addEventListener('change', sichern);
    box.append(lang, kurz);
    zelle(box);
  } else {
    zelle('—', 'gedaempft');
  }

  const aktion = zelle(undefined, 'spalte-aktion');
  if (vorgabe.quelle === 'eigen') {
    const entfernen = document.createElement('button');
    entfernen.type = 'button';
    entfernen.className = 'knopf knopf-klein knopf-still';
    entfernen.textContent = 'Entfernen';
    entfernen.addEventListener('click', async () => {
      const ergebnis = await lz.presetEntfernen(vorgabe.datei);
      zeigeVorgaben(ergebnis.vorgaben);
      zeigeMeldungen('presetMeldungen', [
        ergebnis.ok
          ? {
              art: 'erfolg',
              text: ergebnis.wiederhergestellt
                ? `${vorgabe.datei} entfernt — die mitgelieferte Fassung gilt wieder.`
                : `${vorgabe.datei} entfernt.`,
            }
          : { art: 'fehler', text: `${vorgabe.datei}: ${ergebnis.grund}` },
      ]);
    });
    aktion.appendChild(entfernen);
  }

  return zeile;
}

// ---------------------------------------------------------------------------
// Hilfe und Einstellungen
// ---------------------------------------------------------------------------

function verdrahteHilfe() {
  $('optPapierkorb').addEventListener('change', () => merke({ inPapierkorb: $('optPapierkorb').checked }));

  $('optUpdateSuche').addEventListener('change', () => merke({ updateSuche: $('optUpdateSuche').checked }));
  $('btnUpdateHinweis').addEventListener('click', () => zeigeAnsicht('hilfe'));
  $('btnUpdateSuchen').addEventListener('click', () => lz.updateSuchen());
  $('btnUpdateLaden').addEventListener('click', () => lz.updateLaden());
  $('btnUpdateAbbrechen').addEventListener('click', () => lz.updateAbbrechen());
  $('btnUpdateInstallieren').addEventListener('click', async () => {
    const antwort = await lz.updateInstallieren();
    if (antwort.text) $('updateText').textContent = antwort.text;
  });
  $('btnUpdateSeite').addEventListener('click', async () => lz.linkOeffnen((await lz.updateStand()).seite));

  $('btnEinstellungenZurueck').addEventListener('click', async () => {
    zustand.einstellungen = await lz.einstellungenZuruecksetzen();
    zustand.gruppen = zustand.einstellungen.gruppen;
    zustand.aufraeumKategorien = zustand.einstellungen.aufraeumKategorien;
    zustand.pfad = '';
    zustand.kameras = zustand.einstellungen.kameras;
    $('optUpdateSuche').checked = zustand.einstellungen.updateSuche !== false;
    baueGruppenListe();
    baueKategorien();
    baueKameraListe();
    verdrahteMetadaten();
    await waehleVorlage(zustand.einstellungen.vorlage, { stillSpeichern: true });
    await aktualisiereStruktur();
    zeigeMeldungen('hilfeMeldungen', [{ art: 'erfolg', text: 'Einstellungen zurückgesetzt.' }]);
  });
}

function zeigeWerkzeugStand() {
  const w = zustand.info.werkzeuge;
  const exifText = {
    mitgeliefert: 'ExifTool ist mitgeliefert und einsatzbereit — Aufnahmedaten werden zuverlässig gelesen. '
      + 'Es ist nichts zu tun.',
    'selbst installiert': `ExifTool gefunden (${w.exiftoolPfad}) — die selbst installierte Fassung wird benutzt.`,
    vorgegeben: `ExifTool aus der Umgebungsvariable (${w.exiftoolPfad}).`,
  }[w.exiftoolQuelle] || `ExifTool gefunden (${w.exiftoolPfad}).`;

  const meldungen = [
    w.exiftool
      ? { art: 'erfolg', text: exifText }
      : {
          art: 'warnung',
          text: 'ExifTool lässt sich nicht starten — eigentlich liegt es der App bei. '
            + 'Das Aufnahmedatum kommt jetzt nur aus Dateiname oder Änderungsdatum. '
            + 'Abhilfe: „brew install exiftool" (macOS) bzw. exiftool.org (Windows).',
        },
    w.pdftotext
      ? { art: 'erfolg', text: `pdftotext gefunden (${w.pdftotextPfad}) — PDF-Inhalte werden gelesen.` }
      : {
          art: 'warnung',
          text: 'pdftotext fehlt. PDF-Inhalte werden dann nicht gelesen, die Dateien landen unter „Scans ohne Textebene". '
            + 'Nachinstallieren mit „brew install poppler" (macOS) bzw. poppler-utils (Windows).',
        },
  ];
  zeigeMeldungen('werkzeugStand', meldungen);
  // Auf der Startseite nur melden, was fehlt — und die Kopflinie nur dann zeigen.
  const fehlend = meldungen.filter((m) => m.art === 'warnung');
  zeigeMeldungen('startHinweise', fehlend);
  $('startKopf').classList.toggle('leer', fehlend.length === 0);
}

init();
