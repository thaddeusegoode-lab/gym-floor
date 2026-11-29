---
name: Gym Floor
description: Dark-only phone web app for one lifter on the gym floor; read at arm's length, driven by one thumb.
colors:
  ground: "#0E1217"
  surface: "#161C24"
  surface-raised: "#1B222C"
  text: "#F2EFE9"
  muted: "#8B95A3"
  accent: "#E8333C"
  done: "#3DBE7A"
  rest: "#F2B33D"
  hairline: "#262E3A"
  stroke: "#3A4250"
typography:
  display: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "56px", fontWeight: 700, lineHeight: 1.1}
  headline: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "34px", fontWeight: 700, lineHeight: 1.05}
  title: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "22px", fontWeight: 700}
  body: {fontFamily: "Barlow, Helvetica Neue, Arial, sans-serif", fontSize: "17px", fontWeight: 400, lineHeight: 1.4}
  label: {fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontSize: "12px", fontWeight: 600, letterSpacing: "0.06em"}
rounded: {row: "10px", button: "12px", card: "14px", panel: "16px", pill: "20px", sheet: "24px"}
spacing: {xs: "4px", sm: "8px", md: "12px", gutter: "18px", lg: "24px"}
components:
  button-primary: {backgroundColor: "{colors.accent}", textColor: "{colors.text}", rounded: "{rounded.button}", height: "64px", typography: "{typography.title}"}
  button-quiet: {backgroundColor: "transparent", textColor: "{colors.text}", rounded: "{rounded.row}", height: "44px"}
  row: {backgroundColor: "{colors.surface}", textColor: "{colors.text}", rounded: "{rounded.row}", padding: "12px 14px"}
  chip-filter: {backgroundColor: "transparent", textColor: "{colors.muted}", rounded: "{rounded.pill}", height: "44px"}
  sheet: {backgroundColor: "{colors.surface}", textColor: "{colors.text}", rounded: "{rounded.sheet}", padding: "10px 18px 24px"}
---

# Design System: Gym Floor

## Overview

**Creative North Star: "The Gym Board."** A scoreboard bolted to a dark wall:
numbers readable at arm's length with sweat in your eyes, one lit button to hit,
nothing else asking for a decision. Dark only, full-bleed, no app chrome — the
phone screen *is* the app. Brand lives in the Condensed numerals and the single
red; no illustration, gradient or shadow appears anywhere in `app.css`.

**Key Characteristics:** dark-only · one 480px column · 44px floor / 64px primary · tabular numerals · flat · red as the one voice · looping mannequin figures.

## Colors

A near-black blue-grey ground, one lifted surface, one warm off-white, three semantic signals. No light theme exists and none is planned.

### Primary
- **Signal Red** (`#E8333C`): primary button fill, active tab, the active set's
  3px left rule, the `next` card border, the A/B pill's active half, the mode
  toggle's active segment, `estimated · tap to set`, `Adjust`, `Resume`,
  `+10 earned`, errors, the trend line.

### Secondary
- **Logged Green** (`#3DBE7A`): a checked set — the circle's fill, Home's done
  tick, and the 25%-alpha wash of the 500ms row flash.
- **Rest Amber** (`#F2B33D`): the rest bar's `m:ss`, over a 25%-alpha fill of
  the same hue.

### Neutral
- **Ground** (`#0E1217`): the page, `theme-color`, the PWA splash. **Surface**
  (`#161C24`): every raised thing — rows, cards, tiles, the figure well, the
  sheet, both bars, `howto` dividers.
- **Bone** (`#F2EFE9`): all primary text (16.4:1 on ground). **Slate**
  (`#8B95A3`): secondary text, set labels, inactive tab, back control, the
  unchecked check ring (6.2:1).
- **Hairline** (`#262E3A`) / **Stroke** (`#3A4250`): the only two borders, and
  the only colours that are literal hex in `app.css` rather than variables.

### Named Rules
**The One Voice Rule.** Red means *the thing to do next*; a screen showing red
twice has broken it. *(Shipped Home, Maxes and the sheet all break it.)*
**The No-Shadow Rule.** Depth is one tonal step (`#0E1217` → `#161C24`, 1.10:1)
plus a hairline. `box-shadow` appears nowhere; do not introduce it.

## Typography

**Display:** Barlow Condensed 600/700 (fallback Arial Narrow), self-hosted woff2,
`font-display: swap`. **Body:** Barlow 400/500 (fallback Helvetica Neue), same.
Condensed carries every number and name; Barlow carries prose and set values.

### Hierarchy
- **Display** (Condensed 700, 56px): cardio countdown, one-rep number.
- **Headline** (Condensed 700, 34px, lh 1.05): exercise name, Done headline, Home's workout number, the trend's single value.
- **Title** (Condensed 700, 22px): screen headings, superset second name, max
  value, sheet titles. **Body** (Barlow 400, 17px, lh 1.4): prose, how-to steps,
  set chips (600). **Secondary** (Barlow 400, 14px): tags, last-time, links.
- **Label** (Condensed 600, 12px, 0.04–0.06em, upper): section labels, progress
  strip, Home's status line, the earned chip.

