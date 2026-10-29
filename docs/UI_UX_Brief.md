# UI/UX Brief - DocuChat-AI

This brief defines the visual language, component behavior, and interaction
guidelines for the DocuChat-AI **React SPA** (replacing the prior Chainlit UI),
so every screen feels professional, trustworthy, and effortless.

## 1. Design Principles
- **Clarity over decoration**: Every pixel earns its place; content is king.
- **Trust cues**: Citation footnotes, progress steppers, and explicit state messages build user confidence.
- **Calm density**: Information-dense feels alive, not cluttered.

## 2. Visual Language

### 2.1 Typography
- **Families**: System UI stack — `Inter`, `Segoe UI`, `Helvetica Neue`, sans-serif.
- **Hierarchy**: Bold 20–24px for headings, 15–16px for body, 12–13px for metadata.

### 2.2 Color Palette
| Token        | Hex       | Usage                              |
|--------------|-----------|------------------------------------|
| `--primary`  | `#2563EB` | CTAs, links, active states         |
| `--success`  | `#16A34A` | Ready states, confirmation         |
| `--warning`  | `#F59E0B` | Processing, throttle notices       |
| `--danger`   | `#DC2626` | Errors, destructive actions        |
| `--surface`  | `#FFFFFF` | Cards, chat bubbles, panels        |
| `--canvas`   | `#F8FAFC` | App background                     |
| `--ink`      | `#0F172A` | Primary text, headings             |
| `--muted`    | `#64748B` | Secondary text, captions           |

### 2.3 Shape & Elevation
- Border radius `8px` for inputs, `12px` for cards/messages.
- Shadows only on floating elements (modals, source panel) — `0 4px 24px rgba(15, 23, 42, 0.12)`.

## 3. Layout & Navigation

### 3.1 App Shell (separate, docked sidebar)
- **Left sidebar**:
  - **Top**: `➕ New Conversation` button + document upload shortcut.
  - **Middle**: conversation list; each item has inline **✏️ rename · 📌 pin · 🗑️ delete** actions; pinned items sort to the top (pins are stored in `localStorage`, not the database).
  - **Bottom (docked)**: `⚙️ Settings` gear (opens Settings panel) + one-click **light/dark** theme toggle.
- **Center column**: chat transcript with streaming responses.
- **Right (collapsible) panel**: source preview for citations.
- **Top bar**: active document chips (active PDFs); the generic "Your Conversation" header is replaced by a clear app title, e.g. **"DocuChat AI"**.

### 3.2 Composer (rich bottom input)
A single, rich input bar containing:
- **➕** upload button (opens the PDF picker) — satisfies in-composer upload.
- **Model name** label (e.g., `gemini-3.6-flash`).
- **BYOK** inline field (collapsible) for the user's Gemini key.
- Live **TPM / RPM / RPD** credit meters (progress bars) reflecting usage windows.
- Text area + Send button (which becomes **Stop** while streaming).

### 3.3 Settings Panel (opened from the sidebar gear)
Sections:
1. **My Profile** — display name, signed-in email, sign out.
2. **My Documents** — every uploaded PDF with page/chunk counts and a delete
   action (confirm before removing; the stored file is deleted too).
(No "Clear chat history" danger zone — intentionally removed.)

The **Preferences** modal (opened from the composer) holds the generation
controls: API Key (BYOK, masked), Reasoning (Strict / Balanced / Creative), and
Persona (Formal / Friendly / Minimalist).

## 4. Key Flows

### 4.1 First Visit (Clean Slate)
- Centered login/landing: app logo, one-line tagline, and **Login / Sign up**.
- Below: three feature bullets with icons (Hybrid Search, Cited Answers, Private Workspace).

### 4.2 Document Ingestion Stepper
- Inline message with checkbox-style steps that check themselves off as processing advances:
  `📄 Extracting text` → `✂️ Chunking` → `🧠 Generating embeddings` → `💾 Storing` → `⚙️ Initialising RAG` → `✅ Ready to go!`
- Each stage is replaced, not accumulated, keeping the message compact.
- Failure replaces the stepper with a **❌ Processing Failed** card listing the error class + message.

### 4.3 Query & Streaming
- User message aligns right; assistant message aligns left with avatar `DocuChat`.
- The assistant message streams token-by-token via SSE; a subtle caret blinks while streaming.
- While retrieving sources, a transient `🔍 Searching sources…` note shows; otherwise retrieval is silent (no flicker).

### 4.4 Citations
- In-text markers appear as superscript footnotes `[1]`, `[2]` inserted by the model.
- Below the answer, doc chips render: `📄 filename — p. N (score: 0.84)`.
- Clicking a chip opens the **side panel** with the excerpt (max 500 chars) and a "Jump to source" hint.

## 5. State & Feedback
| State       | Representation                                        |
|-------------|-------------------------------------------------------|
| Idle        | Empty input bar with placeholder "Ask about your PDF…"|
| Thinking    | Input bar disabled; optional `Searching sources…` note |
| Streaming   | Caret animation; Stop button available                 |
| Error       | Inline error card (from SSE `error` event); chat usable |
| Config      | `⚙️ Configuration Required` card with settings hint    |

## 6. Accessibility
- All interactive targets ≥ 40×40 px.
- Contrast ≥ 4.5:1 for body text.
- Keyboard: Enter sends, Shift+Enter newline, `/` focuses input, `Esc` closes panel/settings.
- Reduced-motion respect: disable streaming caret blink when `prefers-reduced-motion`.

## 7. Microcopy Voice
- Short, specific, human: *"Ask anything about this document."* not *"Please enter your query."*
- Errors explain *what* and offer the *next step* (e.g., "Try rephrasing your question").

## 8. Responsive Behavior
- < 768px: sidebar collapses into a drawer; source panel becomes a bottom sheet.
- 768–1279px: single column; sources stack under the answer inline.
- ≥ 1280px: three-column layout with docked source panel.
