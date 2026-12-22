---
name: DocuChat AI
description: A private, measured retrieval instrument for asking questions of your own PDFs.
colors:
  canvas-dark: "#090a0b"
  surface-dark: "#111315"
  surface-2-dark: "#171a1d"
  surface-3-dark: "#1f2327"
  line-dark: "#24282c"
  line-strong-dark: "#383d42"
  ink-dark: "#edefec"
  ink-2-dark: "#9ca29e"
  ink-3-dark: "#828883"
  accent-dark: "#c8f751"
  success-dark: "#5fd08e"
  warning-dark: "#e8b44c"
  danger-dark: "#ff7a6e"
  canvas: "#f4f5f3"
  surface: "#ffffff"
  surface-2: "#edeeeb"
  surface-3: "#e3e5e0"
  line: "#e0e2dd"
  line-strong: "#c6c9c3"
  ink: "#101210"
  ink-2: "#5a5f5a"
  ink-3: "#6a7069"
  accent: "#c9e86b"
  accent-ink: "#101210"
  accent-text: "#4a6408"
  success: "#2f7d4f"
  warning: "#9a6a00"
  danger: "#b3261e"
typography:
  display:
    fontFamily: "Archivo Variable, Archivo, Segoe UI, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 600
    lineHeight: "42px"
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Archivo Variable, Archivo, Segoe UI, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: "21px"
    letterSpacing: "0em"
  answer:
    fontFamily: "Archivo Variable, Archivo, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "25.8px"
    letterSpacing: "0em"
  mono:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "10.5px"
    fontWeight: 400
    lineHeight: "14px"
    letterSpacing: "0.12em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "10px"
  lg: "14px"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.accent}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 14px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
  user-message:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
  rail:
    backgroundColor: "{colors.surface}"
    width: "264px"
---

# DocuChat AI

## Overview

The app is an instrument for reading a document, not a chat window. It refuses
the category default — a centred greeting, a rounded bubble stack, a floating
pill input over a soft gradient. Instead: a graphite ground, 1 px hairline
geometry, and one acid-yellow signal reserved for machine state. The memorable
moment is the answer itself, arriving as measured prose whose footnotes open the
page they came from without leaving the transcript.

Every surface is **Operate** mode: the user is completing a task, so ambition
shows as precision and restraint, not as decoration. Nothing is invented — page
counts, chunk counts, relevance scores and token budgets are the only numbers on
screen.

## Colors

Two themes of the same world: graphite at night, paper under daylight.

- **Canvas / surface / surface-2 / surface-3** form a four-step ground. The rail
  and header sit on `surface`; the transcript sits on `canvas`; the composer
  card and document lists sit on `surface`. `surface-2` marks the active row,
  `surface-3` marks meter tracks and inline code.
- **Line / line-strong** are the only borders. A 1 px hairline does the work
  shadows do elsewhere. `line-strong` is for interactive edges — the user
  message, the focused composer, hovered cards.
- **Ink / ink-2 / ink-3** are the three text weights. `ink-3` is the floor for
  metadata and mono labels and is tuned to clear 4.5:1 on both grounds; never
  introduce a fourth, lighter grey.
- **Accent** (`#C8F751` dark, `#C9E86B` light) means *the machine is speaking*:
  the primary action, the streaming caret, focus underline, active conversation
  dot, citation markers. It is never used for emphasis, headings, or decoration.
  Light theme pairs it with `accent-text` (`#4A6408`) for anything that must be
  read as text on the canvas.
- **Status** colours (`success`, `warning`, `danger`) appear only inside meters,
  verification results and error blocks.

## Typography

Two faces, two jobs.

- **Archivo Variable** for everything a person reads as language: headings, body,
  answers, buttons. Body is 13.5 px / 21 px; answers are 15 px / 1.72 for long-form
  reading. Display tops out at 40 px with `-0.04em` tracking.
- **IBM Plex Mono** for every number and every measured label: page counts, chunk
  counts, scores, token meters, section labels (`PINNED`, `SOURCES`, `PAGE · SCORE`).
  Labels are 10.5 px, uppercase, `0.12em` tracking, `ink-3`. Numerals are always
  `tabular-nums` through `.num`.

Never set prose in mono, and never set a number in Archivo. The split is what
makes the screen read as an instrument.

## Layout

- A **264 px rail** holds the wordmark, the new-conversation action and the dated
  conversation list, grouped Pinned / Today / Yesterday / Previous 7 Days / Older.
  Below `lg` it becomes an off-canvas drawer.
- A **56 px header** carries the conversation title, the document count and the
  theme toggle. On the home screen it carries nothing on desktop — the rail
  already owns the wordmark.
- The **reading column** is 720 px wide including 20 px (mobile) / 24 px (desktop)
  gutters, so text measures 672 px. Prose inside it caps at `68ch`. The composer
  card shares those exact gutters so its edge lines up with the transcript.
- The **source panel** is a 360 px right-hand aside at `xl` and above; below that
  it is a draggable bottom sheet capped at `80dvh`.
- Short transcripts dock to the bottom of the scroll area (`mt-auto`) so the
  conversation sits next to the composer rather than under the header.

## Elevation & Depth

Depth comes from hairlines and one soft shadow, never from glow.

- `shadow-raised` — composer card, landing auth card.
- `shadow-float` — menus and dialogs.
- `shadow-sheet` — the mobile source sheet.

Each carries a 1 px top highlight in the line colour plus a large, low-opacity
blur with a negative spread. There is no second shadow level and no coloured
halo anywhere.

## Shapes

Radii are 6 px on controls, 10 px on panels and cards, 14 px on the landing card
and dialogs, 4 px on menu items and inline code. Nothing above 14 px. There are
no pills except the two tiny state dots and the sheet grabber, and no circular
avatars above 24 px.

## Components

- **Composer**: a `surface` card with a 2 px accent underline that scales in from
  the left on focus. Holds the textarea, the attach action, the model menu, and
  the send/stop control. Usage meters sit beneath it in mono.
- **Answer**: borderless prose in the 68ch column, headed by a mono
  `DOCUCHAT · n SOURCES` line, followed by a bordered source ledger with
  `index · filename · page · score`. Citations render as `<sup class="cite">` in
  accent, always placed after the full stop.
- **Source panel**: filename, page, score, then the retrieved excerpt.
- **Ingestion stepper**: a six-row measured list with a 1 px accent progress bar;
  collapses to a single "Ready to ask" line when finished.
- **Buttons**: 40 px high, 6 px radius, three levels — primary (accent fill),
  secondary (surface + line border), ghost (text only). All have a 0.985 press
  scale.
- **Icon buttons**: 40 × 40 px, 6 px radius, `ink-2` → `ink` on hover.
- **Dialogs**: Radix-based, `surface` card, `shadow-float`, 180 ms expo-out entry.
  Native `prompt()` and `confirm()` are never used.

## Do's and Don'ts

**Do**

- Let the document be the loudest thing on screen.
- Set every number in IBM Plex Mono with tabular figures.
- Use hairlines to separate; reserve accent for machine state.
- Keep interactive targets at 40 × 40 px or larger.
- Respect `prefers-reduced-motion`: entrance, sheet and view-transition motion all
  collapse to instant.

**Don't**

- Don't add a shadow where a 1 px line will do.
- Don't introduce a colour outside the token set, and never a second accent.
- Don't put an emoji, a Unicode glyph or a text arrow where an icon belongs.
- Don't invent customers, benchmarks, testimonials or pricing.
- Don't show a rounded bubble for the assistant, or a card inside a card.
- Don't animate anything that fires on a high-frequency interaction.
