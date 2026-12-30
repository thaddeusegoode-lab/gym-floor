// Program data for Henry's Gym Floor routine.
//
// Equipment available: barbells, dumbbells (5-120 lb), cables, selectorized
// (leverage) machines, a Smith machine, a plate-loaded leg press, and a
// plate-loaded hack squat. No pull-up bar or dip station is assumed.
//
// Every lift's starting weight is an estimate off one of two anchors:
// barbell-bench-press or barbell-back-squat (the two lifts Henry already
// knows his numbers for: bench ~205, squat ~225). Ratios below are rough,
// gym-floor rules of thumb, not lab data -- they only need to be close
// enough to pick a sane starting weight; `nudgeMax` (Task 4) handles the
// rest. As a rule I anchored all upper-body pushing/pulling isolation and
// compound work to the bench press, and all lower-body and trunk work to
// the back squat, since those are the two lifts most mechanically related
// to the rest of each category.

export const PROGRAM_VERSION = 1;

// ---------------------------------------------------------------------------
// LIFTS: every weighted exercise referenced by a pairing. Keyed by our own
// kebab-case slug. `figure` is an id into assets/fig/<figure>.webp and
// assets/exercises.json (both populated by scripts/fetch-figures.mjs from
// the upstream AbanoubAmir/open-exercise-figures dataset).
//
// `min` is the lightest weight the equipment can actually be loaded to at
// LA Fitness, by equipment type -- a percentage of a small estimated max
// would otherwise prescribe a weight that does not exist (the spec's
// anti-goal: "A prescribed weight the gym's equipment cannot actually
// load"). Every `min` is at least the lift's `step`, so a nudge can never
// land below it either.
//
//   barbell               45  olympic bar, empty
//   smith machine         15  counterbalanced carriage, empty
//   ez bar                20  curl bar, empty
//   dumbbell               5  lightest pair on the rack (per hand)
//   cable                 10  lightest plate on the stack
//   selectorized machine  10  lightest plate on the stack
//   leg press             45  plate-loaded sled: one 45 is the floor
//   hack squat            45  plate-loaded sled: one 45 is the floor
// ---------------------------------------------------------------------------
export const LIFTS = {
  // --- Anchors ---------------------------------------------------------
  'barbell-bench-press': {
    name: 'Barbell Bench Press',
    group: 'Chest',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0025',
    estimate: { base: null, ratio: 1 },
  },
  'barbell-back-squat': {
    name: 'Barbell Back Squat',
    group: 'Quads',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0043',
    estimate: { base: null, ratio: 1 },
  },

  // --- Chest -------------------------------------------------------------
  'dumbbell-incline-bench-press': {
    name: 'Dumbbell Incline Bench Press',
    group: 'Chest',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0314',
    // Spec example: incline dumbbell per hand runs about 0.38x bench.
    estimate: { base: 'barbell-bench-press', ratio: 0.38 },
  },
  'cable-chest-fly': {
    name: 'Cable Chest Fly',
    group: 'Chest',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0227',
    // Single-joint fly on a cable stack; well under pressing loads.
    estimate: { base: 'barbell-bench-press', ratio: 0.3 },
  },
  'smith-machine-bench-press': {
    name: 'Smith Machine Bench Press',
    group: 'Chest',
    equipment: 'smith machine',
    step: 5,
    min: 15,
    perHand: false,
    figure: '0748',
    // Fixed bar path removes stabilizer demand but it's still a two-hand
    // bar press, so it stays close to free bench.
    estimate: { base: 'barbell-bench-press', ratio: 0.7 },
  },
  'dumbbell-flat-bench-press': {
    name: 'Dumbbell Flat Bench Press',
    group: 'Chest',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0289',
    // Flat angle favors pec major slightly more than incline, hence a
    // touch above the 0.38 incline-dumbbell ratio.
    estimate: { base: 'barbell-bench-press', ratio: 0.4 },
  },

  // --- Triceps -------------------------------------------------------------
  'cable-triceps-pushdown': {
    name: 'Cable Triceps Pushdown',
    group: 'Triceps',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0241',
    // Isolation pushdown; scales with overall pressing strength.
    estimate: { base: 'barbell-bench-press', ratio: 0.3 },
  },
  'barbell-skull-crusher': {
    name: 'Barbell Skull Crusher',
    group: 'Triceps',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0060',
    // Elbow-limited lying extension; lighter than the pushdown equivalent.
    estimate: { base: 'barbell-bench-press', ratio: 0.25 },
  },
  'dumbbell-overhead-triceps-extension': {
    name: 'Dumbbell Overhead Triceps Extension',
    group: 'Triceps',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: false, // dumbbell lifts are per hand unless one dumbbell is held two-handed
    figure: '0430',
    // Long lever arm overhead; single light dumbbell held two-handed.
    estimate: { base: 'barbell-bench-press', ratio: 0.18 },
  },

  // --- Back -------------------------------------------------------------
  'barbell-row': {
    name: 'Barbell Row',
    group: 'Back',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0027',
    // Spec example: barbell row runs about 0.75x bench.
    estimate: { base: 'barbell-bench-press', ratio: 0.75 },
  },
  'lat-pulldown': {
    name: 'Lat Pulldown',
    group: 'Back',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '2330',
    // Vertical pull on a cable stack, close to horizontal row strength.
    estimate: { base: 'barbell-bench-press', ratio: 0.7 },
  },
  'seated-cable-row': {
    name: 'Seated Cable Row',
    group: 'Back',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0861',
    // Seated row drops the bent-over stabilizer demand of a barbell row.
    estimate: { base: 'barbell-bench-press', ratio: 0.65 },
  },
  'dumbbell-row': {
    name: 'Dumbbell Row',
    group: 'Back',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0292',
    // Single-arm, supported row; per-hand load is naturally lighter than
    // a two-hand barbell row.
    estimate: { base: 'barbell-bench-press', ratio: 0.45 },
  },

  // --- Biceps -------------------------------------------------------------
  'dumbbell-biceps-curl': {
    name: 'Dumbbell Biceps Curl',
    group: 'Biceps',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0294',
    // Small isolation muscle; light per-hand load.
    estimate: { base: 'barbell-bench-press', ratio: 0.15 },
  },
  'ez-bar-biceps-curl': {
    name: 'EZ Bar Biceps Curl',
    group: 'Biceps',
    equipment: 'ez bar',
    step: 5,
    min: 20,
    perHand: false,
    figure: '0447',
    // Two-hand bar curl, roughly double the single-dumbbell load plus
    // bar leverage.
    estimate: { base: 'barbell-bench-press', ratio: 0.25 },
  },
  'cable-biceps-curl': {
    name: 'Cable Biceps Curl',
    group: 'Biceps',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0868',
    // Two-hand cable bar curl; similar load to EZ bar but constant
    // cable tension makes it feel harder at the same weight.
    estimate: { base: 'barbell-bench-press', ratio: 0.22 },
  },
  'dumbbell-hammer-curl': {
    name: 'Dumbbell Hammer Curl',
    group: 'Biceps',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    // Upstream figure 0313 (standing hammer curl) is a byte-identical
    // animation to 0294 (standard dumbbell curl), used elsewhere in this
    // same arms-calves pairing; 1678 (seated two-arm hammer curl) is a
    // distinct animation for the same movement.
    figure: '1678',
    // Neutral-grip curl, comparable load to the standard dumbbell curl.
    estimate: { base: 'barbell-bench-press', ratio: 0.15 },
  },

  // --- Quads -------------------------------------------------------------
  'hack-squat': {
    name: 'Hack Squat',
    group: 'Quads',
    equipment: 'hack squat',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0743',
    // Plate-loaded sled fixes the bar path and supports the back, so
    // lifters typically handle more than a free squat.
    estimate: { base: 'barbell-back-squat', ratio: 1.15 },
  },
  'leg-press': {
    name: 'Leg Press',
    group: 'Quads',
    equipment: 'leg press',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0739',
    // Spec example: leg press runs about 1.8x squat.
    estimate: { base: 'barbell-back-squat', ratio: 1.8 },
  },
  'leg-extension-machine': {
    name: 'Leg Extension Machine',
    group: 'Quads',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0585',
    // Single-joint knee extension, no hip drive; lighter relative load.
    estimate: { base: 'barbell-back-squat', ratio: 0.55 },
  },

  // --- Hamstrings -------------------------------------------------------------
  'romanian-deadlift': {
    name: 'Romanian Deadlift',
    group: 'Hamstrings',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '0085',
    // Spec example: Romanian deadlift runs about 0.90x squat.
    estimate: { base: 'barbell-back-squat', ratio: 0.9 },
  },
  'lying-leg-curl': {
    name: 'Lying Leg Curl Machine',
    group: 'Hamstrings',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0586',
    // Isolated hamstring curl, no hip-extension assistance.
    estimate: { base: 'barbell-back-squat', ratio: 0.35 },
  },
  'seated-leg-curl': {
    name: 'Seated Leg Curl Machine',
    group: 'Hamstrings',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0599',
    // Same isolation as the lying curl, different joint angle.
    estimate: { base: 'barbell-back-squat', ratio: 0.35 },
  },

  // --- Glutes -------------------------------------------------------------
  'barbell-glute-bridge': {
    name: 'Barbell Glute Bridge',
    group: 'Glutes',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: '1409',
    // Short range and strong hip-extension leverage let lifters load
    // this past their squat.
    estimate: { base: 'barbell-back-squat', ratio: 1.1 },
  },
  'cable-standing-hip-extension': {
    name: 'Cable Standing Hip Extension',
    group: 'Glutes',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0228',
    // Single-leg cable isolation, much lighter than a bilateral lift.
    estimate: { base: 'barbell-back-squat', ratio: 0.2 },
  },

  // --- Shoulders -------------------------------------------------------------
  'barbell-overhead-press': {
    name: 'Barbell Overhead Press',
    group: 'Shoulders',
    equipment: 'barbell',
    step: 5,
    min: 45,
    perHand: false,
    figure: 'pulse-0002',
    // Spec example: overhead press runs about 0.55x bench.
    estimate: { base: 'barbell-bench-press', ratio: 0.55 },
  },
  'dumbbell-lateral-raise': {
    name: 'Dumbbell Lateral Raise',
    group: 'Shoulders',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0334',
    // Light isolation raise with a long lever arm.
    estimate: { base: 'barbell-bench-press', ratio: 0.1 },
  },
  'cable-lateral-raise': {
    name: 'Cable Lateral Raise',
    group: 'Shoulders',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0178',
    // Same movement pattern on a cable; similarly light.
    estimate: { base: 'barbell-bench-press', ratio: 0.1 },
  },
  'machine-shoulder-press': {
    name: 'Machine Shoulder Press',
    group: 'Shoulders',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0603',
    // Seated, fixed-path press; a bit easier to load than a standing
    // barbell press but still a compound push.
    estimate: { base: 'barbell-bench-press', ratio: 0.45 },
  },

  // --- Rear Delts -------------------------------------------------------------
  'cable-rear-delt-fly': {
    name: 'Cable Rear Delt Fly',
    group: 'Rear Delts',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0154',
    estimate: { base: 'barbell-bench-press', ratio: 0.12 },
  },
  'dumbbell-rear-delt-fly': {
    name: 'Dumbbell Rear Delt Fly',
    group: 'Rear Delts',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0383',
    // Bent-over reverse fly; smallest lever/muscle of the shoulder lifts.
    estimate: { base: 'barbell-bench-press', ratio: 0.08 },
  },

  // --- Calves -------------------------------------------------------------
  'standing-calf-raise-machine': {
    name: 'Standing Calf Raise Machine',
    group: 'Calves',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0605',
    // Calves tolerate heavy relative loads thanks to short range and
    // strong tendon leverage.
    estimate: { base: 'barbell-back-squat', ratio: 0.55 },
  },
  'seated-calf-raise-machine': {
    name: 'Seated Calf Raise Machine',
    group: 'Calves',
    equipment: 'selectorized machine',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0594',
    // Seated angle isolates the soleus; generally lighter than standing.
    estimate: { base: 'barbell-back-squat', ratio: 0.4 },
  },

  // --- Core (weighted; these two live in LIFTS, not the bodyweight CORE map) ---
  'cable-crunch': {
    name: 'Cable Crunch',
    group: 'Core',
    equipment: 'cable',
    step: 10,
    min: 10,
    perHand: false,
    figure: '0175',
    // Loaded trunk flexion on a cable stack; moderate relative load.
    estimate: { base: 'barbell-back-squat', ratio: 0.2 },
  },
  'dumbbell-side-bend': {
    name: 'Dumbbell Side Bend',
    group: 'Core',
    equipment: 'dumbbell',
    step: 5,
    min: 5,
    perHand: true,
    figure: '0407',
    // Single dumbbell held to the side; light oblique-isolation load.
    estimate: { base: 'barbell-back-squat', ratio: 0.08 },
  },
};