### Formatting
`155 lb × 8` (weight × reps) · `12 reps` / `30 s` (bodyweight) · `80 lb /hand` ·
`75%` · `1:30` (`m:ss`, rounds up, no hour rollover) · `Mon Nov 30` ·
`1,250 lb moved` · `WEEK 48 · 0 OF 4 DONE`. Sections are uppercase labels,
muscle groups Title Case; equipment and machines are stored lowercase and only
machines are capitalised for display.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on `body` and
re-asserted on every value that ticks, so a weight never jitters on re-render.

## Layout

One column: `width:100%; max-width:480px; margin:0 auto`, an 18px gutter, 20px
top and `24px + env(safe-area-inset-bottom)` bottom — repeated verbatim on all
seven screen roots; `body` carries all four `env(safe-area-inset-*)` paddings.
There are **no media queries**: the layout is fluid from 320px to 480px, then
stops growing. The tab bar is `fixed`, 56px, on every screen but `session`
(`#app.has-tabs` reserves `56px + safe-area + 24px`); the top bar is `sticky;
top:0` on session, Maxes' redo-setup and History's sub-modes only. Rhythm: 8px
between rows, 18px above a section label, 10px between tiles. The week strip
bleeds past the gutter (`margin: 0 -18px`) and scroll-snaps 132 × 96px cards.

### Gym-floor rules
One primary button per session screen, 64px, at the bottom, thumb-reachable;
secondary actions are quiet underlined links. Tap targets ≥44px. No text inputs,
confirm dialogs or dismissable toasts in a session. Wake Lock held while
`session` is current. Timers compute from timestamps, not interval counts, and
vibrate 200ms at zero.

## Elevation & Depth

Flat. No shadow vocabulary, no blur: depth is one tonal step plus a 1px hairline
where two surfaces meet. The sheet is the exception and earns its layer with a
`rgba(0,0,0,0.55)` backdrop. Z-order: tabs 10, top bar 5, backdrop 20, sheet 21.

## Shapes

Soft rectangles on a 2px ladder: 10px rows and quiet buttons, 12px primary button
and tiles, 14px week cards, 16px figure wells, 20–22px pills, 24px on the sheet's
top corners, 50% on the 44px circular controls. State is a 3px left rule on a row
or a 1px border recolour on a card — never a fill change.

## Components

- **Row** (Home, Edit week, History, set rows): `--surface`, 10px radius, 8px
  below, 12–14px padding, `border-left: 3px solid transparent` reserved so the
  active/next state colours it without reflow.
- **Week card**: 132 × 96px, `--surface`, 14px radius, hairline that turns accent
  when `next`, `opacity:.45` when locked; number, stacked groups, status.
- **Buttons**: primary is full-width 64px, accent fill, `--text` label, Condensed
  700 22px, 12px radius, one per screen; quiet is ≥44px, transparent, `#3A4250`
  stroke, 10px radius, Condensed 600 14px.
- **Chip**: filter chips are 44px pill outlines going accent-on-transparent when
  selected; set chips are borderless 17px/600 buttons that open a −/+ stepper.
- **Bars**: the top bar is sticky `--surface` 48px with a muted `‹ Word` control
  and a 12px centre label; the tab bar is fixed `--surface` with a hairline top,
  four 56px columns of 22px SVG + 12px label, accent + `scale(1.1)` when active.
- **Sheet**: fixed bottom, `--surface`, 24px top corners, 85vh max, 36px handle,
  Condensed 700 22px title, caller body, backdrop tap to close.
- **Rest bar**: 24px under its set row (`radius: 0 0 10px 10px`), amber 25% fill
  sized to the remaining fraction of 90s; patched in place each second.
- **Figure**: 1:1 `--surface` well, 16px radius, `object-fit: contain` looping
  WebP mannequin, muscle in red, optional A/B pill on a `rgba(14,18,23,0.75)`
  plate; tap toggles a `Paused` scrim.

### Motion
120ms `ease` on every tappable element (`transform`, `opacity`,
`background-color`) with a `scale(0.97)` press — `0.98` plus `brightness(1.12)`
on the primary. 180ms `ease` screen entrance (6px rise + fade) on navigation
only, never on a same-screen re-render. A 260ms check pop (`0.6 → 1.18 → 1`) and
a 500ms green row flash, both gated to an 800ms window after the check so they
cannot replay. 250ms `ease` sheet slide and backdrop fade. 1s `linear` rest fill.
`prefers-reduced-motion: reduce` drops the transforms, the filter and the two
keyframe animations and keeps the colour/opacity feedback.

## Do's and Don'ts

### Do:
- **Do** put exactly one 64px accent button on a session screen, at the bottom.
- **Do** reserve `border-left: 3px solid transparent` on any row that can become
  active, so colouring it never reflows the column.
- **Do** patch a ticking value in place (`patchRest`, `patchCardioClock`): a
  re-render restarts the figure's WebP and snaps `How to do it` shut.
- **Do** keep every tap target ≥44px and write weights as `155 lb × 8`.

### Don't:
- **Don't** add a shadow, gradient, blur or second theme.
- **Don't** use red for anything that is not the next action.
- **Don't** add a text input, confirm dialog or toast to a session screen.
- **Don't** animate a card's entrance on a state change — navigation only.
