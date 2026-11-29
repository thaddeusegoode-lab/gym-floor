// Extracts a still first frame from every figure animation in
// ./assets/fig/<id>.webp, writing ./assets/fig/<id>-still.webp.
//
// Usage: node scripts/make-stills.mjs   (run from apps/workout/)
// Requires `webpmux` on PATH (libwebp: `brew install webp`).
//
// Why: the looping mannequin is the largest moving thing in the app. Under
// `prefers-reduced-motion: reduce` the figure's <picture> serves the still
// instead, and tapping the figure's Pause control swaps to it too -- so
// "Paused" actually stops the motion rather than drawing a scrim over a
// still-looping animation. Frame 1 of every upstream animation is a full
// keyframe, so this is a byte-level extraction, not a re-encode.

import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const figDir = path.join(__dirname, '..', 'assets', 'fig');

export const STILL_SUFFIX = '-still';

function main() {
  const sources = readdirSync(figDir)
    .filter((name) => name.endsWith('.webp') && !name.endsWith(`${STILL_SUFFIX}.webp`))
    .sort();

  if (sources.length === 0) {
    throw new Error(`no figure animations in ${figDir} -- run fetch-figures.mjs first`);
  }

  let written = 0;
  for (const name of sources) {
    const id = name.replace(/\.webp$/, '');
    const input = path.join(figDir, name);
    const output = path.join(figDir, `${id}${STILL_SUFFIX}.webp`);
    execFileSync('webpmux', ['-get', 'frame', '1', input, '-o', output], { stdio: 'pipe' });
    const bytes = statSync(output).size;
    if (bytes === 0) {
      throw new Error(`webpmux produced an empty still for ${name}`);
    }
    written++;
  }

  console.log(`Wrote ${written} stills into assets/fig/ (<id>${STILL_SUFFIX}.webp).`);
}

main();
