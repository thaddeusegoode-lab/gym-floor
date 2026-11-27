export const PCT = {
  5: 0.85,
  8: 0.75,
  10: 0.70,
  12: 0.65,
  15: 0.60,
};

export function roundStep(lb, step) {
  return Math.round(lb / step) * step;
}

export function workingWeight({ max, reps, step, adjust = 0, min = step }) {
  if (!(reps in PCT)) {
    throw new Error(`Unknown rep target: ${reps}`);
  }

  const weight = roundStep(max * PCT[reps], step);
  const adjusted = weight + adjust;
  return Math.max(adjusted, min);
}

export function epley(weight, reps, step) {
  if (reps === 1) {
    return roundStep(weight, step);
  }
  return Math.round(weight * (1 + reps / 30) / step) * step;
}
