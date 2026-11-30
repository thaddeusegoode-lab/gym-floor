---
name: Gym Floor
description: Dark-only phone web app for one lifter on the gym floor; read at arm's length, driven by one thumb.
colors:
  ground: "#11161C"
  surface: "#1B222B"
  surface-2: "#242C37"
  border: "#2E3742"
  border-strong: "#626C7A"
  text: "#F2EFE9"
  muted: "#9AA5B4"
  accent: "#C9454E"
  accent-soft: "#F0938E"
  accent-wash: "#3A2831"
  text-on-accent: "#FFFFFF"
  done: "#5CBE92"
  rest: "#E0B264"
typography:
  display: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "56px", fontWeight: 700, lineHeight: 1.1}
  hero: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "44px", fontWeight: 700, lineHeight: 1.05}
  headline: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "34px", fontWeight: 700, lineHeight: 1.05}
  title: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "22px", fontWeight: 700}
  body: {fontFamily: "Barlow, Helvetica Neue, Arial, sans-serif", fontSize: "17px", fontWeight: 400, lineHeight: 1.4}
  label: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "12px", fontWeight: 600, letterSpacing: "0.06em"}
rounded: {row: "10px", button: "12px", card: "14px", panel: "16px", pill: "20px", sheet: "24px"}
spacing: {xs: "4px", sm: "8px", md: "12px", gutter: "18px", lg: "24px"}
components:
  button-primary: {backgroundColor: "{colors.accent}", textColor: "{colors.text-on-accent}", rounded: "{rounded.button}", height: "64px", typography: "{typography.title}"}
  button-outline: {backgroundColor: "{colors.surface-2}", borderColor: "{colors.border-strong}", textColor: "{colors.text}", rounded: "{rounded.row}", height: "44px"}
  row: {backgroundColor: "{colors.surface}", textColor: "{colors.text}", rounded: "{rounded.row}", padding: "12px 14px"}
  chip-filter: {backgroundColor: "transparent", borderColor: "{colors.border-strong}", textColor: "{colors.muted}", rounded: "{rounded.pill}", height: "44px"}
  sheet: {backgroundColor: "{colors.surface}", textColor: "{colors.text}", rounded: "{rounded.sheet}", padding: "18px 18px 24px"}
---

# Design System: Gym Floor

## Overview

**Creative North Star: "The Gym Board."** A scoreboard bolted to a dark wall:
numbers readable at arm's length with sweat in your eyes, one lit button to hit,
nothing else asking for a decision. Dark only, full-bleed, no app chrome — the
phone screen *is* the app. Brand lives in the Condensed numerals and the single
red; no illustration, gradient or shadow appears anywhere in `app.css`.

**Key Characteristics:** dark-only · one 480px column · 44px floor / 64px primary · tabular numerals · flat · red reserved for the next action · looping mannequin figures, dimmed.

## Colors

A near-black blue-grey ground, two lifted surfaces, one warm off-white, three
semantic signals. No light theme exists and none is planned. Every colour in
`app.css` is a token: a test fails on a literal hex or `rgba()`.

### Primary

- **Signal Red** (`--accent` `#C9454E`) is a **fill-and-stroke token only**: the
  primary button, the active set's 3px left rule, the active mode segment's 2px
  underline, the trend line and its points. At 3.4–3.9:1 it clears the non-text
  bar and fails the text one, which is the point — it never colours a word.
- **Soft Red** (`--accent-soft` `#F0938E`, 7.1–8.0:1) carries every
  accent-coloured *word*: `Adjust`, `estimated · tap to set`, `+10 earned`,
  import errors, the active tab, and the focus ring.
- **On-accent** (`--text-on-accent` `#FFFFFF`, 4.7:1 on `--accent`) is the one
  label colour on any accent fill.
- **Wash** (`--accent-wash` `#3A2831`) is the earned chip's fill;
  `--accent-soft` on it reads 6.1:1.

### Secondary

- **Logged Green** (`--done` `#5CBE92`): a checked set's circle, Home's done
  tick on a card and on its row, the exercise strip's done check, and
  `--done-wash` (22%) behind the 500ms row flash.
- **Rest Amber** (`--rest` `#E0B264`): the rest bar's `m:ss rest`, over
  `--rest-wash` (22%) — 5.1:1 against its own fill.

### Neutral

