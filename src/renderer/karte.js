'use strict';

/* global lz */
// Das Fenster, das beim Einstecken einer Karte aufgeht. Es zeigt eine Vorschau
// der geplanten Medien auf den Sicherungszielen, nennt alles, was nicht
// mitkommt, und startet bei Bedarf einen Kopierauftrag.

const $ = (id) => document.getElementById(id);
const pfad = new URLSearchParams(location.search).get('pfad') || '';

const zustand = { gefunden: 0, geplant: 0, laeuft: false, nochmal: false, datumVonHand: false, gemerkt: null };

function zahl(n) {
  return Number(n || 0).toLocaleString('de-DE');
}

/** Eine Zeile je Ziel: Rolle, Name, was dort fehlt. */
function zeigeZiele(liste) {
  const ziel = $('zielliste');
  ziel.textContent = '';
  if (!liste.length) {
    const li = document.createElement('li');
    li.className = 'zielzeile';
    li.textContent = 'Noch kein Ziel eingerichtet.';
    ziel.appendChild(li);
    return;
  }
  for (const z of liste) {
    const li = document.createElement('li');
    li.className = 'zielzeile';

    const kopf = document.createElement('div');
    kopf.className = 'zielzeile-kopf';
    const name = document.createElement('span');
    name.className = 'zielzeile-name';
    name.textContent = z.name;
    const rolle = document.createElement('span');
    rolle.className = 'rolle';
    rolle.textContent = z.rolleLabel || z.rolle;
    kopf.append(name, rolle);

    const stand = document.createElement('span');
    if (!z.aktiv) {
      stand.className = 'zielzeile-stand';
      stand.textContent = 'abgewählt — wird übersprungen';
    } else if (!z.angeschlossen) {
      stand.className = 'zielzeile-stand warn';
      stand.textContent = 'nicht angeschlossen';
    } else if (z.fehlend === 0) {
      stand.className = 'zielzeile-stand gut';
      stand.textContent = `${zahl(z.gesamt)} Treffer nach Datum und Größe`;
    } else {
      stand.className = 'zielzeile-stand warn';
      stand.textContent = `${zahl(z.fehlend)} von ${zahl(z.gesamt)} fehlen noch`;
    }

    li.append(kopf, stand);
    ziel.appendChild(li);
  }
}

/** Status der Vorschau oder des Kopierauftrags. */
function setzeSatz(text, art) {
  const el = $('satz');
  el.textContent = text;
  el.className = `satz satz-${art}`;
}

/** Was auf der Karte liegt, aber nicht im Plan steht. */
function zeigeAuslassungen(liste) {
  const ziel = $('auslassungen');
  ziel.textContent = '';
  ziel.hidden = liste.length === 0;
  for (const text of liste) {
    const li = document.createElement('li');
    li.textContent = text;
    ziel.appendChild(li);
  }
}

/** Was in den Feldern steht — für Vorschau und Auftrag gleich. */
function eingaben() {
  return {
    pfad,
    unterordner: $('unterordner').value.trim(),
    umbenennen: $('umbenennen').checked,
    drehtag: $('ablageDrehtag').checked
      ? { kunde: $('kunde').value.trim(), name: $('drehName').value.trim(), datum: $('drehDatum').value }
      : null,
  };
}

function zeigeAblage() {
  const drehtag = Boolean($('ablageDrehtag').checked);
  $('drehtagFelder').hidden = !drehtag;
  $('feldUnterordner').hidden = drehtag;
}

/** Vorschlagsliste der Kunden: der Name, daneben die Jahre. */
function zeigeKunden(kunden, schreibweise) {
  const liste = $('kundenListe');
  liste.textContent = '';
  for (const k of kunden) {
    const option = document.createElement('option');
    option.value = k.name;
    option.label = k.jahre.join(', ');
    liste.appendChild(option);
  }
  $('schreibweise').hidden = !schreibweise;
  $('schreibweiseText').textContent = schreibweise ? `Diesen Kunden gibt es schon als „${schreibweise}“.` : '';
  zustand.schreibweise = schreibweise;
}

