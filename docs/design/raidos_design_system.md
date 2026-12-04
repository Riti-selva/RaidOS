---
name: "RaidOS Field Journal"
description: "A tactile, warm-parchment design system blending a craftsman's workshop notebook with a precision automation tool."
---

## Overview

RaidOS is a desktop visual workflow builder for Clash of Clans raid routines with autonomous crash, disconnect, and server-restart recovery. Its visual language pairs the quiet rigor of Linear with the tactile warmth of a field journal: warm parchment paper, crisp 1px ink borders, terracotta clay accents, handwritten-feel SVG connectors, and rubber-stamp status marks.

The interface is strictly light-mode, calm, and legible under long monitoring sessions. It explicitly forbids navy blue, purple gradients, glassmorphism, backdrop blurs, and neon glows. Every status is communicated with both a semantic color and an explicit text label—never color alone.

## Colors

The palette is anchored in warm parchment (`#F6F1E7`) and lighter cream cards (`#FBF8F2`), with deep charcoal ink (`#2B2622`) for primary reading and warm grey (`#7A7066`) for muted metadata. Terracotta clay (`#C65D3B`) marks primary actions and active workflow nodes, while moss green (`#5E7D4A`), mustard (`#D9A441`), and brick red (`#A63D2F`) carry semantic state only.

- **Surfaces:** `#F6F1E7` forms the dotted-grid workshop canvas and app shell; `#FBF8F2` elevates cards, sidebars, and node bodies; `#EDE6D8` grounds recessed log wells and subtle hover states.
- **Ink & Borders:** `#2B2622` for headings and body copy, `#615E57` for secondary labels on parchment, `#7A7066` for muted timestamps and captions on cream cards, and `#DDD5C7` for 1px warm structural borders.
- **Primary & Semantic:** `terracotta-clay` (`#C65D3B`) for active node frames, rubber stamps, and primary focal accents; `primary` (`#9F4021`) for high-contrast white-text primary buttons; `moss-green` (`#5E7D4A`) for `DONE` / `RECOVERED` / healthy states; `mustard` (`#D9A441`) for `LOCKED` / retry / pause warnings; `brick-red` (`#A63D2F`) for crashes and disconnects.

```yaml
colors:
  terracotta-clay: "#C65D3B"
  parchment: "#F6F1E7"
  cream-card: "#FBF8F2"
  charcoal-ink: "#2B2622"
  warm-grey: "#7A7066"
  moss-green: "#5E7D4A"
  mustard: "#D9A441"
  brick-red: "#A63D2F"
  sticky-note: "#FAF0CA"
  sticky-note-border: "#E6D596"
  border-warm: "#DDD5C7"
  border-strong: "#C7BDB0"
  dot-grid: "#D4CBBC"
  primary-soft: "#FFEDE8"
  success-soft: "#EBF3E4"
  warning-soft: "#FDF4DF"
  error-soft: "#F9E7E4"
  light:
    primary: "#9F4021"
    on-primary: "#FFFFFF"
    secondary: "#496636"
    on-secondary: "#FFFFFF"
    surface: "#F6F1E7"
    on-surface: "#2B2622"
    surface-card: "#FBF8F2"
    on-surface-card: "#2B2622"
    surface-recessed: "#EDE6D8"
    on-surface-recessed: "#2B2622"
    on-surface-muted: "#615E57"
    outline: "#DDD5C7"
    error: "#A63D2F"
    on-error: "#FFFFFF"
```

## Typography

Three Google Fonts establish clear hierarchy between editorial craft, clean UI controls, and technical telemetry: **Fraunces** (serif) for page and section headings, **DM Sans** for navigation, buttons, and node labels, and **JetBrains Mono** for run IDs, timestamps, coordinates, and recovery logs.

```yaml
typography:
  display-lg:
    fontFamily: "Fraunces"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Fraunces"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Fraunces"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Fraunces"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "DM Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "DM Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "DM Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 19px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 15px
    letterSpacing: 0.3px
```

## Layout & Spacing

The desktop shell uses a fixed-width 232px left sidebar navigation (`Workflows`, `Live Run`, `Journal`, `Chaos Lab`, `Settings`), a 64px top bar with the active routine title, run status pill, and primary `Fixate & Run` button, and a fluid main workspace divided between the dotted-grid workflow canvas and an inspectable run/recovery drawer. Spacing follows a strict 4px/8px grid.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
```

## Elevation & Depth

Depth is achieved through subtle tonal contrast (`#F6F1E7` parchment canvas vs. `#FBF8F2` cream cards), crisp `1px` warm borders (`#DDD5C7`), and soft paper-like shadows (`0 2px 6px rgba(43, 38, 34, 0.05), 0 1px 2px rgba(43, 38, 34, 0.04)`). Floating sticky-note annotations cast a slightly warmer, offset paper shadow (`0 4px 10px rgba(43, 38, 34, 0.07)`). Glassmorphism, backdrop-filter blurs, and colored neon glows are strictly prohibited.

## Shapes

All cards, workflow nodes, buttons, and log panels use a consistent `10px` corner radius (`DEFAULT: 10px`). Small rubber-stamp badges (`DONE`, `RECOVERED`, `LOCKED`) use crisp `4px` corners with a `1.5px` dashed or solid ink border and slight `-2deg` to `1.5deg` hand-stamped tilt. Status pills use `full` (`9999px`) pill geometry.

```yaml
rounded:
  xs: 4px
  sm: 6px
  DEFAULT: 10px
  md: 10px
  lg: 14px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel crisp and mechanical, like flipping a toggle on a field instrument. Button presses and node selections settle in 120ms; inspector panels and recovery logs slide or fade in over 200ms. Connector dash animations only run on actively executing edges.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy reads like a calm, experienced systems craftsman: concise, concrete, and free of hype.

- **Tone:** Direct, observant, and practical. Never "Seamlessly automate!"—instead "Resumes from checkpoint #4 after client crash."
- **Capitalisation:** Sentence case for headings, field labels, and logs; Title Case for navigation items (`Workflows`, `Live Run`, `Journal`, `Chaos Lab`, `Settings`) and the primary CTA (`Fixate & Run`); uppercase monospace for rubber-stamp badges (`DONE`, `RECOVERED`, `LOCKED`).
- **Status Discipline:** Every status indicator pairs a semantic color dot or icon with a plain-text label (`Healthy`, `Recovering`, `Done`, `Locked`, `Crash Detected`).
- **Numbers & IDs:** Monospace `tabular-nums` for all run IDs (`#RUN-4092`), trophy counts, loot totals, and elapsed durations (`02m 14s`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Revision 2 changes

- One shared sidebar with working links between screens, plus a new **Recovery** item. The Workflow Canvas uses a compact icon rail so the canvas keeps its width.
- The duplicate "Workflows Builder" screen was removed. It showed a different workflow from the problem statement.
- Canvas: added the missing **Execute Deployment** step after "Yes", numbered the steps, laid out the flow in an S-shape, routed the loop-back outside the cards, and added an End node.
- Live Run: landscape emulator frame with an illustrated mock screen (no broken remote images), a "Right now" journal card, and Pause / Stop actions instead of "Fixate & Run".
- Recovery: redrawn screen map, plus a journal snapshot showing exactly which step was unfinished.
- Journal: rows include the crash-recovered wall upgrade, verified badges, and illustrated before/after views.
- Chaos Lab: real "Flip switch" buttons, a "Run all 5 faults" demo button, and RECOVERED shown in moss green.
- Fraunces now falls back to a serif font instead of a sans font.