// ---------------------------------------------------------------------------
// CORE: bodyweight-only core pool. Separate from LIFTS -- no max, no step.
// ---------------------------------------------------------------------------
export const CORE = {
  plank: { name: 'Plank', group: 'core', figure: 'pulse-0003' },
  'side-plank': { name: 'Side Plank', group: 'core', figure: '0705' },
  'mountain-climbers': { name: 'Mountain Climbers', group: 'core', figure: '0630' },
  'bicycle-crunch': { name: 'Bicycle Crunch', group: 'core', figure: '0003' },
  'russian-twist': { name: 'Russian Twist', group: 'core', figure: '0687' },
  'hanging-leg-raise': { name: 'Hanging Leg Raise', group: 'core', figure: '0472' },
  'reverse-crunch': { name: 'Reverse Crunch', group: 'core', figure: '0872' },
  'dead-bug': { name: 'Dead Bug', group: 'core', figure: '0276' },
  crunch: { name: 'Crunch', group: 'core', figure: '0274' },
};

export const CORE_POOL = [
  { exerciseId: 'plank', sets: 3, seconds: 45 },
  { exerciseId: 'side-plank', sets: 3, seconds: 30 },
  { exerciseId: 'mountain-climbers', sets: 3, seconds: 30 },
  { exerciseId: 'bicycle-crunch', sets: 3, reps: 15 },
  { exerciseId: 'russian-twist', sets: 3, reps: 15 },
  { exerciseId: 'hanging-leg-raise', sets: 3, reps: 12 },
  { exerciseId: 'reverse-crunch', sets: 3, reps: 15 },
  { exerciseId: 'dead-bug', sets: 3, reps: 10 },
  { exerciseId: 'crunch', sets: 3, reps: 15 },
];