/** Je Kamera eine Zeile: Kennung und Zahl der Aufnahmen, dazu ihr Name. */
function zeigeKameras(liste) {
  const ziel = $('kameras');
  ziel.textContent = '';
  for (const k of liste) {
    const feld = document.createElement('label');
    feld.className = 'feld';
    const text = document.createElement('span');
    text.textContent = [
      `Kamera ${k.modell || 'ohne Modellangabe'}`,
      k.kennung ? `Seriennummer ${k.kennung}` : 'ohne Seriennummer',
      `${zahl(k.anzahl)} ${k.anzahl === 1 ? 'Aufnahme' : 'Aufnahmen'}`,
    ].join(' · ');
    const name = document.createElement('input');
    name.type = 'text';
    name.value = k.name;
    name.placeholder = k.modell || 'Name der Kamera';
    name.addEventListener('change', async () => {
      await lz.kameraBenennen({ id: k.id, modell: k.modell, name: name.value });
      await pruefen();
    });
    feld.append(text, name);
    ziel.appendChild(feld);
  }
}

function zeigeBaum(baum) {
  const ziel = $('baum');
  ziel.textContent = '';
  $('baumBlock').hidden = baum.zeilen.length === 0;
  for (const z of baum.zeilen) {
    const li = document.createElement('li');
    li.className = 'baumzeile';
    li.style.setProperty('--tiefe', String(z.tiefe));
    const name = document.createElement('span');
    name.className = 'baumzeile-name';
    name.textContent = z.name;
    li.append(name);
    if (z.neuAuf.length) {
      const neu = document.createElement('span');
      neu.className = 'rolle';
      neu.textContent = z.neu ? 'neu' : `neu auf ${z.neuAuf.join(' und ')}`;
      li.append(neu);
    }
    if (z.dateien) {
      const anzahl = document.createElement('span');
      anzahl.className = 'zielzeile-stand';
      anzahl.textContent = `${zahl(z.dateien)} ${z.dateien === 1 ? 'Datei' : 'Dateien'}`;
      li.append(anzahl);
    }
    ziel.appendChild(li);
  }
  if (baum.weitere) {
    const li = document.createElement('li');
    li.className = 'baumzeile';
    li.textContent = `… und ${zahl(baum.weitere)} weitere Ordner`;
    ziel.appendChild(li);
  }
}

/** Das Datum kommt von der Karte, bis jemand es von Hand ändert. */
function uebernehmeDatum(datum) {
  if (zustand.datumVonHand || !datum) return;
  $('drehDatum').value = datum;
  $('datumHerkunft').textContent = '— von der Karte';
  // Zweite Karte desselben Tages: Kunde und Name stehen schon da.
  const g = zustand.gemerkt;
  if (g && g.datum === datum && !$('kunde').value && !$('drehName').value) {
    $('kunde').value = g.kunde;
    $('drehName').value = g.name;
  }
}

