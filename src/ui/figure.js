// Exercise figure (animated-still image) + "how to do it" markup, shared by
// lift, superset, and (once Task 11 lands) cardio/core cards.

import { h, raw } from './dom.js';
import { LIFTS, CORE } from '../program.js';

// ---------------------------------------------------------------------------
// lastTwoWords: pill labels need to be short ("A Standing Fly" rather than
// "A Cable Standing Fly") without losing the part of the name that actually
// distinguishes the exercise. The last two words of the exercise name do
// that for every name in program.js.
// ---------------------------------------------------------------------------
function lastTwoWords(name) {
  const words = String(name).trim().split(/\s+/);
  return words.slice(-2).join(' ');
}

/**
 * The figure image itself. Every figure ships twice: the looping animation
 * and a still first frame (`scripts/make-stills.mjs`).
 *
 * The looping mannequin is the largest moving thing in the app, so the
 * animation is served through a `<picture>` whose first source is the still
 * under `prefers-reduced-motion: reduce` -- CSS cannot stop an animated
 * WebP, only a different source can. `paused` serves the still outright,
 * which is what makes the figure's own Pause control true rather than a
 * scrim drawn over an animation that never stopped.
 *
 * @param {string} figureId - id into assets/fig/<figureId>.webp
 * @param {string} alt - img alt text
 * @param {object} [opts]
 * @param {boolean} [opts.paused]
 * @returns {string}
 */
export function figureImgHtml(figureId, alt, { paused = false } = {}) {
  const still = `./assets/fig/${figureId}-still.webp`;
  if (paused) {
    return h`<img src="${still}" alt="${alt}">`;
  }
  // The still sits behind the animation, so a slow download shows a picture
  // rather than an empty well.
  return h`<picture><source media="(prefers-reduced-motion: reduce)" srcset="${still}"><img src="./assets/fig/${figureId}.webp" alt="${alt}" style="background-image:url(${still})"></picture>`;
}

/**
 * Renders the figure block: the exercise animation, an optional A/B pill
 * (superset cards), and a "Paused" overlay. The block is a real
 * `<button aria-pressed>` -- it is the session's pause control, and as a
 * `<div>` with a click handler it existed for pointers only.
 *
 * @param {object} opts
 * @param {string} opts.figureId - id into assets/fig/<figureId>.webp
 * @param {string} [opts.alt] - img alt text
 * @param {{a: string, b: string, active: 'a'|'b'}|null} [opts.pill] - full
 *   exercise names for the A/B halves of a superset, and which is active.
 *   Labels are shortened to the exercise's last two words.
 * @param {boolean} [opts.paused]
 * @returns {string}
 */
export function renderFigure({ figureId, alt = '', pill = null, paused = false }) {
  // An exercise a coach typed in has no animation.
  if (!figureId) {
    return '';
  }
  let pillHtml = '';
  if (pill) {
    const aAttr = pill.active === 'a' ? ' class="on"' : '';
    const bAttr = pill.active === 'b' ? ' class="on"' : '';
    pillHtml = h`<div class="pill"><span${raw(aAttr)}>A ${lastTwoWords(pill.a)}</span><span${raw(bAttr)}>B ${lastTwoWords(pill.b)}</span></div>`;
  }
  const pausedHtml = paused ? h`<div class="paused">Paused</div>` : '';
  const img = figureImgHtml(figureId, alt, { paused });

  return h`<button type="button" class="figure" aria-pressed="${paused ? 'true' : 'false'}" aria-label="Pause animation">${raw(pillHtml)}${raw(img)}${raw(pausedHtml)}</button>`;
}

// Finding 37: the disclosure marker was a literal " +" / " \u2212" appended to
// the summary text, so at arm's length it read as part of the sentence --
// "How to do it +" looks like a typo. A drawn chevron, rotated when open.
const CHEVRON =
  '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

function figureIdFor(slug) {
  if (LIFTS[slug]) return LIFTS[slug].figure;
  if (CORE[slug]) return CORE[slug].figure;
  return null;
}

/**
 * Renders the "How to do it" details block for an exercise. Looks the
 * exercise's description/instructions up in `exercises` (state.ui.exercises,
 * keyed by figure id) by way of the lift/core's own figure id. If the data
 * isn't loaded yet (or doesn't have this exercise), shows a loading message
 * instead of throwing.
 *
 * @param {string} slug - lift/core slug (key into LIFTS or CORE)
 * @param {object|undefined} exercises - state.ui.exercises
 * @returns {string}
 */
export function renderHowTo(slug, exercises) {
  const figureId = figureIdFor(slug);
  if (!figureId) {
    return '';
  }
  const entry = exercises ? exercises[figureId] : undefined;

  let body;
  if (!entry) {
    body = h`<p class="muted">Loading&hellip;</p>`;
  } else {
    const steps = (entry.instructions || []).map((step) => h`<li>${step}</li>`).join('');
    body = h`<p>${entry.description}</p><ol>${raw(steps)}</ol>`;
  }

  return h`<details class="howto"><summary>How to do it${raw(CHEVRON)}</summary><div class="howto-body">${raw(body)}</div></details>`;
}
