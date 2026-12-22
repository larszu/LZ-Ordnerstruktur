<img src="resources/logo.png" alt="" width="64" align="right" />

# LZ Ordnerstruktur

Ein Werkzeug für Ordner und Dateien — **auf macOS und auf Windows**, ganz ohne
Internet (nur die abschaltbare Suche nach neuen Versionen fragt bei GitHub
nach). Es

* **legt Ordnerstrukturen an** — nach einer Vorlage, die sich in der App frei
  ändern lässt: fürs Sola-Multimedia-Team genauso wie für eine Hochzeit, einen
  Urlaub oder das private Archiv,
* **liest Fotos und Videos von Kamera oder SD-Karte ein** — vergleichen,
  dann nur das Fehlende kopieren,
* **sichert Speicherkarten auf mehrere Ziele** — im Hintergrund, über das
  Symbol in der Menüleiste, prüft jede Kopie über die Prüfsumme nach und nennt,
  was auf der Karte liegt, aber nicht mitkopiert wurde,
* **sortiert vorhandene Dateien ein** — Fotos nach Aufnahmedatum, Dokumente
  nach Inhalt,
* **räumt auf** — doppelte Dateien, Album-Cover, App-Icons, leere Dateien.

Der Ordner-Teil geht auf
[TH0RB3Nger/SOLA_Ordnerstrucktur](https://github.com/TH0RB3Nger/SOLA_Ordnerstrucktur)
zurück (VB.NET / WinForms, nur Windows); das Einsortieren und Aufräumen kommt
aus dem [LZ Sortierer](https://github.com/larszu/lz-sortierer). Beides steckt
jetzt in einer App.

## Die App

| | |
| --- | --- |
| ![Startseite](docs/screenshots/01-start.png) | ![Ordnerstruktur ausgefüllt](docs/screenshots/02-ausgefuellt.png) |
| Startseite — was möchtest du tun? | Ordnerstruktur, ausgefüllt |
| ![Vorlage bearbeiten](docs/screenshots/07-vorlage.png) | ![Beispielbaum im Editor](docs/screenshots/10-vorlage-probe.png) |
| Die Vorlage in der Oberfläche ändern | … und sofort sehen, was dabei herauskommt |
| ![Fotos einsortieren](docs/screenshots/08-fotos.png) | ![Überflüssiges entfernen](docs/screenshots/09-aufraeumen.png) |
| Fotos nach Aufnahmedatum einsortieren | Aufräumen, Kategorie für Kategorie |
| ![Kameras](docs/screenshots/11-kameras.png) | ![Sichern und Ziele](docs/screenshots/12-ziele.png) |
| Kameras zuordnen, Uhrzeit geraderücken, GPS entfernen | Ziele mit Rolle — Arbeitslaufwerk, Sicherung, Archiv |
| ![Ordnerstruktur angelegt](docs/screenshots/03-erstellt.png) | ![Lightroom-Vorgaben](docs/screenshots/04-vorgaben.png) |
| Angelegt — Vorschau und Ergebnis stimmen überein | Verwaltung der Lightroom-Vorgaben |

Die Oberfläche gibt es in **Hell und Dunkel** (oben rechts umschaltbar) und sie
passt sich der Fensterbreite an; unter 900 px wandert die Navigation als
Reiterband nach oben und die Blöcke stehen untereinander:

<img src="docs/screenshots/05-schmal.png" alt="Schmales Fenster" width="380">

Ein eigenes **Importfenster** kopiert Fotos und Videos direkt von Kamera,
Kartenleser oder SD-Karte in die richtigen Ordner — es erkennt den Datenträger,
**vergleicht zuerst** mit dem Ziel (wie FreeFileSync) und kopiert dann nur, was fehlt:

<img src="docs/screenshots/06-import.png" alt="Importfenster" width="640">

Steckt eine Karte, meldet sich die App **von selbst** — mit dem einen Satz, auf
den es am Drehtag ankommt:

<img src="docs/screenshots/13-karte-gesteckt.png" alt="Karte gesteckt" width="420">

Mit **Drehtag für einen Kunden** legt dasselbe Fenster die Ordner gleich mit an:

<img src="docs/screenshots/18-drehtag.png" alt="Drehtag für einen Kunden anlegen" width="420">

* **Kunde** schlägt vor, wer auf den Zielen schon einen Ordner hat, mit den
  Jahren daneben. „Mueller" und „Müller" erkennt die App als denselben Namen.
* **Datum** ist das älteste Aufnahmedatum auf der Karte, nicht die Systemuhr.
  Es lässt sich ändern.
* **Kamera** wird an der Seriennummer erkannt. Einmal benannt, heißt ihr Ordner
  immer so; ohne Namen gilt das Modell.
* **Der Baum** zeigt vor dem Kopieren, was wohin kommt und welche Ordner neu
  sind. Leere Ordner entstehen nicht.

So liegt es danach: `2026/Müller Bau/20261022_Imagefilm/Video/FX3/C0001.MP4`.
Bei der zweiten Karte desselben Tages stehen Kunde und Name schon da.

Die Bilder entstehen beim Headless-Durchlauf (`npm run smoke`) und sind damit immer
der tatsächliche Stand der App.

## Sicherheit

Die App fasst Dateien an — deshalb gilt überall dasselbe:

* **Erst Vorschau, dann Ausführen.** Jede Aufgabe zeigt zuerst Zeile für Zeile,
  was sie tun würde. Erst ein zweiter Klick tut es wirklich.
* **Nichts wird überschrieben.** Bei gleichem Namen wird durchnummeriert
  (`_1`, `_2` …).
* **Entfernt wird in den Papierkorb**, nicht endgültig gelöscht (abschaltbar
  unter *Hilfe & Einstellungen*).
* **Abbrechen jederzeit.** Ein langer Lauf lässt sich anhalten. Die gerade
  bearbeitete Datei wird fertig geschrieben, dann hört er auf — es bleibt keine
  halbe Datei liegen. Der Rest steht noch, ein Klick macht dort weiter.
* **Nach dem Kopieren geprüft.** Der Import vergleicht die Größe von Quelle und
  Kopie. Eine volle Platte oder eine mitten im Lauf abgezogene Karte fällt so
  sofort auf, nicht erst Wochen später.
* **Protokoll.** Jeder Lauf schreibt mit, was er getan hat — im Zielordner
  unter `_Sortier-Protokolle` bzw. `_Import-Protokolle`.
* **Alles bleibt lokal.** Die App lädt keine Dateien ins Internet.

## Installation

Fertige Pakete liegen unter [Releases](../../releases). Die Dateien entstehen
automatisch per GitHub Actions (`.github/workflows/release.yml`), sobald ein Tag
`v*` geschoben wird.

| Plattform | Datei |
| --- | --- |
| macOS (Apple Silicon) | `LZ-Ordnerstruktur-<version>-arm64.dmg` |
| macOS (Intel) | `LZ-Ordnerstruktur-<version>-x64.dmg` |
| Windows (Installer) | `LZ-Ordnerstruktur-<version>-x64-Setup.exe` |
| Windows (ohne Installation) | `LZ-Ordnerstruktur-<version>-x64-portable.exe` |

### Updates

Unter *Hilfe & Einstellungen → Updates* (oder im Menü *Hilfe → Nach Updates
suchen …*) geht es in drei Schritten, jeder braucht einen eigenen Klick:

1. **Suchen** fragt GitHub nach der neuesten stabilen Version und zeigt
   Version, Datum, Änderungen und das passende Paket. Beim Start geschieht das
   von allein; das Häkchen *Beim Start nach einer neuen Version suchen* schaltet
   es ab.
2. **Herunterladen** legt das Paket in den Download-Ordner und vergleicht Größe
   und SHA-256 mit den Angaben von GitHub. Passt etwas nicht oder reißt der
   Download ab, wird die Datei verworfen.
3. **App beenden und Paket zeigen** prüft das Paket noch einmal, zeigt es im
   Finder bzw. Explorer und beendet die App. Installieren musst du selbst, weil
   die Pakete kein Entwicklerzertifikat tragen. Solange kopiert, sortiert oder
   angelegt wird, beendet sich die App nicht.

Einstellungen und Vorlagen liegen getrennt vom Programm und bleiben erhalten.
Ohne Internet läuft die App unverändert.

Die Prüfsumme erkennt kaputte und unterwegs veränderte Downloads. Eine Signatur
ersetzt sie nicht: Das Manifest mit eigenem Schlüssel steht noch aus
([#29](../../issues/29)).

<img src="docs/screenshots/17-update.png" alt="Der Abschnitt Updates mit einer gefundenen Version" width="640">

### Hinweis zur ersten Ausführung

Die Pakete tragen **kein Entwicklerzertifikat** — dafür bräuchte es ein
kostenpflichtiges Apple-Developer- bzw. Code-Signing-Zertifikat.

* **macOS:** Beim ersten Start meldet Gatekeeper, die App stamme von einem
  unbekannten Entwickler. Rechtsklick auf die App → *Öffnen* → *Öffnen*.
  Danach startet sie wie jede andere.
* **Windows:** SmartScreen zeigt *„Der Computer wurde geschützt"* →
  *Weitere Informationen* → *Trotzdem ausführen*.

#### macOS: was beim ersten Start passiert

Ohne ein Apple-Developer-Zertifikat (99 $/Jahr) lässt sich eine App **nicht
notarisieren**. Apples eigenes Prüfwerkzeug sagt das deutlich:

```
$ syspolicy_check distribution "LZ Ordnerstruktur.app"
Adhoc Signed App        Severity: Warning
Notary Ticket Missing   Severity: Fatal
```

Heruntergeladene Pakete bleiben deshalb bei Gatekeeper hängen. Was sich
verbessern ließ, ist die **Art** der Sperre:

Ohne Zertifikat überspringt electron-builder das Signieren vollständig. Übrig
bleibt dann nur die `linker-signed`-Signatur der Electron-Binärdatei — sie
deckt weder die `Info.plist` noch die Ressourcen ab, und `codesign --verify`
meldet *"code has no resources but signature indicates they must be present"*.
Auf Apple Silicon führt genau diese **kaputte** Signatur zur Meldung
"… ist beschädigt und kann nicht geöffnet werden".

`scripts/after-pack.js` signiert das fertige Bundle deshalb **ad hoc**
(`codesign --sign -`). Danach ist die Signatur gültig und versiegelt:

```
Identifier=de.zumpe.lz-ordnerstruktur     (vorher: Electron)
Info.plist entries=32                     (vorher: not bound)
Sealed Resources version=2 rules=13       (vorher: none)
valid on disk · satisfies its Designated Requirement
```

Die App gilt damit als "von einem nicht verifizierten Entwickler" — nicht mehr
als beschädigt. **Beim ersten Start:**

1. Rechtsklick auf die App → *Öffnen* → im Dialog noch einmal *Öffnen*.
2. Geht das nicht (macOS 15 und neuer), einmal starten, dann
   *Systemeinstellungen → Datenschutz & Sicherheit* öffnen; dort steht die App
   mit dem Knopf **Trotzdem öffnen**.
3. Bleibt es bei "beschädigt" — etwa bei einem älteren Release —, die
   Quarantäne-Markierung von Hand entfernen:

```bash
xattr -dr com.apple.quarantine "/Applications/LZ Ordnerstruktur.app"
```

Ist ein echtes Zertifikat hinterlegt (`CSC_LINK`/`CSC_NAME`), hält sich der
Ad-hoc-Haken heraus und es wird regulär signiert.


## Ordnerstruktur anlegen

1. **Vorlage wählen.** Mitgeliefert sind fünf:

   | Vorlage | Wofür |
   | --- | --- |
   | **Sola (Multimedia-Team)** | die gewohnte Sola-Struktur, unverändert |
   | **Projekt (Foto oder Film)** | ein Shooting, ein Dreh, ein Auftrag |
   | **Reise oder Veranstaltung** | je Tag ein Ordner |
   | **Privates Archiv** | Fotos, Dokumente, Finanzen, Sonstiges |
   | **Eigene Struktur** | leerer Ausgangspunkt |

2. **Zielordner** wählen, dazu Jahr und/oder Name — je nachdem, was die Vorlage
   braucht. Rechts steht immer, wie der Hauptordner heißen wird.
3. **Inhalt** ausfüllen: Blöcke anhaken, Zeitraum und Bereiche wählen, Namen
   eintragen. Die Namensfelder sind nur freigegeben, wenn ein angewählter
   Bereich sie überhaupt benutzt.
4. **Vorschau** prüfen und **Ordner jetzt anlegen** klicken. Die Vorschau zeigt
   exakt das, was danach auf der Platte landet.

Das Anlegen ist **wiederholbar**: Vorhandene Ordner werden übersprungen, nicht
überschrieben. Wer nachträglich eine Person ergänzt, startet den Vorgang einfach
noch einmal — der bestehende Inhalt bleibt unangetastet.

Der Stand wird automatisch gemerkt, je Vorlage getrennt. Zusätzlich lässt er
sich über *Einstellungen speichern / laden* (auch `⌘S`/`⌘O` bzw. `Strg+S`/`Strg+O`)
als Datei sichern und weitergeben.

### Vorlagen selbst bauen

Unter *Vorlage bearbeiten* steht der ganze Aufbau als Formular. Eine Vorlage
besteht aus vier Dingen:

| Baustein | Bedeutung |
| --- | --- |
| **Hauptordner** | Muster für den obersten Ordner — `{jahr}` und `{name}` werden eingesetzt. Bleibt ein Wert leer, fällt das Trennzeichen davor mit weg: aus `{jahr}_{name}` wird ohne Jahr schlicht der Name. |
| **Blöcke** | was direkt unter dem Hauptordner liegt (beim Sola: Teens, Kids, SOFA, Sola next). Mit leerem Ordnernamen liegt alles direkt im Hauptordner — privat meist das Richtige. |
| **Namenslisten** | Personen, die eigene Ordner bekommen (beim Sola: Fotograf:innen, Videograf:innen). |
| **Bereiche** | was ein Block enthalten kann. Entweder *ein Ordner mit festen Unterordnern* oder *je Tag ein Ordner* — mit festen Ordnern darin und wahlweise einem Ordner je Person. |

In den Ordnermustern der Tagesordner stehen `{nr}` (1, 2, 3 …), `{nr2}`
(01, 02, 03 …) und `{datum}` (`dd-MM-yyyy`) zur Verfügung.

Die Personenordner **setzen die Nummerierung ihres Elternordners fort**: Beim
Sola stehen deshalb die Fotograf:innen als `05_…`, `06_…` hinter den vier festen
Tagesordnern, die Videograf:innen im leeren `01_Rohvideos` dagegen ab `01_…`.

Mitgelieferte Vorlagen sind schreibgeschützt. Wer eine ändert und speichert,
bekommt automatisch eine **eigene Kopie**; das Original bleibt erhalten. Eigene
Vorlagen liegen als JSON im Benutzerdatenordner und überstehen ein Update. Eine
eigene Vorlage mit der Id einer mitgelieferten (z. B. `sola`) tritt an deren
Stelle — nach dem Löschen gilt wieder die mitgelieferte.

### Zentrale Projektnummer

Vorlagen, deren Hauptordner-Muster `{projektnummer}` enthält (Standard bei „Projekt“ und „Reise“), holen beim Anlegen eine Nummer vom Nummernserver (`POST /projektnummer`, Nummern wie `2026_001`, Softwareprojekte `S2026_001`; das Altformat `P2026-001` bleibt lesbar und wird nie umbenannt). Die Nummer steht im Namen des Hauptordners, und darin liegt `.lzm-projekt.json` mit `nummer`, `name`, `kunde`, `angelegt` und `quelle`. Die App erfindet nie selbst eine Nummer.

**Die Vorlage „Projekt“ legt den Ordner unter den Datumsebenen an:** `2026 / 202612 / 20261201_2026_003_Testprojekt / 01_Foto …`. Die Ebenen kommen aus der Einstellung „Datumsschema“ (Standard `Jahr / Jahr+Monat / …`); der Projektordner beginnt immer mit JJJJMMTT, dann folgen Nummer und Name. Ohne Nummer (etwa offline) entfällt sie samt Unterstrich. Das Feld „Datum des Projekts“ steht auf heute, für einen Termin lässt es sich ändern. `vorlagen/projekt.json` liefert Datumsmuster und Ordnerliste für die Q920 (`npm run vorlage:export`, `npm run vorlage:check`).

![Projektnummer](docs/screenshots/16-projektnummer.png)

- **Einrichtung:** Serveradresse unter `projektnummer.server` in `einstellungen.json` oder per Umgebungsvariable `LZM_NUMMERN_URL`. Das Token liegt unter macOS im Schlüsselbund (Dienst `lzm-nummern-token`, Konto `lzm`), unter Windows und Linux in `LZM_NUMMERN_TOKEN`. Es wird weder geloggt noch gespeichert.
- **Abschalten:** `projektnummer.aktiv: false` in den Einstellungen, oder `{projektnummer}` aus dem Muster der Vorlage streichen.
- **Server nicht erreichbar oder Token fehlt:** Der Ordner entsteht ohne Nummer, der Marker trägt `"nummer": null` und `"nachtragen": true`. „Nummer nachtragen“ (Knopf in der Meldung oder unten auf der Seite „Ordnerstruktur“) holt die Nummer später, setzt sie hinter das Datum in den Namen des Projektordners (die Datumsebenen bleiben unverändert) und aktualisiert den Marker.
- **Vorhandene Nummer übernehmen:** Im Feld „Projektnummer“ lässt sich ein bestehendes Projekt aus `GET /projekte` wählen. So tragen mehrere Ordner zu einem Projekt dieselbe Nummer. Wird derselbe Name im selben Zielordner erneut angelegt, bleibt die Nummer ebenfalls.

### Die Sola-Struktur

```
Sola_2026/
├── 01_Teens/
│   ├── 01_Foto/
│   │   ├── 1_Tag_13-06-2026/
│   │   │   ├── 01_Bilder_des_Tages_1_HQ/
│   │   │   ├── 02_Bilder_des_Tages_1_LQ/
│   │   │   ├── 03_Auswahl Bilderclip/
│   │   │   ├── 04_Auswahl Musik/
│   │   │   └── 05_<Name>/            (je Fotograf:in)
│   │   │       ├── 01_ImportRAW/
│   │   │       ├── 02_ExportJPEG_HQ/
│   │   │       ├── 03_ExportJPEG_LQ/
│   │   │       └── 04_ExportRAW/
│   │   ├── … 2_Tag bis 8_Tag …
│   │   └── LR Kataloge/
│   │       └── 01_<Name>/            (je Fotograf:in)
│   ├── 02_Video/
│   │   └── 1_Tag_13-06-2026/
│   │       ├── 01_Rohvideos/
│   │       │   └── 01_<Name>/        (je Videograf:in)
│   │       ├── 02_Projektdatein/
│   │       └── 03_Audio-Musik/
│   ├── 03_Showfiles/                 (nur Tagesordner)
│   ├── 04_Instagram/
│   ├── 05_Grafik/
│   ├── 06_Audio/                     (nur Tagesordner)
│   ├── 07_Orga/
│   └── 08_Allgemein/
├── 02_Kids/                          (gleicher Aufbau)
├── 03_SOFA/
└── 04_Sola_next/
```

Die Bereiche werden in der festen Reihenfolge *Foto, Video, Showfiles,
Instagram, Grafik, Audio, Orga, Allgemein* nummeriert — nur angewählte Bereiche
verbrauchen eine Nummer. Sind also nur *Video* und *Orga* gewählt, entstehen
`01_Video` und `02_Orga`.

Die Sola-Ordner sind **fest nummeriert** und hängen nicht an der Anwahl: Wer
zuerst nur SOFA anlegt, bekommt `03_SOFA` — ergänzt man später Teens, kommt
`01_Teens` daneben, statt dass sich Bestehendes verschiebt.

Die Dauer ist je Sola einstellbar (1 bis 31 Tage, voreingestellt 8), gerechnet
ab dem jeweiligen Startdatum. Die Solas dürfen unterschiedlich lang sein und zu
verschiedenen Terminen stattfinden — nur das Jahr muss zusammenpassen, sonst
fragt die App nach einer manuellen Eingabe.

#### Abweichungen zum Windows-Original

Die Struktur ist die des Originals, an drei Stellen aber vereinheitlicht — im
Original hatten Teens und Kids uneinheitliche Namen, teils mit fehlendem
Trennzeichen oder als roher `Date`-Wert:

* Tagesordner heißen jetzt überall `<n>_Tag_<dd-MM-yyyy>` (Original: mal
  `_Tag_1_13-06-2022`, mal `Tag_1_Mon Jun 13 2022 …`, im Audio-Ordner
  `_Tag_113-06-2022`).
* Bei Kids wird derselbe formatierte Datumsstring verwendet wie bei Teens.
* Fehlerhafte Zeichen in Namen (`/`, `:`, `\`, …) werden zu `_`, damit derselbe
  Name auf macOS und Windows funktioniert. Auch die unter Windows reservierten
  Namen (`CON`, `PRN`, `LPT1`, …) sind abgefangen.

Sonst gilt: gleiche Ordnernamen, gleiche Nummerierung, gleiche Lightroom-Vorgaben.

#### Konfigurationsdateien

**JSON ist das Speicherformat.** Das CSV des Windows-Originals lässt sich
weiterhin *öffnen*, wird aber nicht mehr geschrieben:

```text
alte.csv  →  CSV-Import  →  interne Konfiguration  →  config.json
```

Beim Öffnen einer CSV sagt die App das und bietet an, den Stand gleich als JSON
zu sichern. Beim Datum werden `dd-MM-yyyy`, `dd.MM.yyyy`, `MM/dd/yyyy` und ISO
`yyyy-MM-dd` erkannt.

Der Grund für den Schnitt: Das alte Format kennt nur Teens und Kids mit acht
Tagen. SOFA, Sola next, abweichende Dauer, eigene Vorlagen — nichts davon passt
hinein. Ein Format, das beim Speichern stillschweigend Dinge verliert, ist
schlimmer als eines, das es gar nicht erst anbietet.

Jede JSON-Datei trägt vorn ihre `version`:

```json
{
  "version": 1,
  "vorlage": "sola",
  "jahr": "2026"
}
```

Daran hängt die Migration: Eine Datei ohne Angabe gilt als Fassung 1, eine aus
einer *neueren* App wird nicht stillschweigend verstümmelt, sondern mit einem
klaren Hinweis abgelehnt.

## Fotos und Videos einsortieren

Bringt **vorhandene** Fotos und Videos nach ihrem Aufnahmedatum in Ordner. Das
Datum kommt — in dieser Reihenfolge — aus den Aufnahmedaten der Kamera, sonst
aus dem Dateinamen, sonst aus dem Änderungsdatum. Die Vorschau zeigt je Datei,
woher es stammt.

Vier Ordnerschemata stehen zur Wahl:

| Schema | Beispiel |
| --- | --- |
| Jahr / Jahr+Monat / Jahr+Monat+Tag | `2026 / 202606 / 20260613` |
| Jahr / Monat | `2026 / 06 Juni` |
| Jahr / Jahr-Monat-Tag | `2026 / 2026-06-13` |
| Nur nach Jahr | `2026` |

Dazu wahlweise: umbenennen in `JJJJMMDD_HHMMSS`, Fotos und Videos in getrennte
Bäume, kopieren statt verschieben und ein zusätzlicher Unterordner (etwa
`_Handy`).

## Dokumente einsortieren

Legt PDF-, Word-, Excel- und PowerPoint-Dateien nach ihrem **Inhalt** in
Sachgruppen ab und benennt sie nach ihrer Überschrift. Keine KI: gezählt wird,
wie oft ein Stichwort im Text vorkommt; die Gruppe mit den meisten Treffern
gewinnt. Bei null Treffern oder Gleichstand landet die Datei in `Unsortiert` —
es wird nicht geraten.

Die **Sachgruppen sind in der App editierbar** (unter *Mehr Einstellungen*):
Ordnername und Stichwörter, beliebig viele Gruppen, jederzeit auf den Standard
zurücksetzbar. Mitgeliefert sind zehn: Rechnungen, Verträge und Versicherungen,
Steuer und Finanzen, Schule und Ausbildung, Glaube und Gemeinde, Fotografie und
Aufträge, Medizin und Gesundheit, Bewerbung, Behörden und Amtliches,
Anleitungen und Handbücher.

PDFs ohne Textebene (reine Scans) und unlesbare Dateien bekommen eigene Ordner,
statt irgendwo einsortiert zu werden.

## Doppelte Dateien

Sucht Dateien mit **gleichem Inhalt** — auch wenn sie anders heißen. Geprüft
wird in drei Stufen: erst nach Dateigröße gruppiert, dann über das erste
Megabyte vorgeprüft, erst zum Schluss die ganze Datei gehasht. So wird nur
gelesen, was wirklich in Frage kommt.

Entfernt wird immer nur die Kopie; je Gruppe bleibt eine Datei liegen — der mit
dem kürzesten Namen, also meist das Original ohne `_1`.

## Überflüssiges entfernen

Findet, was beim Sichern von Handy oder Rechner anfällt und niemand braucht.
Jede Kategorie lässt sich einzeln an- und abwählen:

| Kategorie | Was gemeint ist |
| --- | --- |
| Leere Dateien | 0 Byte groß |
| Album-Cover | `folder.jpg`, `AlbumArt…`, `cover.jpg` aus Musikordnern |
| App-Icons | Dateien wie `com.hersteller.app.png` aus Handy-Sicherungen |
| YouTube-Zwischenspeicher | `.exo`-Dateien |
| Video-Bruchstücke | Videodateien unter 100 KB — abgebrochene Aufnahmen |
| System-Reste | `.DS_Store`, `Thumbs.db`, `desktop.ini` |

Echte Fotos werden nicht angetastet, und vor dem Entfernen steht jede einzelne
Datei in der Liste.

## Kameras

Jede Kamera schreibt ihre Seriennummer in die Bilder. Daran hängen zwei Dinge,
die im Alltag regelmäßig schiefgehen:

* **Wem gehört das Bild?** Auf einer gemischten Karte liegen Bilder von
  mehreren Leuten. Ist die Kamera einmal einer Person zugeordnet, steht im
  Importfenster bei *Person* die Auswahl **automatisch — nach Kamera** bereit;
  dann sortiert ein Lauf die ganze Karte auseinander. Bilder einer Kamera ohne
  Zuordnung werden übersprungen und in der Vorschau aufgeführt — geraten wird
  nicht.
* **Geht die Uhr richtig?** Eine Kamera mit falsch gestellter Uhr schiebt ihre
  Bilder in den falschen Tagesordner, und im Schnitt passen Foto und Video
  nicht zusammen. Ein **Versatz in Minuten** je Kamera rückt das gerade — nur
  für die Einsortierung, die Originaldateien bleiben unangetastet.

Die Liste füllt sich von allein: Jede beim Vergleichen gesehene Kamera landet
dort. Eine einmal getroffene Zuordnung überschreibt kein Import.

### Was beim Import in die Dateien kommt

Im selben Abschnitt steht, was nach dem Kopieren in die Dateien geschrieben
wird — **ausschließlich in die Kopien im Zielordner, nie auf die Speicherkarte**:

* **Urheber** (`Artist`, `XMP:Creator`, `IPTC:By-line`) und **Rechtehinweis**
  (`Copyright`, `XMP:Rights`, `IPTC:CopyrightNotice`). Rutscht ein Bild später
  aus seinem Ordner, ist immer noch erkennbar, von wem es ist.
* **Stichwörter** (`Keywords`, `XMP:Subject`) — angehängt, nicht ersetzt.
* **Ortsangaben entfernen.** Handys und viele Kameras schreiben die
  GPS-Koordinaten mit ins Bild. Bei Aufnahmen von einer Freizeit mit
  Minderjährigen gehört das nicht ins Netz — und heute passiert es nur, wenn
  jemand daran denkt. Hier ist es ein Häkchen.

Schlägt das Schreiben fehl, bleibt die Kopie trotzdem liegen: die Datei zu
haben ist wichtiger als ihr Etikett. Das Protokoll hält beides fest.

## Lightroom-Vorgaben

Mitgeliefert werden drei Exportvorgaben (`HighQuality_HQ`, `LowQuality_LQ`,
`RAW`) und zwei Entwicklungsvorgaben (`SOLA_Draussen`,
`SOLA_Veranstaltungszelt`). In die Exportvorgaben trägt die App
`internalName`, `title`, `tokenCustomString` und `tokens` ein, also
z. B. `SOLA26_Teens_HighQuality (HQ)` und das Kürzel.

### Eigene Vorgaben

Die mitgelieferten Vorgaben sind nur der Ausgangspunkt — unter *Verfügbare
Vorgaben* lässt sich der Bestand ändern, ohne die App neu zu bauen:

* **Hinzufügen** — beliebige `.lrtemplate`- und `.xmp`-Dateien einlesen, auch
  mehrere auf einmal.
* **Ersetzen** — eine eigene Datei mit demselben Dateinamen tritt an die Stelle
  der mitgelieferten. Nach dem *Entfernen* greift wieder die mitgelieferte;
  überschrieben wird nichts.
* **Ab- und anwählen** — jede Vorgabe hat ein Häkchen. Nur angehakte werden
  installiert. Mitgelieferte lassen sich abwählen, aber nicht löschen.
* **Bezeichnung und Kurzform** — bei Exportvorgaben direkt in der Tabelle
  editierbar. Sie landen im Vorgabennamen (`SOLA26_Teens_<Bezeichnung>`) und im
  Dateinamen-Token (`…_<Kurz>_{{image_name}}`). Bei neuen Dateien schlägt die
  App beides aus dem Dateinamen vor.
* **Zurücksetzen** — verwirft alle eigenen Vorgaben und Abwahlen.

Eigene Vorgaben liegen im Benutzerdatenordner der App und überstehen damit ein
Update. Der Pfad steht in der App unten im Abschnitt; *Ordner öffnen* springt hin.

Zielordner beim Installieren:

| Plattform | Pfad |
| --- | --- |
| macOS | `~/Library/Application Support/Adobe/Lightroom/{Develop Presets, Export Presets/User Presets}` |
| Windows | `%APPDATA%\Adobe\Lightroom\{Develop Presets, Export Presets\User Presets}` |

## Von Kamera oder SD-Karte einlesen

Über *Importfenster öffnen* bzw. `⌘I`/`Strg+I` öffnet sich ein **eigenes
Fenster**. Der Ablauf ist an [FreeFileSync](https://freefilesync.org)
angelehnt: **Quelle und Ziel wählen, vergleichen, dann kopieren** — ohne im
Finder/Explorer zu hantieren.

* **Gerät anstecken** — Kameras, Kartenleser und SD-Karten werden erkannt
  (an ihrem `DCIM`-Ordner) und stehen mit einem Klick als Quelle bereit.
  *Geräte aktualisieren* liest neu ein; alternativ *Ordner wählen*.
* **Vergleichen** — vor dem Kopieren zeigt das Fenster für jede Datei, ob sie
  **neu** (wird kopiert), **schon vorhanden** (wird übersprungen) oder
  **abweichend** ist (gleicher Zielname, anderer Inhalt → wird als Kopie
  angelegt). Die Vergleichsmethode ist wählbar, ebenfalls nach FreeFileSync-Art:
  *Datum & Größe* (schneller Standard), *Inhalt* (Byte für Byte per Prüfsumme)
  oder *Nur Größe*. Heißt die Datei am Ziel anders als auf der Karte oder
  bekommen mehrere Dateien denselben Zielnamen (Serienbilder einer Sekunde),
  entscheidet immer der Inhalt.
* **Kopieren** — nur das Fehlende wird geschrieben. Steckt man dieselbe Karte
  erneut an, meldet der Vergleich alles als „schon vorhanden".

> FreeFileSync ist GPL-Software. Hier ist nur die bewährte **Logik** nachgebaut
> (die drei Vergleichsmethoden, das „nur Fehlendes kopieren, nichts löschen",
> das Erhalten der Änderungszeit) – es wurde kein Code übernommen.

Das **Zielschema** ist wählbar:

* **In die angelegte Ordnerstruktur** — jede Datei kommt in den Tages- und
  Personenordner der Vorlage, die im Hauptfenster eingestellt ist. Beim Sola
  also Fotos nach `…/NN_Foto/<n>_Tag_<dd-MM-yyyy>/PP_<Name>/01_ImportRAW`,
  Videos nach `…/NN_Video/<n>_Tag_<dd-MM-yyyy>/01_Rohvideos/PP_<Name>`. Block,
  Bereich und Person werden aus der Konfiguration gewählt. Dateien, deren Datum
  außerhalb der Tage liegt, bleiben liegen und werden in der Vorschau aufgeführt.
* **Datumsbaum** (`JJJJ/JJJJMM/JJJJMMDD`) — sortiert rein nach Aufnahmedatum,
  ohne Vorlage. Optional in einen Unterordner `_Handy`.

Weitere Schemata lassen sich in `src/core/importPlan.js` ergänzen, ohne den Rest
anzufassen.

Es gelten dieselben Sicherheitsprinzipien wie überall, plus:

* **Kopieren statt Verschieben** ist die Voreinstellung — die Speicherkarte bleibt
  unangetastet. Verschieben ist ein bewusstes Häkchen; auf einen anderen
  Datenträger wird das Original erst gelöscht, wenn die Prüfsumme der Kopie
  stimmt.
* **Wiederholbar** — schon vorhandene Dateien (nach der gewählten
  Vergleichsmethode) werden beim zweiten Lauf übersprungen, nichts verdoppelt
  sich. Die Änderungszeit der Quelle bleibt erhalten, damit der Vergleich sie
  wiedererkennt.

Videos aus QuickTime (`.mov`, `.mp4`) werden mit `-api QuickTimeUTC` von UTC auf die
lokale Zeit umgerechnet, damit sie im richtigen Tagesordner landen.

## Karten sichern: mehrere Ziele, im Hintergrund

Am Drehtag gilt eine Regel: **zwei Kopien auf getrennten Datenträgern.**
Dafür gibt es die Ansicht *Sichern & Ziele* und das Symbol in der Menüleiste
(macOS oben neben der Uhr, Windows im Infobereich).

### Ziele einrichten

Jedes Ziel ist ein Laufwerk oder Ordner mit **Namen und Rolle**:

| Rolle | Wofür |
| --- | --- |
| **Arbeitslaufwerk** | Hier wird geschnitten — die erste Kopie. |
| **Sicherung** | Ziel für eine weitere Kopie auf einem eigenen Datenträger. |
| **Archiv** | Langfristige Ablage, oft erst später angeschlossen. |

Die App listet alle angeschlossenen Laufwerke mit freiem Platz; ein Klick macht
eins davon zum Ziel. Jedes Ziel zeigt, ob es gerade angeschlossen ist — eine
Sicherungsplatte, die zu Hause liegt, fällt so auf, bevor kopiert wird und nicht
danach. Höchstens sechs Ziele werden verwaltet.

Liegen zwei Ziele auf demselben Laufwerk oder eines auf der Karte selbst, steht
das als Hinweis dabei: Das zählt nicht als zweite Kopie. Erkannt wird es an der
Kennung des Dateisystems; zwei Partitionen derselben Platte fallen nicht auf.

### Was beim Einstecken passiert

1. Die Karte wird erkannt (an ihrem `DCIM`-Ordner), ein kleines Fenster geht auf.
2. Das Fenster vergleicht Datum und Größe der eingeplanten Medien mit den
   angeschlossenen Zielen und zeigt abgezogene aktive Ziele an.
3. Die Vorschau zeigt fehlende Dateien oder Übereinstimmungen. Sie prüft nicht
   den Inhalt der Dateien oder die vollständige Karte und gibt sie nicht zum
   Formatieren frei.
4. Darunter steht, **was nicht mitkommt**: Begleitdateien wie XML oder WAV,
   Dateiformate, die die App nicht kennt, versteckte Dateien und Ordner, die
   sich nicht lesen lassen.
5. Ein Klick stellt den Sicherungsauftrag ein. **Das Fenster darf danach zu.**

Wer nicht gefragt werden will, stellt *Ohne Rückfrage sofort sichern* ein; wer
gar kein Symbol in der Menüleiste möchte, schaltet die Kartenwache ab. Ein
einzelner Datenträger lässt sich auch dauerhaft stummschalten.

### Der Hintergrundauftrag

* **Mehrere Ziele je Karte** — kopiert wird nacheinander, Ziel für Ziel.
* **Mehrere Karten hintereinander** — jede weitere Karte reiht sich ein.
* **Verschoben wird nie.** Bei mehreren Zielen wäre die Karte nach dem ersten
  Ziel leer und das zweite bekäme nichts mehr.
* **Nachgeprüft wird jedes Ziel einzeln**, nach dem Kopieren, über die
  Prüfsumme. Ein durchgelaufener Fortschrittsbalken ist kein Nachweis.
* **Geprüft ist nur der Medienplan.** Ein fertiger Auftrag bestätigt die
  geplanten Medien auf den bearbeiteten Zielen, nicht die Vollständigkeit des
  Datenträgers. Vor dem Wiederverwenden der Karte zwei vollständige Kopien auf
  getrennten Datenträgern unabhängig prüfen. Was außerhalb des Medienplans
  liegt, listet der Auftrag auf und bleibt dann gelb statt grün.
* **Karte getauscht?** Vor dem Kopieren und beim Prüfen muss jede Datei noch
  Größe und Zeit aus dem Plan haben. Steckt inzwischen eine andere Karte mit
  gleichen Datei- und Kartennamen, endet der Auftrag mit einem Fehler.
* **Hält der schnelle Vergleich eine Datei für vorhanden, deren Inhalt abweicht**,
  legt der Auftrag die richtige Fassung daneben und prüft erneut.
* **Abbrechen jederzeit** — die laufende Datei wird fertig geschrieben, dann
  hört der Lauf auf. Was schon geprüft ist, zählt weiterhin.
* **Der Stand steht in der Menüleiste**, auch ohne offenes Fenster, und am Ende
  kommt eine Systemmeldung. Beim Beenden mit laufendem Auftrag fragt die App
  nach.

Das Zielschema der Sicherung ist der **Datumsbaum** (`JJJJ/JJJJMM/JJJJMMDD`),
auf Wunsch unter einem frei benannten Ordner (etwa `Hochzeit Müller`). Wer in
die Ordnerstruktur einer Vorlage einlesen will, nimmt dafür weiterhin das
Importfenster.

<img src="docs/screenshots/14-auftrag-fertig.png" alt="Auftrag fertig" width="640">

## Gestaltung

Die Oberfläche folgt dem **Web- und App-Standard der Lars Zumpe
Medienproduktion** (Oktober 2026). Die Rangfolge dort: erst einfach zu
bedienen, dann auf jeder Fenstergröße gut, dann modern, dann markentreu.

* **Flächen und Text sind neutral**, Markenblau ist der Akzent — Hauptaktion,
  Fortschritt, Auswahl. Pro Ansicht gibt es genau eine gefüllte Hauptaktion.
* **Tally-Rot bleibt Signal**: der Punkt im Signet und der Fokusring, sonst
  nichts.
* **Weiche Rundungen, ruhige Tiefe**, ein kaum sichtbarer Farbschein im
  Hintergrund. Nur **Logo und Signet bleiben eckig** — der Kontrast dazu macht
  sie markant.
* **Hell und Dunkel** sind beide gestaltet und oben rechts umschaltbar
  (*Wie das System · Hell · Dunkel*). Die Wahl gilt für alle Fenster und wird
  gemerkt. Dunkel ist Anthrazit, nicht Schwarz.
* **Public Sans**, Satzschreibung, Zahlen tabellarisch. Versalien nur in den
  kleinen Überschriften.
* **Leise Gamification**: Die Liste *Erste Schritte* auf der Startseite hakt
  sich durch die Arbeit selbst ab und verschwindet, wenn alles steht; ein
  laufender Sicherungsauftrag zeigt einen Balken, ein fertiger ein Häkchen.
  Nichts davon blockiert etwas, nichts vergleicht mit anderen.

<img src="docs/screenshots/15-dunkel.png" alt="Dieselbe Ansicht in Dunkel" width="640">

Aus dem **Brand Guide 2.0** bleiben Palette, Logo, Signet und Tonfall
unverändert; die Print-Regeln (keine Rundungen, keine Schatten, Versalien in
Knöpfen) gelten für die Oberfläche nicht.

Das Programmsymbol (`build/icon.png`, `icon.ico`, `icon.icns`) kommt aus
larszu/lz-icons. Signet und Menüleisten-Symbole werden aus der
Logo-Geometrie des Brand Kits erzeugt:

```bash
npm run logo   # schreibt src/renderer/signet.svg und signet.png sowie die
               # Symbole für die Menüleiste (src/renderer/tray*.png)
```

## Entwicklung

```bash
npm install
npm start          # App starten
npm test           # Tests der Kernlogik (node:test, ohne Oberfläche)
npm run smoke      # Headless-Durchlauf durch die echte App (Linux, via xvfb-run)
npm run smoke:mac  # derselbe Durchlauf auf macOS/Windows, mit sichtbarem Fenster
npm run dist:mac   # .dmg bauen (nur auf macOS)
npm run dist:win   # .exe bauen (auf Windows; via wine auch anderswo)
npm run exiftool   # beide ExifTool-Pakete holen (für den Bau über Plattformen hinweg)
```

`exiftool-vendored.exe` ist auf Windows beschränkt und wird von npm auf anderen
Rechnern übersprungen. Wer von macOS aus ein Windows-Paket baut, holt es mit
`npm run exiftool` dazu — sonst bricht der Bau ab, statt still ein Paket ohne
ExifTool auszuliefern.

### Ein Release herausgeben

Der Tag ist die Quelle der Wahrheit: Aus `v1.1.0` wird die Version `1.1.0`, und
mit der benennt electron-builder die Pakete. Der Lauf schreibt sie vor dem Bau
selbst in die `package.json` — eine dort vergessene Zeile hält also kein Release
mehr auf. Der Tag muss dafür nur eine brauchbare Versionsnummer ergeben
(`v<major>.<minor>.<patch>`, Suffixe wie `-beta.1` erlaubt).

```bash
npm version 1.1.0        # setzt package.json und legt den Tag v1.1.0 an
git push origin main --follow-tags
```

Danach läuft `.github/workflows/release.yml` und

1. prüft die Tests und leitet die Version aus dem Tag ab,
2. legt einen **Release-Entwurf** an (Tags mit Suffix wie `v1.1.0-beta.1`
   werden als Vorabversion markiert),
3. baut auf macOS und Windows und hängt die vier Pakete an den Entwurf,
4. gibt den Entwurf frei — aber nur, wenn wirklich alle vier Dateien da sind.

Scheitert eine Plattform, bleibt der Entwurf unveröffentlicht liegen; niemand
lädt dann ein halbes Release herunter. Nach dem Beheben lässt sich der Lauf
unter *Actions → Release → Run workflow* mit demselben Tag wiederholen — der
bestehende Entwurf wird weiterverwendet.

`.github/workflows/build.yml` baut dieselben Pakete bei jedem Push, aber ohne
zu veröffentlichen; die Dateien hängen dort 14 Tage als Artefakt am Lauf.

### Headless-Durchlauf

`npm run smoke` startet den echten Hauptprozess, klickt sich durch alle
Ansichten und prüft unter anderem:

* die Vorschau zeigt genau den Baum, der danach auf der Platte liegt,
* die Tagesordner sortieren nach Tag und stehen vor `LR Kataloge`,
* alle vier Solas bekommen ihren festen Ordner, und die eingestellte Dauer
  schlägt auf die Anzahl der Tagesordner durch,
* ein Wechsel der Vorlage baut einen anderen Baum, und eine geänderte Vorlage
  wird als eigene Kopie gespeichert, ohne die mitgelieferte anzurühren,
* eine eigene Lightroom-Vorgabe erscheint in der Tabelle, lässt sich abwählen
  und entfernen,
* das Importfenster öffnet sich, vergleicht, legt die Dateien anhand ihres Datums
  im richtigen Tages- und Personenordner (`01_ImportRAW`) ab, lässt die Quelle heil
  und erkennt einen zweiten Lauf als „schon vorhanden",
* das Einsortieren bringt Fotos und Videos in den Datumsbaum und schreibt ein
  Protokoll, die Duplikatsuche behält je Gruppe eine Datei, und das Aufräumen
  lässt echte Fotos liegen,
* ExifTool kommt aus dem Paket und nicht vom Rechner,
* jede Aufgabe hat einen Abbrechen-Knopf, der erst auftaucht, wenn etwas läuft,
* drei Ziele lassen sich einrichten, ein abgezogenes wird als „nicht
  angeschlossen" erkannt, das Kartenfenster zählt die fehlenden Dateien und sagt
  „nicht formatieren",
* der Sicherungsauftrag läuft weiter, nachdem das Kartenfenster zu ist, legt
  jede Aufnahme auf beiden angeschlossenen Zielen ab, prüft jedes einzeln nach
  und zeigt den geprüften Medienplan ohne Formatierfreigabe an,
* ein Drehtag bekommt Datum und Ordner von der Karte und landet auf beiden
  Zielen,
* Urheber, Stichwörter und das GPS-Häkchen überleben einen Neustart,
* der Schalter für die Darstellung stellt auf Hell und Dunkel um und merkt sich
  die Wahl,
* die Liste „Erste Schritte" steht auf der Startseite und hakt sich durch die
  Arbeit selbst ab,
* ein Update wird gesucht, geladen und geprüft, aber nicht installiert, solange
  eine Sicherung läuft,
* bei 1240, 900 und 620 px Fensterbreite scrollt die Seite nicht seitlich.

Dabei entstehen die Screenshots in `docs/screenshots/`. Der Lauf endet mit
Code 1, sobald eine Prüfung fehlschlägt — er taugt also für CI.

### Aufbau

```
src/core/       Plattformunabhängige Logik, ohne Electron-Abhängigkeit
  vorlagen.js     das Vorlagenmodell und der Ordnerbau (rein funktional);
                  hier stehen auch die fünf mitgelieferten Vorlagen
  vorlagenStore.js  eigene Vorlagen im Benutzerdatenordner
  structure.js    die Sola-Sicht darauf (SOLAS, BEREICHE, buildPlan)
  createStructure.js  legt die berechnete Ordnerliste auf der Platte an
  sortieren.js    die vier Aufgaben: Fotos, Dokumente, Duplikate, Aufräumen
  sachgruppen.js  Stichwortlisten, nach denen Dokumente zugeordnet werden
  einstellungen.js  gemerkte Ordner, Optionen, Sachgruppen und Kameras
  kameras.js      Seriennummer -> Person und Uhrzeit-Versatz
  metadaten.js    schreibt Urheber, Rechte und Stichwörter in die Kopien
  mitgeliefert.js findet das mitgelieferte ExifTool (gepackt und in Entwicklung)
  werkzeuge.js    Stand der Hilfsprogramme für die Oberfläche
  exif.js         ExifTool-Anbindung (Lesen der Metadaten)
  devices.js      erkennt Wechseldatenträger (Kamera/SD über DCIM) und listet
                  alle eingehängten Laufwerke mit freiem Platz
  ziele.js        Sicherungsziele: Name, Rolle, Stand, Zwei-Kopien-Regel
  auftraege.js    Warteschlange der Sicherungsaufträge und der Satz am Ende
  drehtag.js      Drehtag eines Kunden: Vorschläge, Datum, Ordner, Baumvorschau
  importPlan.js   ordnet Dateien anhand ihres Datums einem Zielschema zu
  dateien.js      vergleicht und verschiebt Dateien, für Import und Einsortieren
  importRun.js    sammelt Medien, vergleicht (FreeFileSync-Art), setzt um
  update.js       Updates suchen, laden, prüfen
  lightroom.js    Preset-Pfade je Plattform, Kopieren und Anpassen
  presetStore.js  führt mitgelieferte und eigene Vorgaben zusammen
  config.js       JSON- und CSV-Format (Letzteres kompatibel zum Original)
  dates.js        Tagesberechnung, Jahresermittlung
  validate.js     Namensprüfung und Absicherung der Ordnernamen
src/main/       Electron-Hauptprozess: Fenster, Menü, Dialoge, IPC
  tray.js         das Symbol in der Menüleiste mit Stand und Kurzwegen
  wache.js        sieht im Takt nach, ob eine Karte gesteckt wurde
src/renderer/   Oberfläche (HTML/CSS/JS, ohne Node-Zugriff)
scripts/smoke.js    Headless-Durchlauf, erzeugt zugleich die Screenshots
scripts/logo.js     erzeugt Signet und Tray-Symbole aus der Logo-Geometrie (App-Icon: larszu/lz-icons)
scripts/after-pack.js   prüft ExifTool im Paket und signiert die macOS-App ad hoc
resources/presets/  Die mitgelieferten Lightroom-Vorlagen
resources/EXIFTOOL-LIZENZ.txt   Lizenzhinweis für das mitgelieferte ExifTool
```

`vorlagen.js` ist bewusst rein funktional: Die Vorschau in der Oberfläche und
das tatsächliche Anlegen benutzen dieselbe Liste, sie können also nicht
auseinanderlaufen. Getestet wird gegen diese Liste und gegen einen echten
Anlagevorgang in einem temporären Ordner.

Wer die Struktur ändern will, tut das **in der App** unter *Vorlage
bearbeiten* — nicht im Quelltext. Die mitgelieferten Vorlagen stehen als Daten
am Kopf von `src/core/vorlagen.js`.

## Lizenz

MIT — siehe [LICENSE](LICENSE). Ursprüngliches Werk und Lightroom-Vorgaben:
Thorben Renfordt.