- **Ground** (`#11161C`): the page, the top bar, both scroll strips'
  gutters, `theme-color`, and the PWA splash.
  **Surface** (`#1B222B`): rows, cards, tiles, wells, the
  sheet, the tab bar. **Surface-2** (`#242C37`): nested fills — a logged set, an
  outline control, the max preview, the selected chip or pill.
- **Bone** (`--text` `#F2EFE9`): all primary text, 15.8:1 on ground. **Slate**
  (`--muted` `#9AA5B4`, 7.3:1): secondary text, set labels, inactive controls.
- **Border** (`#2E3742`) is a decorative hairline only (a seam where two
  surfaces meet). **Border-strong** (`#626C7A`, 3.0–3.4:1) is the *only*
  boundary of an outline control, so it has to clear SC 1.4.11 — nothing else
  uses it.

Contrast is not a judgement call here: `test/tokens.test.js` computes every
text/background pair the app actually renders — including the translucent
washes, the plate over a figure, and the figure's own dimmed paper — straight
from `tokens.css`, and fails below its floor.

### Named Rules

**The One Voice Rule.** Red means *the thing to do next*; a screen showing red
twice has broken it. Home shows it once (Start/Resume) however many workouts
are in progress — the rest say `Resume` in `--muted`, because an in-progress
workout is a status and only one of them is the action. A session screen shows
red on the primary and on the active set's 3px rule — the same fact, stated at
two sizes; its `Finish workout` link is quiet. Edit week shows none.

**The Two-Token Red.** `--accent` is never a text colour and `--accent-soft` is
never a fill. One token cannot be both the quiet label colour and the 64px
shout.

**The No-Shadow Rule.** Depth is one tonal step plus a hairline. `box-shadow`
appears nowhere; do not introduce it.

## Typography

**Display:** Barlow Condensed 600/700 (fallback Arial Narrow), self-hosted
woff2, `font-display: swap`. **Body:** Barlow 400/500 (fallback Helvetica
Neue), same. Condensed carries every number and name; Barlow carries prose and
set values.

**Only the weights that are loaded.** Barlow ships 400 and 500 — a `--font-body`
rule asking for 600 renders synthetic bold, which is visibly muddier at 17px on
the number Henry reads mid-set. A test enforces it.

### Hierarchy

- **Display** (Condensed 700, 56px): the cardio countdown, the one-rep number.
- **Hero** (Condensed 700, 44px): the Done headline.
- **Headline** (Condensed 700, 34px, lh 1.05): a card's exercise name, Home's
  workout number, the redo-setup name, the trend's single value.
- **Title** (Condensed 700, 22px): screen titles, the superset's second name,
  a max value, the sheet title, Edit week's workout number.
- **Body** (Barlow 400, 17px, lh 1.4): prose, how-to steps, set chips (500).
- **Secondary** (Barlow 400, 14px): tags, last-time, links, outline controls.
- **Label** (Condensed 600, 12px, 0.04–0.06em, upper): section labels, the
  progress strip, Home's status line, the earned chip, `REMAINING`.

One `<h1>` per screen, named by that screen's subject (`This week`, the
exercise name, `Your maxes`). The sheet's title is the `<h2>` beneath it.

### Formatting

`155 lb × 8` (weight × reps) · `12 reps` / `30 s` (bodyweight) · `80 lb/hand` ·
`75%` · `1:30 rest` (`m:ss`, rounds up — a clock) · `47 min`, `1 h 8 min` (a
duration, `formatDuration`) · `Mon Nov 30` · `1,250 lb moved` ·
`WEEK 48 · 0 OF 4 RECOMMENDED`. Sections are uppercase labels, muscle groups
Title Case. Equipment and machines are stored lowercase and capitalised for
display by one shared helper (`src/ui/text.js`), so `Chest · Barbell` and
`Treadmill` agree. A counted noun agrees with its count: `1 set`, `2 sets`.

**One operator, one meaning.** `×` is weight × reps everywhere, so the max
sheet spells out `4 sets of 5 at 175 lb`. Sets and reps in prose: `"4 sets of 5"`; a logged set: `"175 lb × 5"`.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on `body` and
re-asserted on every value that ticks, so a weight never jitters on re-render.

## Layout

One column: `width:100%; max-width:480px; margin:0 auto`, an 18px gutter, 20px
top and `24px + env(safe-area-inset-bottom)` bottom — repeated on every screen
root; `body` carries all four `env(safe-area-inset-*)` paddings. There are **no
media queries**: the layout is fluid from 320px to 480px, then stops growing.
`#app > .screen-enter` is a full-height flex column, so a screen that wants to
centre itself (the Done card) can.

