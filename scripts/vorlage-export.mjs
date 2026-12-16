// Schreibt vorlagen/projekt.json: die fertige Ordnerliste der Vorlage "projekt"
// relativ zur Wurzel (alle Bereiche aktiv, keine Personen). Wird von
// lzm-operations (/projekt im Assistenten) vendort.
// Aufruf: node scripts/vorlage-export.mjs [--check]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { eingebauteVorlage, leereConfig, baueOrdner } = require('../src/core/vorlagen.js');

export function erzeuge() {
  const vorlage = eingebauteVorlage('projekt');
  const config = leereConfig(vorlage);
  config.name = 'NAME';
  config.jahr = '2000';
  config.projekt.aktiv = true;
  for (const b of vorlage.bereiche) config.projekt.bereiche[b.key] = true;
  const { ordner, wurzel, warnungen } = baueOrdner(vorlage, config, { jahr: '2000', projektnummer: 'P0000-000' });
  if (!wurzel || warnungen.length) throw new Error(`Vorlage nicht exportierbar: ${warnungen.join('; ')}`);
  const relativ = ordner.filter((o) => o !== wurzel).map((o) => o.slice(wurzel.length + 1));
  return JSON.stringify(
    {
      vorlage: vorlage.id,
      name: vorlage.name,
      wurzelMuster: vorlage.wurzel,
      ordner: relativ,
    },
    null,
    2,
  ) + '\n';
}

const ziel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vorlagen', 'projekt.json');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const soll = erzeuge();
  if (process.argv.includes('--check')) {
    const ist = fs.existsSync(ziel) ? fs.readFileSync(ziel, 'utf8') : '';
    if (ist !== soll) {
      console.error('vorlagen/projekt.json ist veraltet: npm run vorlage:export');
      process.exit(1);
    }
    console.log('vorlagen/projekt.json ist aktuell.');
  } else {
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, soll);
    console.log(`geschrieben: ${ziel}`);
  }
}
