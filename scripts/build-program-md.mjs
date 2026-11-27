// Emits PROGRAM.md: a plain-English, one-section-per-pairing summary of the
// program data in src/program.js, for Henry to read once.
//
// Usage: node scripts/build-program-md.mjs
// Run from apps/workout/ (writes ./PROGRAM.md).

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PAIRINGS, LIFTS, CORE_POOL, CORE, CARDIO, DEFAULT_WEEK } from '../src/program.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

function liftLine(lift, { superset = false } = {}) {
  const def = LIFTS[lift.exerciseId];
  const tag = superset ? ' *(superset)*' : '';
  const perHand = def.perHand ? ' per hand' : '';
  return `- **${def.name}**${tag} — ${lift.sets} sets x ${lift.reps} reps (${def.equipment}, ${def.step} lb steps${perHand})`;
}

function pairingSection(pairing) {
  const [groupA, groupB] = pairing.groups;
  const [a0, a1, a2, b0, b1] = pairing.lifts;
  const lines = [
    `## ${groupA} + ${groupB}`,
    '',
    `${groupA}:`,
    liftLine(a0),
    liftLine(a1),
    liftLine(a2),
    '',
    `${groupB} (superset — alternate these two, no rest between them):`,
    liftLine(b0, { superset: true }),
    liftLine(b1, { superset: true }),
    '',
  ];
  return lines.join('\n');
}

function coreSection() {
  const lines = ['## Core', '', 'Pick any of these nine to fill out your core work:', ''];
  for (const entry of CORE_POOL) {
    const def = CORE[entry.exerciseId];
    const volume = 'seconds' in entry ? `${entry.seconds} seconds` : `${entry.reps} reps`;
    lines.push(`- **${def.name}** — ${entry.sets} sets x ${volume}`);
  }
  lines.push('');
  return lines.join('\n');
}

function cardioSection() {
  return [
    '## Cardio',
    '',
    `${CARDIO.minutes} minutes on any of: ${CARDIO.machines.join(', ')}.`,
    '',
  ].join('\n');
}

function defaultWeekSection() {
  const lines = ['## Default week', '', 'What shows up the first time you open the app:', ''];
  for (const [i, entry] of DEFAULT_WEEK.entries()) {
    const pairing = PAIRINGS.find((p) => p.id === entry.pairingId);
    const label = pairing.groups.join(' + ');
    const tier = entry.tier === 'rec' ? 'recommended' : 'extra';
    lines.push(`${i + 1}. ${label} (${tier})`);
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const sections = [
    '# Gym Floor Program',
    '',
    'Fifteen two-muscle-group workouts. Each has three lifts for the first',
    'group and two for the second; the second group\'s two lifts are a',
    'superset — go back and forth between them with no rest in between.',
    'Every workout also includes a core move and 20 minutes of cardio.',
    '',
    defaultWeekSection(),
    ...PAIRINGS.map(pairingSection),
    coreSection(),
    cardioSection(),
  ];

  await writeFile(path.join(root, 'PROGRAM.md'), sections.join('\n'));
  console.log('Wrote PROGRAM.md');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