The tab bar is `fixed`, 56px, on every screen but `session` (`#app.has-tabs`
reserves `56px + safe-area + 24px`). The top bar is `sticky; top:0` wherever
there is a back control — session, Maxes' redo-setup, History's sub-modes. The
session's bar is full-bleed with its content held on the 480 column by padding;
the other two sit inside their screen's column. The session's exercise strip
uses that same full-bleed-plus-padding trick directly under the bar, so it
scrolls edge to edge while its first card starts on the gutter.

Rhythm: 8px between rows, 18px above a section label (4px for a
`.label--tight` one that opens a list), 10px between tiles.

### Gym-floor rules

One primary button per session screen, 64px, **at the bottom of the
screen** — `.card-primary`, a `position: sticky; bottom: 0` band on
`--ground` with one `--border` hairline above it and the safe area below,
carrying the primary and the card's one quiet link. It is the card's last
flow child, so it comes to rest at the end of the card and never
permanently covers anything; on a tabbed screen (Redo setup) it sits at
`calc(56px + env(safe-area-inset-bottom))` so the tab bar cannot cover it.
Before 1.2.1 the primary was at the bottom of the *document*: y 1007 on a
plain lift card in an 812px viewport, y 1237 on the superset, so every
card cost a ~260px scroll before the one button existed. Tap targets ≥44px.
No text inputs, confirm dialogs or dismissable toasts in a session. Wake
Lock held while `session` is current. Timers compute from timestamps, not
interval counts, and vibrate 200ms at zero.

### Starting weights (1.3.0)

Not a session screen, but it borrows the session's vocabulary rather than
inventing one: the same `.card-primary` sticky band carries its one
primary, `Set my weights`; the three stepper rows are the max sheet's own
`.stepper-row`/`.stepper-btn`; the three preset chips are the cardio card's
`.chip`/`.chip.on`, unselected transparent and muted, selected a tonal step
to `--surface-2` -- never the accent, which stays reserved for the
primary. `Fine-tune one by one` and `Skip for now` are quiet links below
the band, not inside it, since this screen owns two exits rather than one.
First run (`!state.setupDone`) shows no tab bar and no back control --
there is nothing yet to switch to or return from. Reopened later from
Maxes (`setupDone` true) it gets both: the tab bar, and a `‹ Maxes` top
bar matching the redo-setup flow's own.

### Resets (1.4.0)

Five screens, one control each (Session carries two). Home's `Reset week`
sits under the list, above `Week resets Monday.` -- hidden on a week
nothing has touched yet (no done slot, nothing in progress), since there
is nothing to discard. Edit week's `Reset to default week` sits under the
seven rows. Maxes' `Reset to starting weights` is danger-toned, sits at
the bottom of the list, and (once it fires) hands off to the Starting
weights screen the same way a fresh install does. Session's
`Restart exercise` (`Restart cardio` on the cardio card) rides the card's
own sticky band next to `Skip exercise`, the two quiet links sharing one
line with a middle-dot separator so the band's height never changes; a
small muted danger-tone `Restart workout` sits under the exercise strip,
above every card type, since it applies the same way whichever one is
current. History's `Clear history` is danger-toned, at the very bottom,
under a muted `Export first if you want a copy.` -- the one screen where
what a reset discards has no other copy anywhere in the app.

### One picker per screen, and nothing locked

Home asks "which workout" **once**. The `week-strip` under the "This week"
headline is that picker: seven snap-scrolling cards, in `orderedWeek` order,
so Henry can jump to any of the seven, not only the recommended one. `next`
reads `--text` on the number plus a `--border-strong` edge, never an accent
border (finding 12). The `week-list` below it reads as status — number,
stacked groups, a done check, a `Resume` or a `Partial` word — and every
unfinished row is also a `<button>` on its own slot, with the strip's
action and a `›` to say so; the primary row is the one that carries the
full-width `Start`/`Resume` button, Home's one accent. 1.2.0 made the rows
inert to ask "which workout" once, and the 2026-11-29 audit's verdict (F6)
was that the shape asks it anyway: 34px numbers, full width, directly under
a row of the same shape that *is* the primary, and only ~2.6 of the seven
strip cards fit at 375px. Two pickers is still the wrong answer to one
question — so the list stays a list, and the chevron is the whole of the
difference.

