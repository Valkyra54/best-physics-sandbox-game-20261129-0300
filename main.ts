// TUMBLEWORKS — main.ts
// The entrypoint (Node 22, standard library only). It hands the game in:
// copies game/ and screenshots/ from beside this file into the output
// directory and writes dossier.json there with the kit's vendored library.
// The output directory is MAKEFUN_OUTPUT_DIR, or /output in the grader.
// Run it twice and the output must be byte-identical.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (kit gate.json): only text_max_bytes shapes the
// dossier's bytes; the rest refuse an entry the scorer would refuse — more
// than 4 screenshots or one over 256 KiB, more than 993 entries in game/,
// more than 48 MiB of game files, or a game path over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countEntries(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    n++;
    if (e.isDirectory()) n += countEntries(join(dir, e.name));
  }
  return n;
}

function totalBytes(dir: string): number {
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) total += totalBytes(p);
    else if (e.isFile()) total += statSync(p).size;
  }
  return total;
}

function shotNames(): string[] {
  return readdirSync(join(out, 'screenshots'))
    .filter((n) => !n.startsWith('.'))
    .sort();
}

mkdirSync(out, { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

let dossier: Uint8Array;
try {
  dossier = buildDossier(out, caps);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
writeFileSync(join(out, 'dossier.json'), dossier);

console.log(
  `tumbleworks: game/ ${countEntries(join(out, 'game'))} entries, ${totalBytes(join(out, 'game'))} bytes; ` +
  `screenshots/ ${shotNames().join(', ')}; dossier.json ${dossier.length} bytes`,
);
