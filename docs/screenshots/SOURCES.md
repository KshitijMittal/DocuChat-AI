# Screenshot sources

All eight screenshots in this directory are fresh captures from the **live
deployed app** at `https://docuchat-ai-np5s.onrender.com/` (Render Free) on
**2026-12-24 (UTC)**, deployed commit
`956f5fa125b1450e3bdc2dda71898e37ea7cbaf1`.

Capture used Playwright Chromium against a throwaway email/password Supabase
account and a non-sensitive two-page sample PDF (`docuchat-sample-brief.pdf`).
The throwaway account, document, conversation, and storage object were deleted
after capture. The local snapshots under `.impeccable/review/` are gitignored
design-review artifacts taken before the final UI pass — do not reuse them.

## Provenance

| File | Captured (UTC) | Commit | URL | Viewport | Theme | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `landing-light.png` | 2026-12-24T08:44:31Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | light | Signed-out landing, first viewport |
| `landing-dark.png` | 2026-12-24T08:44:37Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | dark | Signed-out landing, first viewport |
| `home-light.png` | 2026-12-24T08:45:22Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | light | Signed-in home with uploaded document summary and suggestions |
| `chat-cited-light.png` | 2026-12-24T08:46:12Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | light | Cited answer with source panel open (`[2]`) |
| `chat-cited-dark.png` | 2026-12-24T08:47:21Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | dark | Same cited conversation with source panel open |
| `settings-dark.png` | 2026-12-24T08:46:38Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 1440×900 | dark | Settings dialog over the cited conversation |
| `mobile-chat.png` | 2026-12-24T08:46:46Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 390×844 | dark | Cited answer and composer |
| `mobile-drawer.png` | 2026-12-24T08:46:57Z | `956f5fa` | `https://docuchat-ai-np5s.onrender.com/` | 390×844 | dark | Conversations drawer open |

All eight files are embedded in `README.md` under **Screenshots**.

## Sample document

The throwaway PDF stated that DocuChat accepts PDFs up to 50 MB, that scanned
documents are not OCR-processed, and how hybrid retrieval works. It was not
committed; captures contain no personal or account data beyond the throwaway
test address.