A slot has three states, not two: `done` (a check, and the card stops being
a control), in progress (`Resume`), and `Partial` — the most recent session
this week was saved as partial (`lastStatusForSlot`). `Partial` is muted
like the other two, the slot stays tappable, and a partial never counts
toward `n OF m RECOMMENDED`. When more than one workout is in progress,
Home's headline area carries one muted line, `2 workouts in progress`.

The session screen asks "which exercise" the same way: an `ex-strip` under
the top bar, the same grammar at a smaller size (`workout-num`, a two-word
exercise name, one state), one card per exercise, each one tappable. `current` takes the same `--border-strong` edge and `--text` that
`next` takes on Home.

**Nothing is unavailable because something else is open.** Any number of
workouts can be in progress at once, every one of them says `Resume`, and
any exercise is reachable at any point in a session — the gym floor decides
the order, not the app. A finished workout is the only card that stops being
a control, and it says `Done` rather than giving a reason about some other
screen.

Both strips are `scroll-snap-type: x mandatory`, which snaps to the
scrollport's edge rather than its padding box, so each sets
`scroll-padding-left` to its own gutter. Without it the first card rests
flush against the screen edge.

## Elevation & Depth

Flat. No shadow vocabulary, no blur: depth is one tonal step plus a 1px
hairline where two surfaces meet. The sheet is the exception and earns its
layer with a `--backdrop` (black 55%) scrim. Z-order: tabs 10, top bar 5,
backdrop 20, sheet 21.

## Shapes

Soft rectangles on a 2px ladder: 10px rows and quiet buttons, 12px primary
button and tiles, 16px figure and clock wells, 20–22px pills, 24px on the
sheet's top corners, 50% on the 44px circular controls. State is a 3px left
rule on a row, a 1px border recolour, or a tonal step to `--surface-2` — never
a hue change on a label alone.

## Components

- **Row** (Home, Edit week, History, set rows): `--surface`, 10px radius, 8px
  below, 12–14px padding, with `border: 1px solid transparent` and
  `border-left: 3px solid transparent` both reserved so state colours an edge
  without reflow. Every row with an action is a real `<button>`; a row with no
  action (a done slot on Home) is a plain `<div>`, not a control. The week
  strip's *card* for a done slot is the exception: it stays a `<button>` with
  `aria-disabled="true"` so the strip's seven cards keep one shape. The
  2026-11-29 audit calls that inconsistent (F31); 1.2.1 left it standing
  rather than decide it in passing.
- **Exercise strip** (`ex-strip` / `ex-card`, session): the week strip's card
  at 96×66 with 8px gaps — `workout-num`, a 12px Condensed name clamped to
  two lines, and a state pinned bottom-right (a `--done` check, a `--muted`
  `skipped`, a `--muted` `2/4` for a card part-way through, or nothing).
  The 66px floor reserves the state slot so resolving a card never reflows
  the row. `role="group"`, each card `aria-label`'d with its number, name and
  state, the current one `aria-current="step"` — and `current`'s edge applies
  on top of any of them.
- **Card header** (every card in a session): `.card-name` 34px, optional
  `.card-sub` 22px, `.card-tag` 14px muted, then a 1:1 well, then `.card-last`.
  Cardio uses it too; its well holds `REMAINING` + the 56px clock, because a
  treadmill has no mannequin.
- **Buttons**: primary is full-width 64px, accent fill, `--text-on-accent`
  label, Condensed 700 22px, 12px radius, one per screen, and on a session
  screen it rides the `.card-primary` band. Outline controls are ≥44px,
  `--surface-2` fill, 1px `--border-strong`, 10px radius, Condensed 600 14px
  — one family, one boundary colour, all of it ≥3:1. `.btn-secondary` is
  that family full-width: the cardio card's `Pause`/`Resume` takes it the
  moment `Done` is earned, because then `Done` is the thing to do next and
  only one control on a screen may say so.
- **Chip / pill**: a selected filter chip or tier pill is `--surface-2` with
  `--text`; unselected is transparent with `--muted`. Set chips are borderless
  17px/500 buttons that open a −/+ stepper.
- **Check**: a 44px circle, 2px `--muted` ring, filling `--done` when checked.
  It is `aria-pressed`, named for the set it toggles (`Set 1 — 175 lb × 5`),
  and the tick glyph only exists in the DOM when the set is actually checked.
