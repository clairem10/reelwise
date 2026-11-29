# Release validation

## Narration update — November 29, 2026

- Replaced browser speech and the legacy embedded narrated-player path with 25 bundled MP3 recordings using a warmer synthetic voice, relaxed generation speed, spoken math expressions, and normalized levels.
- Production build and TypeScript checks passed on the current repository baseline `ce2a94949b4981f2f0444b45c68ce385530c439a` plus this update.
- Existing configuration tests and new narration tests passed: matching recordings to their source scripts, mapping spoken ideas to video timing, pause/resume/replay, cancellation of stale playback, deliberate pause during loading, network error handling, and complete asset coverage.
- All 25 MP3s decoded successfully as mono audio at 24 kHz; their durations match the manifest. The local database fixture also verified that every recording matches the current published SQL lesson text.
- Existing PostgreSQL/RLS integration suite passed. No database schema, seeds, credentials, auth implementation, analytics instrumentation, or production dependencies changed.
- Chromium phone-viewport tests passed using the production build and a local test API populated from the real migrations: gesture-only audio loading, actual MP3 playback, synchronized controls, stopping for dialogs/scrolling/tab changes, correct deep-linked narration, replay, slow-loading pause, and retry on failed requests. Browser speech synthesis was never invoked and there were no page JavaScript errors.
- Fixed initial lesson selection for direct links so the selected reel and narration do not jump back to chapter 1 during hydration.

Hosted Vercel deployment, real hosted Supabase authentication, and playback on physical iOS/Android devices are not established by these local checks. The model and generation dependencies are development-only; deployment serves saved audio files and requires no new keys or backend services. Details are in `docs/NARRATION.md`.

## Original release checks

- Next.js 16.4.5 / React / TypeScript application; production build passed.
- Strict TypeScript check passed, including Next.js route type generation.
- Auth destination allow-list, unsafe public-key detection and curriculum packaging tests passed.
- Embedded PostgreSQL integration tests passed for migrations/seed, profile trigger, public reads, hidden answer keys, database grading, attempt rate limiting, monotonic/clamped watch progress, cross-user row-level security, direct result tampering rejection, unpublished-content isolation and account deletion cascade.
- Production dependency audit: no reported vulnerabilities at packaging.
- Package includes all 25 original H.264 videos, 25 quizzes and 175 source references.

Not verified: hosted Supabase provisioning, real email signup/password reset delivery, Vercel deployment, browser/device visual and playback acceptance. Supabase and Vercel account connections were not available during implementation. No service credentials are included. Run the acceptance checklist in DEPLOYMENT.md after configuration.
