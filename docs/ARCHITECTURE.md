# ExamGuard Architecture (Phase 0)

Django is the single source of truth. Clients (web, later desktop and SDK) report signals only;
they never compute results, permissions or risk scores.

Implemented in Phase 0: custom User (email login, roles student/instructor/admin), Organization,
append-only AuditLog, JWT auth (15 min access tokens), role permissions, throttling on auth
endpoints, explicit CORS origins, OpenAPI at /api/docs/, Celery/Channels wiring (no routes yet),
React + TS + Tailwind RTL shell (Vazirmatn), login/register/dashboard.

Decisions / limits
- Self-registration creates students only; instructors/admins are created by an admin (POST /api/v1/admin/users/).
- Access token is kept in sessionStorage for now (XSS tradeoff); move to httpOnly-cookie refresh flow before production.
- No refresh-token UI flow yet; endpoint exists.
- AuditLog immutability is enforced at the ORM level, not by DB permissions; add DB-level revoke in production.
- REMOTE_ADDR is used for IPs; configure trusted proxy handling when deploying behind Nginx.

## Phase 1 (exam platform) — backend
Apps: exams (Exam, Category), questions (Question, Choice), attempts (Attempt, Answer, grading, services, Celery task).
- Timer is server-authoritative: `expires_at` is computed at start (capped by exam end); saves/submits after
  `expires_at + 5s grace` are rejected and the attempt is auto-finalized. A Celery beat task (every 60s) finalizes abandoned attempts.
- A DB constraint allows only one in-progress attempt per student/exam; starting again resumes it.
- Auto-grading: MCQ, true/false, short answer (Persian/Arabic letter and digit normalization). Descriptive answers need manual grading.
- Students never receive correct answers; scores are hidden until the instructor publishes results and all manual grading is done.
- Questions are locked after the first attempt; exams with attempts can be archived but not deleted.
- passing_score is a percentage (0-100).
- Exams with an organization are visible only to that organization's students; exams without one are visible to all students (access code optional).
Frontend (Phase 1): instructor dashboard, exam editor with question form, attempts list and manual-grading review; student dashboard and exam-taking page (server-synced countdown, debounced autosave, auto-submit at 0).

## Phase 2 (web monitoring)
New app `monitoring` (events, consent, tickets, ingest, consumers, snapshot/timeline APIs). Exam gets
`monitoring_mode` (off | browser | camera). Frontend `src/monitoring/` is framework-agnostic (engine, transport,
browser + camera monitors, pure face state machine) with a `useMonitoring` hook. Student flow now goes through a
prepare page (device checks + disclosure + consent). Instructors get a live monitor page (snapshot + WebSocket,
filters/search/sort). See docs/MONITORING.md for trust rules and limitations.

## Phase 3 (risk and network intelligence)
New apps `risk_engine` (pure scoring/behaviour modules, RiskAssessment, append-only EventReview/Annotation, Celery tasks,
report API) and `network_intelligence` (pure IP helpers and correlation, NetworkObservation, network report). Server-only event
types cannot be submitted by clients. See docs/RISK_AND_NETWORK.md. `event_engine` is not a separate app: its role (validation,
dedupe, ordering, queueing) lives in `monitoring`.