async function pruefen() {
  // Eine Eingabe während des Lesens geht nicht verloren: danach noch einmal.
  if (zustand.laeuft) {
    zustand.nochmal = true;
    return;
  }
  zustand.laeuft = true;
  zustand.nochmal = false;
  $('btnPruefen').disabled = true;
  $('btnSichern').disabled = true;
  setzeSatz('Karte wird gelesen …', 'info');

  const gefragt = eingaben();
  const antwort = await lz.karteStand(gefragt);

  zustand.laeuft = false;
  if (antwort.ok) uebernehmeDatum(antwort.datum);
  // Das Datum der Karte (oder der gemerkte Drehtag) kann die Ablage ändern.
  if (zustand.nochmal || JSON.stringify(eingaben()) !== JSON.stringify(gefragt)) {
    await pruefen();
    return;
  }
  $('btnPruefen').disabled = false;
  $('fortschritt').textContent = '';

  if (!antwort.ok) {
    setzeSatz(antwort.fehler, 'fehler');
    return;
  }

  zustand.gefunden = antwort.gefunden;
  zustand.geplant = antwort.geplant;
  $('titel').textContent = antwort.name || 'Karte gesteckt';
  $('untertitel').textContent = antwort.kamera
    ? `${zahl(antwort.gefunden)} Fotos und Videos auf der Karte`
    : `${zahl(antwort.gefunden)} Fotos und Videos auf dem Datenträger`;

  zeigeZiele(antwort.ziele);
  $('zielHinweis').textContent = antwort.hinweis;
  const ausgelassen = antwort.auslassungen || [];
  zeigeAuslassungen(ausgelassen);
  zeigeKunden(antwort.kunden || [], antwort.schreibweise || '');
  zeigeKameras(antwort.kameras || []);
  zeigeBaum(antwort.baum || { zeilen: [], weitere: 0 });

  const bereit = antwort.ziele.filter((z) => z.aktiv && z.angeschlossen);
  const getrennt = antwort.ziele.filter((z) => z.aktiv && !z.angeschlossen);
  const fehlendeZiele = getrennt.length
    ? ` Nicht angeschlossen: ${getrennt.map((z) => z.name).join(' und ')}.`
    : '';
  const offen = bereit.filter((z) => z.fehlend !== 0);
  // Dieselbe Datei auf zwei Zielen fehlt einmal, nicht zweimal.
  const fehlendGesamt = Math.max(0, ...offen.map((z) => z.fehlend || 0));

  if (antwort.geplant === 0) {
    setzeSatz('Keine erkannten Fotos oder Videos zum Kopieren eingeplant. Original behalten.', ausgelassen.length ? 'warnung' : 'info');
    $('btnSichern').disabled = true;
    return;
  }
  if (antwort.offen) {
    setzeSatz(`${antwort.offen} ${zahl(antwort.geplant)} geplante Medien warten. Nicht formatieren.`, 'warnung');
    $('btnSichern').disabled = true;
    return;
  }
  if (bereit.length === 0) {
    setzeSatz(`${zahl(antwort.geplant)} geplante Medien warten — es ist kein Ziel angeschlossen.${fehlendeZiele} Nicht formatieren.`, 'warnung');
    $('btnSichern').disabled = true;
    return;
  }
  if (offen.length === 0) {
    setzeSatz(
      `Vorschau: ${zahl(antwort.geplant)} geplante Medien stimmen auf ${bereit.map((z) => z.name).join(' und ')} nach Datum und Größe überein.${fehlendeZiele} Keine vollständige Kartenprüfung. Nicht formatieren.`,
      getrennt.length || ausgelassen.length ? 'warnung' : 'info',
    );
    $('btnSichern').disabled = false;
    $('btnSichern').textContent = 'Trotzdem erneut sichern';
    return;
  }
  setzeSatz(
    `${zahl(fehlendGesamt)} von ${zahl(antwort.geplant)} geplanten Medien fehlen laut Vorschau auf ${offen.map((z) => z.name).join(' und ')}.${fehlendeZiele} Nicht formatieren.`,
    'warnung',
  );
  $('btnSichern').disabled = false;
  $('btnSichern').textContent = bereit.length > 1 ? `Auf ${bereit.length} Ziele sichern` : `Auf ${bereit[0].name} sichern`;
}

async function sichern() {
  $('btnSichern').disabled = true;
  setzeSatz('Auftrag wird eingestellt …', 'info');
  const antwort = await lz.karteSichern(eingaben());
  if (!antwort.ok) {
    setzeSatz(antwort.fehler, 'fehler');
    $('btnSichern').disabled = false;
  }
  // Bei Erfolg schließt der Hauptprozess dieses Fenster — gearbeitet wird dort.
}

async function init() {
  await themaStarten();
  $('btnSichern').addEventListener('click', sichern);
  $('btnPruefen').addEventListener('click', pruefen);
  $('btnImport').addEventListener('click', () => lz.importFensterOeffnen(null));
  $('btnSpaeter').addEventListener('click', () => lz.karteIgnorieren({ pfad, dauerhaft: $('nieWieder').checked }));
  $('btnZieleEinrichten').addEventListener('click', () => lz.fensterZeigen('ziele'));
  $('unterordner').addEventListener('change', pruefen);
  for (const id of ['umbenennen', 'kunde', 'drehName']) $(id).addEventListener('change', pruefen);
  for (const id of ['ablageDatum', 'ablageDrehtag']) {
    $(id).addEventListener('change', () => {
      zeigeAblage();
      pruefen();
    });
  }
  $('drehDatum').addEventListener('change', () => {
    zustand.datumVonHand = true;
    $('datumHerkunft').textContent = '';
    pruefen();
  });
  $('btnSchreibweise').addEventListener('click', () => {
    $('kunde').value = zustand.schreibweise;
    pruefen();
  });
  lz.aufKarteFortschritt((d) => {
    if (d.pfad === pfad) $('fortschritt').textContent = d.text;
  });

  const stand = await lz.zieleStand();
  const s = stand.sicherung || {};
  $('unterordner').value = s.unterordner || '';
  $('umbenennen').checked = Boolean(s.umbenennen);
  zustand.gemerkt = s.drehtag || null;
  $('ablageDrehtag').checked = Boolean(s.drehtag);
  zeigeAblage();
  await pruefen();
}

init();
