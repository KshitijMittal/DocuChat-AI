# DocuChat-AI v1.0.0 — Release Notes & Gate Checklist

Date prepared: 2026-12-22
Status: **prepared locally; not yet tagged or published.** Push, HF Space
creation, and account-based gates are pending.

## Highlights

- **MIT license** added (`LICENSE`, Copyright (c) 2026 Kshitij Mittal).
- **UI finish pass** — all interactive controls have ≥40×40 px targets; the
  dead model selector is gone (fixed `gemini-3.6-flash` label); the mobile
  drawer is a real Radix dialog with focus trap/return; a polite live region
  announces retrieval, streaming, and the final answer; citations use a word
  joiner; labels and document counts are explicit.
- **Tests** — added `@testing-library/user-event` and component tests for
  Sidebar, SettingsPanel, SourcePanel, ModelMenu, ChatView, Home, and dialogs.
  Totals: backend **56 passed**, frontend **43 passed** (11 files).
- **Observability** — env-gated Sentry for the API (`SENTRY_DSN`), the SPA
  (`VITE_SENTRY_DSN` via runtime `/config`, build-time env also honoured), and
  the heartbeat cron monitor (`SENTRY_CRON_MONITOR`, default
  `docuchat-heartbeat`). With no DSN, nothing initialises or makes a Sentry
  request; covered by tests.
- **CI** — `.github/workflows/deploy.yml` renamed to `ci.yml`; frontend uses
  `npm ci`, explicit typecheck, `test:coverage` (v8 lcov), and build; backend
  runs pytest with XML coverage; both upload to Codecov
  (`fail_ci_if_error: false`).
- **Docs** — README rewritten with badges, Mermaid architecture diagram,
  deploy steps, optional observability setup, screenshots provenance policy,
  and known limits; `DESIGN.md`/`PRODUCT.md` already recorded; design finish
  review in `docs/review-verdict.md`.

## Local verification (2026-12-22)

```text
flake8 api/ rag/ db/ --count --show-source --statistics   # 0
mypy api/ rag/ db/ --ignore-missing-imports               # Success, 30 files
pytest -q --cov=api --cov=db --cov=rag                    # 56 passed
npm run typecheck                                         # clean
npm run test:coverage                                     # 43 passed, 11 files
npm run build                                             # built successfully
```

Browser checks against the built SPA served with local mock fixtures: drawer
focus trap/Esc/focus return pass; zero visible buttons under 40×40 at 360 px
and 1280 px in chat, drawer, and settings.

Not verified locally: Docker image build/run (daemon not running), live
Supabase auth/RLS (configured project host returns NXDOMAIN), live Gemini
calls, real Sentry/Codecov events, live Space smoke test, live screenshots.

## External gates (in order)

1. **Start Docker Desktop** (user) and run the local parity check:
   ```bash
   docker compose up --build
   # → http://localhost:8000  (check /health and /config)
   ```
   Record the resulting image size and stop with `docker compose down`.
2. **Push `main`** (deferred by user):
   ```bash
   git push origin main
   ```
   Watch CI (`ci.yml`): backend lint/types/tests + coverage upload, frontend
   typecheck/tests/build + coverage upload. The heartbeat workflow needs repo
   secrets to run; push alone does not activate it without secrets.
3. **Enable external accounts (optional but planned):**
   - Codecov: enable `KshitijMittal/DocuChat-AI`; confirm the two uploads and
     badge populate.
   - Sentry: create a project for the SPA and one for the API; set
     `VITE_SENTRY_DSN`, `SENTRY_DSN`, and optionally `SENTRY_CRON_MONITOR`.
4. **Create the Hugging Face Space** (Docker SDK, free CPU). Add Space secrets:
   `GOOGLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_KEY`, optionally `GEMINI_MODEL`, `CORS_ORIGINS`,
   `SENTRY_DSN`, `VITE_SENTRY_DSN`, `SENTRY_CRON_MONITOR`. Add the Space remote
   and push the repo. Verify `GET https://<space>/health` returns
   `{"status":"ok"}` and `/` serves the SPA.
5. **Repository secrets for heartbeat:** `SPACE_URL`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_KEY`, optionally `SENTRY_DSN` + var
   `SENTRY_CRON_MONITOR`. Manually run `heartbeat.yml` once and confirm it
   succeeds.
6. **Live smoke test:** sign up / log in, upload a PDF, ask a question, confirm
   streaming cited answer and source panel, reload restores the conversation,
   settings shows the document library, sign out/in works. Verify real Sentry
   events/cron check-in if DSNs are set.
7. **RLS proof against the live Supabase project:** confirm the configured
   `SUPABASE_URL` resolves and run the two-user cross-access check (user A must
   see 0 of user B's documents/conversations/messages/storage objects via both
   the user-scoped Supabase client and the API; user B must still see their own).
   Clean up the test users afterwards.
8. **Live screenshots:** capture the matrix in `docs/screenshots/SOURCES.md`
   from the deployed app and record provenance. Add the live URL to README.
9. **Tag and publish v1.0.0** once CI, Docker, live smoke, and RLS are green.
   Install GitHub CLI if needed (e.g. `winget install --id GitHub.cli` or
   `gh` from cli.github.com), authenticate, then:
   ```bash
   git tag -a v1.0.0 -m "DocuChat-AI v1.0.0"
   git push origin v1.0.0
   gh release create v1.0.0 --title "DocuChat-AI v1.0.0" --notes-file docs/release-v1.0.0.md
   ```
   Verify the release page and assets, then update `docs/Implementation Plan.md`
   §4 checkboxes.

## Known limits in v1.0.0

See the **Known Limits** section of `README.md` (single model, PDF-only/no OCR
with 50 MB cap, approximate in-memory usage meters, unpaginated conversation
list, browser-local pins, non-token screen-reader streaming, free-tier cold
starts, opt-in observability, mobile for re-reading).
