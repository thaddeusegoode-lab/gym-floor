import { LIFTS, CORE, CORE_POOL } from './program.js';
import { orderedWeek } from './week.js';

// ---------------------------------------------------------------------------
// warmUrls: figure (assets/fig/*.webp) URLs worth warming into the service
// worker cache right after boot -- every lift figure used by this week's
// seven pairings, plus the whole CORE_POOL (any of which can show up in a
// session's rotating core card), deduped. Pure: takes the app's state and
// returns relative URLs, no DOM/fetch/cache access.
//
// Each figure contributes two URLs: the looping animation and its still
// first frame. The still is what `prefers-reduced-motion` and the figure's
// own Pause control swap to, and both have to work on a gym floor with no
// signal, so both get warmed.
// ---------------------------------------------------------------------------
export function warmUrls(state) {
  const figureIds = new Set();

  for (const { pairing } of orderedWeek(state.week.slots)) {
    if (!pairing) continue;
    for (const { exerciseId } of pairing.lifts) {
      const lift = LIFTS[exerciseId];
      if (lift && lift.figure) {
        figureIds.add(lift.figure);
      }
    }
  }

  for (const { exerciseId } of state.coach ? [] : CORE_POOL) {
    const core = CORE[exerciseId];
    if (core && core.figure) {
      figureIds.add(core.figure);
    }
  }

  // Stills first: they are small, and any picture beats none if the signal
  // goes before the animations are in.
  const ids = [...figureIds];
  return [
    ...ids.map((id) => `./assets/fig/${id}-still.webp`),
    ...ids.map((id) => `./assets/fig/${id}.webp`),
  ];
}
