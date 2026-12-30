import { PAIRINGS, PAIRING_IDS } from './program.js';

// ---------------------------------------------------------------------------
// weekKey: ISO-8601 week number (Monday start) in LOCAL time, formatted
// 'YYYY-Www'. Built entirely from local getters (getFullYear/getMonth/
// getDate) so it never drifts across a UTC offset. Uses the standard ISO
// week-year rule: the week containing the year's first Thursday is week 1,
// so late-December dates can belong to week 1 of the following year.
// ---------------------------------------------------------------------------
export function weekKey(date) {
  // Work with a local-midnight date object so day-of-week math below
  // never touches time-of-day.
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  // ISO day-of-week: Monday = 1 ... Sunday = 7.
  const isoDay = local.getDay() === 0 ? 7 : local.getDay();

  // Shift to the Thursday of this ISO week; the calendar year that
  // Thursday falls in is the ISO week-year.
  const thursday = new Date(local.getFullYear(), local.getMonth(), local.getDate() - isoDay + 4);
  const isoYear = thursday.getFullYear();

  // Week 1's Thursday is the first Thursday of isoYear. Count whole weeks
  // between that Thursday and this one.
  const jan4 = new Date(isoYear, 0, 4);
  const jan4IsoDay = jan4.getDay() === 0 ? 7 : jan4.getDay();
  const week1Thursday = new Date(isoYear, 0, 4 - jan4IsoDay + 4);

  const diffDays = Math.round((thursday - week1Thursday) / 86400000);
  const week = 1 + Math.round(diffDays / 7);

  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// ensureWeek: if the week has rolled over, start a fresh one (null every
// doneSessionId) under the new key; otherwise return state unchanged
// (same reference). `live` is carried through untouched either way.
// ---------------------------------------------------------------------------
export function ensureWeek(state, now) {
  // A coach's week lasts until the next one is sent, not until Monday.
  if (state.coach) {
    return state;
  }
  const key = weekKey(now);
  if (state.week.key === key) {
    return state;
  }
  return {
    ...state,
    week: {
      ...state.week,
      key,
      slots: state.week.slots.map((slot) => ({ ...slot, doneSessionId: null })),
    },
  };
}

// ---------------------------------------------------------------------------
// pairingFor: the PAIRINGS entry for an id, or a placeholder for an id this
// build does not know (imported data, or a slot written by a newer build).
// Rendering a `?` beats throwing on every boot -- `migrate` repairs stored
// slots, but nothing repairs a session record's pairingId.
// ---------------------------------------------------------------------------
export function pairingFor(pairingId) {
  return (
    PAIRINGS.find((p) => p.id === pairingId) || { id: pairingId, groups: ['?', '?'], lifts: [] }
  );
}

export const pairingLabel = (pairing) => pairing.groups.join(' + ');

// ---------------------------------------------------------------------------
// orderedWeek: rec slots first (in original relative order), then extra
// slots (in original relative order), numbered 1-based.
// ---------------------------------------------------------------------------
export function orderedWeek(slots) {
  const withIndex = slots.map((slot, slotIndex) => ({ slot, slotIndex }));
  const rec = withIndex.filter(({ slot }) => slot.tier === 'rec');
  const extra = withIndex.filter(({ slot }) => slot.tier !== 'rec');

  return [...rec, ...extra].map(({ slot, slotIndex }, i) => ({
    n: i + 1,
    slotIndex,
    pairingId: slot.pairingId,
    tier: slot.tier,
    done: Boolean(slot.doneSessionId),
    pairing: pairingFor(slot.pairingId),
  }));
}

// ---------------------------------------------------------------------------
// nextUp: slotIndex of the first rec slot not done, else the first extra
// slot not done, else null.
// ---------------------------------------------------------------------------
export function nextUp(slots) {
  const recIndex = slots.findIndex((slot) => slot.tier === 'rec' && !slot.doneSessionId);
  if (recIndex !== -1) {
    return recIndex;
  }
  const extraIndex = slots.findIndex((slot) => slot.tier !== 'rec' && !slot.doneSessionId);
  if (extraIndex !== -1) {
    return extraIndex;
  }
  return null;
}

// ---------------------------------------------------------------------------
// setTier / setPairing: return a new state with one slot replaced.
// ---------------------------------------------------------------------------
export function setTier(state, slotIndex, tier) {
  return {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) => (i === slotIndex ? { ...slot, tier } : slot)),
    },
  };
}

export function setPairing(state, slotIndex, pairingId) {
  if (!PAIRING_IDS.includes(pairingId)) {
    throw new Error(`invalid pairingId: ${pairingId}`);
  }
  return {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) => (i === slotIndex ? { ...slot, pairingId } : slot)),
    },
  };
}

// ---------------------------------------------------------------------------
// summary: { done, total } counting only rec slots.
// ---------------------------------------------------------------------------
export function summary(slots) {
  const rec = slots.filter((slot) => slot.tier === 'rec');
  return {
    done: rec.filter((slot) => Boolean(slot.doneSessionId)).length,
    total: rec.length,
  };
}