- **Bars**: the top bar is sticky `--ground`, 48px, one `--border` hairline,
  with a muted `‹ Word` control and a 12px centre label. The tab bar is fixed
  `--surface` with a hairline top, four 56px columns of 22px SVG + 12px label,
  `--accent-soft` + `scale(1.1)` when active.
- **Sheet**: fixed bottom, `--surface`, 24px top corners, 85vh max,
  `role="dialog" aria-modal aria-labelledby`, focus moved to its title on open,
  Escape and backdrop tap to close. The title is followed by a plain hairline
  rule — not a drag handle, since nothing drags.
- **Rest bar**: 24px under its set row (`radius: 0 0 10px 10px`), `--rest-wash`
  sized to the remaining fraction of 90s, labelled `1:30 rest`. It is a
  `role="timer"` named "Rest" with `aria-live="off"`; reaching zero vibrates and
  announces once through the app's one polite live region.
- **Figure**: 1:1 `--surface` well, 16px radius, `object-fit: contain` looping
  WebP mannequin under `filter: brightness(.72) saturate(1.04)` — undimmed the
  upstream paper is 18:1 against the ground and the harshest surface in the app.
  It is a `<button aria-pressed>`: the pause control. Every figure ships twice,
  as the animation and a still first frame; `<picture media="(prefers-reduced-motion: reduce)">`
  and Pause both swap to the still, because CSS cannot stop an animated WebP.
- **Two-tap confirm** (Home, Edit week, Maxes, Session, History — 1.4.0): the
  control behind every destructive or week-altering action, standing in for
  the confirm dialog PRODUCT.md already bans from a session. One borderless
  `<button>`, ≥44px, quiet `--muted` text by default. A first tap relabels it
  to say what a second tap does (`Reset week` → `Tap again to reset the
  week`); a second tap on the *same* control within 4s fires the action and
  clears the label. Anything else — a tap elsewhere, or 4s of nothing —
  disarms it silently: no dialog, no toast, nothing to dismiss. `danger` tone
  (Maxes' reset, Session's `Restart workout`, History's `Clear history`)
  colours the text `--accent-soft`, never a fill: the Two-Token Red rule
  holds, and the screen's own primary stays the only accent block. Arming one
  disarms whatever else was armed on the same screen.

### Motion

| Element | Trigger | Duration | Easing | Reduced motion |
|---|---|---|---|---|
| any tappable | `:active` | 120ms | `ease` | transform dropped, colour kept |
| `.btn-primary` | `:active` | 120ms | `ease` | transform + filter dropped |
| `.screen-enter.enter` | navigation only | 180ms | `ease` | none |
| `.screen-enter.card-in` | `live.cardIndex` change | 140ms | `ease` | none |
| `.tab-icon svg`, `.howto .chev` | state change | 120ms | `ease` | none |
| `.check.pop` | checked <800ms ago | 260ms | `ease-out` | none |
| `.row.flash` | checked <800ms ago | 500ms | `ease-out` | **kept** (colour only) |
| `.sheet` / `.backdrop` | open only, never a re-render | 250ms | `ease` | none |
| `.rest-fill` | 1s tick | 1000ms | `linear` | none (the patch steps it) |
| figure WebP | always | loop | — | still frame via `<picture>` |

`test/ui-motion.test.js` pins this table to the stylesheet.

## Do's and Don'ts

### Do:
- **Do** put exactly one 64px accent button on a session screen, at the bottom.
- **Do** reserve the transparent borders on any row that can change state, so
  colouring one never reflows the column.
- **Do** patch a ticking value in place (`patchRest`, `patchCardioClock`): a
  re-render restarts the figure's WebP and snaps `How to do it` shut.
- **Do** keep every tap target ≥44px and write weights as `155 lb × 8`.
- **Do** make a row with an action a `<button>`, and a row without one not.
- **Do** say why a control is unavailable, in the control.

### Don't:
- **Don't** add a shadow, gradient, blur or second theme.
- **Don't** colour a word `--accent` or fill anything `--accent-soft`.
- **Don't** use red for anything that is not the next action.
- **Don't** add a text input, confirm dialog or toast to a session screen.
- **Don't** animate a card's entrance on a state change — navigation, or a card
  advance, only.
- **Don't** write a literal colour into `app.css`.
