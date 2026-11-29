import { LIFTS, CORE, CORE_POOL } from './program.js';
import { orderedWeek } from './week.js';

// ---------------------------------------------------------------------------
// warmUrls: figure (assets/fig/*.webp) URLs worth warming into the service
// worker cache right after boot -- every lift figure used by this week's
// seven pairings, plus the whole CORE_POOL (any of which can show up in a
// session's rotating core card), deduped. Pure: takes the app's state and
// returns relative URLs, no DOM/fetch/cache access.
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

  for (const { exerciseId } of CORE_POOL) {
    const core = CORE[exerciseId];
    if (core && core.figure) {
      figureIds.add(core.figure);
    }
  }

  return [...figureIds].map((id) => `./assets/fig/${id}.webp`);
}