export const CARDIO = {
  minutes: 20,
  machines: ['treadmill', 'bike', 'elliptical', 'stairs'],
};

// ---------------------------------------------------------------------------
// PAIRINGS: the 15 picker tiles, in mockup order. Each has 3 lifts for the
// first muscle group and 2 for the second; the last two (lifts[3], lifts[4])
// are the second group's lifts, done as a superset.
// ---------------------------------------------------------------------------
export const PAIRINGS = [
  {
    id: 'chest-triceps',
    groups: ['Chest', 'Triceps'],
    lifts: [
      { exerciseId: 'barbell-bench-press', sets: 4, reps: 5 },
      { exerciseId: 'dumbbell-incline-bench-press', sets: 3, reps: 10 },
      { exerciseId: 'cable-chest-fly', sets: 3, reps: 12 },
      { exerciseId: 'cable-triceps-pushdown', sets: 3, reps: 10 },
      { exerciseId: 'barbell-skull-crusher', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'back-biceps',
    groups: ['Back', 'Biceps'],
    lifts: [
      { exerciseId: 'barbell-row', sets: 4, reps: 5 },
      { exerciseId: 'lat-pulldown', sets: 3, reps: 10 },
      { exerciseId: 'seated-cable-row', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-biceps-curl', sets: 3, reps: 10 },
      { exerciseId: 'ez-bar-biceps-curl', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'quads-shoulders',
    groups: ['Quads', 'Shoulders'],
    lifts: [
      { exerciseId: 'barbell-back-squat', sets: 4, reps: 5 },
      { exerciseId: 'hack-squat', sets: 3, reps: 10 },
      { exerciseId: 'leg-press', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-lateral-raise', sets: 3, reps: 10 },
      { exerciseId: 'cable-lateral-raise', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'hamstrings-glutes',
    groups: ['Hamstrings', 'Glutes'],
    lifts: [
      { exerciseId: 'romanian-deadlift', sets: 4, reps: 5 },
      { exerciseId: 'lying-leg-curl', sets: 3, reps: 10 },
      { exerciseId: 'seated-leg-curl', sets: 3, reps: 12 },
      { exerciseId: 'barbell-glute-bridge', sets: 3, reps: 10 },
      { exerciseId: 'cable-standing-hip-extension', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'chest-back',
    groups: ['Chest', 'Back'],
    lifts: [
      { exerciseId: 'barbell-bench-press', sets: 4, reps: 8 },
      { exerciseId: 'smith-machine-bench-press', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-flat-bench-press', sets: 3, reps: 12 },
      { exerciseId: 'lat-pulldown', sets: 3, reps: 10 },
      { exerciseId: 'seated-cable-row', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'shoulders-triceps',
    groups: ['Shoulders', 'Triceps'],
    lifts: [
      { exerciseId: 'barbell-overhead-press', sets: 4, reps: 5 },
      { exerciseId: 'dumbbell-lateral-raise', sets: 3, reps: 10 },
      { exerciseId: 'cable-lateral-raise', sets: 3, reps: 12 },
      { exerciseId: 'barbell-skull-crusher', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-overhead-triceps-extension', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'quads-calves',
    groups: ['Quads', 'Calves'],
    lifts: [
      { exerciseId: 'barbell-back-squat', sets: 4, reps: 8 },
      { exerciseId: 'leg-press', sets: 3, reps: 10 },
      { exerciseId: 'leg-extension-machine', sets: 3, reps: 12 },
      { exerciseId: 'standing-calf-raise-machine', sets: 3, reps: 10 },
      { exerciseId: 'seated-calf-raise-machine', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'back-rear-delts',
    groups: ['Back', 'Rear Delts'],
    lifts: [
      { exerciseId: 'barbell-row', sets: 4, reps: 8 },
      { exerciseId: 'lat-pulldown', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-row', sets: 3, reps: 10 },
      { exerciseId: 'cable-rear-delt-fly', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-rear-delt-fly', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'chest-biceps',
    groups: ['Chest', 'Biceps'],
    lifts: [
      { exerciseId: 'barbell-bench-press', sets: 4, reps: 5 },
      { exerciseId: 'dumbbell-incline-bench-press', sets: 3, reps: 12 },
      { exerciseId: 'smith-machine-bench-press', sets: 3, reps: 10 },
      { exerciseId: 'ez-bar-biceps-curl', sets: 3, reps: 10 },
      { exerciseId: 'cable-biceps-curl', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'hamstrings-core',
    groups: ['Hamstrings', 'Core'],
    lifts: [
      { exerciseId: 'romanian-deadlift', sets: 4, reps: 8 },
      { exerciseId: 'lying-leg-curl', sets: 3, reps: 12 },
      { exerciseId: 'seated-leg-curl', sets: 3, reps: 10 },
      { exerciseId: 'cable-crunch', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-side-bend', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'shoulders-biceps',
    groups: ['Shoulders', 'Biceps'],
    lifts: [
      { exerciseId: 'barbell-overhead-press', sets: 4, reps: 8 },
      { exerciseId: 'machine-shoulder-press', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-lateral-raise', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-biceps-curl', sets: 3, reps: 12 },
      { exerciseId: 'cable-biceps-curl', sets: 3, reps: 10 },
    ],
  },
  {
    id: 'quads-hamstrings',
    groups: ['Quads', 'Hamstrings'],
    lifts: [
      { exerciseId: 'barbell-back-squat', sets: 4, reps: 5 },
      { exerciseId: 'hack-squat', sets: 3, reps: 12 },
      { exerciseId: 'leg-extension-machine', sets: 3, reps: 10 },
      { exerciseId: 'lying-leg-curl', sets: 3, reps: 10 },
      { exerciseId: 'seated-leg-curl', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'back-triceps',
    groups: ['Back', 'Triceps'],
    lifts: [
      { exerciseId: 'barbell-row', sets: 4, reps: 5 },
      { exerciseId: 'seated-cable-row', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-row', sets: 3, reps: 12 },
      { exerciseId: 'cable-triceps-pushdown', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-overhead-triceps-extension', sets: 3, reps: 10 },
    ],
  },
  {
    id: 'chest-shoulders',
    groups: ['Chest', 'Shoulders'],
    lifts: [
      { exerciseId: 'barbell-bench-press', sets: 4, reps: 8 },
      { exerciseId: 'cable-chest-fly', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-flat-bench-press', sets: 3, reps: 12 },
      { exerciseId: 'cable-lateral-raise', sets: 3, reps: 10 },
      { exerciseId: 'machine-shoulder-press', sets: 3, reps: 12 },
    ],
  },
  {
    id: 'arms-calves',
    groups: ['Arms', 'Calves'],
    lifts: [
      // Arms: split biceps and triceps across the first group's 3 lifts.
      { exerciseId: 'cable-triceps-pushdown', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell-overhead-triceps-extension', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell-hammer-curl', sets: 3, reps: 10 },
      { exerciseId: 'seated-calf-raise-machine', sets: 3, reps: 10 },
      { exerciseId: 'standing-calf-raise-machine', sets: 3, reps: 12 },
    ],
  },
];

export const PAIRING_IDS = PAIRINGS.map((pairing) => pairing.id);

// ---------------------------------------------------------------------------
// DEFAULT_WEEK: the 7-day week shown on first run (mockup v4).
// ---------------------------------------------------------------------------
export const DEFAULT_WEEK = [
  { pairingId: 'back-biceps', tier: 'rec' },
  { pairingId: 'quads-calves', tier: 'rec' },
  { pairingId: 'hamstrings-glutes', tier: 'rec' },
  { pairingId: 'chest-triceps', tier: 'rec' },
  { pairingId: 'shoulders-triceps', tier: 'extra' },
  { pairingId: 'chest-back', tier: 'extra' },
  { pairingId: 'quads-shoulders', tier: 'extra' },
];

/**
 * Adds a coach's exercises and workouts to the program (coached mode only;
 * see src/coach/plan.js). Everything that looks a lift or a workout up by id
 * then works on them unchanged.
 */
export function registerProgram({ lifts, pairings }) {
  Object.assign(LIFTS, lifts);
  for (const pairing of pairings) {
    const at = PAIRINGS.findIndex((p) => p.id === pairing.id);
    if (at === -1) {
      PAIRINGS.push(pairing);
      PAIRING_IDS.push(pairing.id);
    } else {
      PAIRINGS[at] = pairing;
    }
  }
}
