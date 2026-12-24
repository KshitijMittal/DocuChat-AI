# UI/UX Brief - DocuChat-AI

This brief covers the interaction model for the DocuChat-AI React SPA. Visual
tokens and component styling are defined in [`DESIGN.md`](../DESIGN.md), which
is the source of truth for colors, type, spacing, and motion.

## 1. Design Principles

- **Clarity over decoration:** Every element earns its place; the document and
  the answer are the focus.
- **Auditable answers:** Inline citations, source excerpts, page numbers, and
  relevance scores let users check claims directly.
- **Visible state:** Uploading, retrieving, streaming, and error states are
  always legible.
- **Quiet density:** The interface is information-dense without feeling
  cluttered. Accent color is reserved for active machine state and primary
  actions.

## 2. Visual Language

### 2.1 Typography

- **Archivo Variable** for headings, body, answers, buttons, and all prose.
- **IBM Plex Mono** for measured values and labels: page counts, chunk counts,
  scores, usage meters, timestamps, and section labels.
- Numerals use tabular figures (`.num`).

### 2.2 Color

Two themes built from the same token set in `DESIGN.md`:

- **Ground and surfaces:** `canvas`, `surface`, `surface-2`, `surface-3` in
  light and dark.
- **Lines:** 1 px hairlines from `line` and `line-strong` carry most structure.
- **Text:** `ink`, `ink-2`, and `ink-3`, with `ink-3` reserved for metadata.
- **Accent:** acid yellow in dark (`#c8f751`) and light (`#c9e86b`), paired
  with `accent-text` where it is used as text. Accent marks primary actions,
  focus underlines, streaming state, active dots, and citation markers only.
- **Status:** `success`, `warning`, and `danger` appear only in meters,
  verification results, and error states.

### 2.3 Shape and Elevation

- Radii: 4 px for menu items and inline code, 6 px for controls, 10 px for
  cards and panels, 14 px for dialogs and the landing card.
- Depth uses hairline borders and three shadow levels: `shadow-raised` for the
  composer and landing auth card, `shadow-float` for menus and dialogs, and
  `shadow-sheet` for the mobile source sheet.

## 3. Layout and Navigation

- **Sidebar rail (264 px):** wordmark, new-conversation action, and the
  conversation list grouped by Pinned, Today, Yesterday, Previous 7 Days, and
  Older. Conversation rows expose rename, pin, and delete actions. The bottom
  area holds Settings and the account trigger. Below the `lg` breakpoint, the
  sidebar becomes an off-canvas drawer.
- **Header (56 px):** current conversation title, document count, and theme
  toggle. On the home screen the header is minimal because the rail already
  carries the wordmark.
- **Reading column:** 720 px wide including gutters, with prose capped at 68ch.
  The composer card aligns to the same gutters.
- **Source panel:** 360 px aside at `xl` and above; below that it becomes a
  draggable bottom sheet capped at 80dvh.

## 4. Composer

A `surface` card with a 2 px accent underline on focus. It contains:

- An auto-growing textarea. Enter sends, Shift+Enter inserts a newline, and `/`
  focuses the composer when the user is not already typing in a field.
- An attach button for uploading a PDF to the current chat.
- A model menu showing the active model and controls for Reasoning (Strict,
  Balanced, Creative), Persona (Formal, Friendly, Minimalist), and the Gemini
  API key dialog.
- Send and Stop controls. The composer is disabled while a document is
  ingesting or a response is streaming.
- Usage meters for TPM, RPM, and RPD beneath the card. The placeholder changes
  based on whether the chat has a document attached.

## 5. Settings and API Key

- **Settings dialog:** Profile (display name, email, sign out), Appearance
  (light/dark theme), and the Gemini API key form for BYOK.
- **API key handling:** Keys are saved to the user's profile and never returned
  in plain text to the browser. The user can verify or clear a saved key.

## 6. Key Flows

### 6.1 Landing and Authentication

- Centered two-column landing on desktop: brand, headline ("Ask the
  document."), supporting copy, three feature summaries (Cited answers, Hybrid
  retrieval, Private by default), and an auth card.
- Auth card supports Sign in and Create account modes, plus Google sign-in.
  Errors and email-confirmation notices appear inline.

### 6.2 Document Ingestion

- Upload starts an ingestion message with a six-step list: Extracting text,
  Chunking, Generating embeddings, Storing in database, Initialising RAG, and
  Ready. The active step advances as progress arrives.
- When ingestion finishes, the list collapses to a single "Ready to ask" line
  and the composer unlocks.
- Failures replace the progress list with an error card describing the
  problem. Scanned or text-free PDFs fail without creating a document.

### 6.3 Query and Streaming

- The user's message aligns right in a bordered `surface-2` block. The
  assistant answer is borderless prose aligned left.
- A subtle "Searching sources..." state appears while retrieval runs.
- Answers stream token by token over SSE. Tokens arriving after the first
  render animate in; restored conversation history renders statically.
- The Stop control cancels the active stream. Errors render inline without
  losing the rest of the transcript.

### 6.4 Citations and Sources

- Citations render as numbered superscript markers `[1]`, `[2]` placed after
  punctuation, in the accent text color.
- A source ledger under the answer lists index, filename, page, and score.
- Selecting a citation or source opens the source panel with the filename,
  page number, relevance score, and the retrieved excerpt.

### 6.5 Conversation Management

- New conversations inherit the workspace's active documents, and each
  conversation records which document IDs were attached.
- Sidebar actions rename, pin, and delete conversations. Deletion removes the
  conversation and its messages after confirmation.
- On reload, the active conversation's messages are restored from the
  database. Pinned state is stored locally in the browser.

## 7. State and Feedback

| State       | Representation                                                   |
| ----------- | ---------------------------------------------------------------- |
| Idle        | Composer ready with placeholder for current document state       |
| Ingesting   | Six-step progress list; composer and upload locked               |
| Retrieving  | Subtle searching state while hybrid retrieval runs               |
| Streaming   | Animated token reveal; Send becomes Stop                         |
| Error       | Inline error card or message; workspace remains usable           |
| Empty chat  | Home view with suggestions when documents are present            |

## 8. Accessibility

- Interactive targets are at least 40 x 40 px on touch layouts.
- Body text is tuned to meet 4.5:1 contrast in both themes.
- Keyboard support: Enter sends, Shift+Enter adds a newline, `/` focuses the
  composer, and Escape closes the topmost dialog, menu, or panel.
- Streaming status and the final answer are announced through a polite live
  region. Individual streamed tokens are not announced.
- `prefers-reduced-motion` disables entrance, sheet, view-transition, and
  caret motion.

## 9. Microcopy Voice

- Direct and specific: "Ask about your PDF." rather than generic instructions.
- Errors explain what failed and, where possible, what to do next.
- No congratulatory language or exclamation marks.

## 10. Responsive Behavior

- Below 768 px: sidebar becomes a drawer, and the source panel becomes a bottom
  sheet. The layout supports reading, citations, and short chat turns.
- 768 px to 1279 px: single reading column with sources shown in a sheet.
- 1280 px and above: three-column layout with conversation rail, reading
  column, and docked source panel.
