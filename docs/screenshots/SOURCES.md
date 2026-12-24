# Screenshot sources

No raster screenshots are committed yet.

Policy: only fresh captures from the **live deployed app** are shipping assets.
The local snapshots under `.impeccable/review/` are gitignored design-review
artifacts, include a mislabeled `landing-dark.png`, and were taken before the
final UI pass — do not ship or reuse them.

## Capture matrix (after the Render service is live)

| File | Screen / state | Theme | Viewport | URL |
| --- | --- | --- | --- | --- |
| `landing-light.png` | Signed-out landing, first viewport | Light | 1440×900 | `https://<service>.onrender.com/` |
| `landing-dark.png` | Signed-out landing, first viewport | Dark | 1440×900 | `https://<service>.onrender.com/` |
| `home-light.png` | Signed-in home with a document and suggestions | Light | 1440×900 | `https://<service>.onrender.com/` |
| `chat-cited-light.png` | Cited answer with source panel open | Light | 1440×900 | `https://<service>.onrender.com/` |
| `chat-cited-dark.png` | Same conversation | Dark | 1440×900 | `https://<service>.onrender.com/` |
| `settings-dark.png` | Settings dialog with document library | Dark | 1440×900 | `https://<service>.onrender.com/` |
| `mobile-chat.png` | Cited answer and composer | Dark | 390×844 | `https://<service>.onrender.com/` |
| `mobile-drawer.png` | Conversations drawer open | Dark | 390×844 | `https://<service>.onrender.com/` |

Use a throwaway test account and a real non-sensitive PDF. Redact or avoid any
personal data in the document, filenames, or account email before committing.

## Provenance record (fill on capture)

For every committed image, record: live Render URL, git commit SHA of the
deployment, capture date (UTC), viewport, color scheme, browser/tool, and a
one-line description of the state shown. Example:

```markdown
| File | Captured (UTC) | Commit | URL | Viewport | Theme | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `chat-cited-light.png` | 2026-12-22 | `<sha>` | `https://<service>.onrender.com/` | 1440×900 | light | Cited answer, source [1] open |
```

Also record where each image is embedded in `README.md`.
