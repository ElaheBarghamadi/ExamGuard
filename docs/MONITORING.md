# Web monitoring (Phase 2)

## Event flow
Browser/camera monitors -> EventTransport (queue, at-least-once) -> WebSocket `/ws/attempts/<id>/events/`
(REST fallback `POST /api/v1/attempts/<id>/events/`) -> `monitoring.services.ingest_events` -> DB -> group
`exam_<id>` -> instructor WebSocket `/ws/exams/<id>/monitor/`.

## Trust rules (server side)
- Participant, exam and severity are derived by the server. Client fields such as `severity`, `risk_score`,
  `review_status` are ignored.
- Idempotency/replay protection: unique (attempt, client_event_id). Duplicates are acknowledged, never re-stored.
- Out-of-order events are stored; timelines sort by `occurred_at`. If a client clock is >10 min off, the server
  uses its own receive time and records `clock_skew_seconds`.
- WebSocket auth: single-use ticket (60 s TTL) from an authenticated REST call, bound to one attempt or exam.
  Origin is checked against ALLOWED_HOSTS. Max 240 messages/min per socket; batches max 50 events; metadata max 2 KB.
- Unexpected socket close records a server-side `CONNECTION_INTERRUPTED` (clean stop uses close code 4000).
- Consent: monitored exams cannot be started without the current `DISCLOSURE_VERSION`; consent is stored per attempt.

## Detectors (all on-device)
- Face presence / multiple faces / out of frame: MediaPipe FaceDetector + `faceState.ts` state machine with
  temporal smoothing (1 s tolerance, 3-5 s thresholds, repeat every 30 s). Thresholds are heuristic defaults.
- Occlusion: luminance/contrast of a 32x24 frame; suppresses "face not detected" to avoid double counting.
- Camera interruption: track ended/muted; permission revoked via Permissions API (not available in all browsers).
- Browser: visibility, focus, fullscreen, online/offline, reload/re-entry.

## Known limitations
- Face detection needs `npm run setup:models` (copies WASM, downloads the model). Without it the client reports
  `MONITORING_DEGRADED` and only occlusion/browser signals run.
- Not implemented yet: camera orientation/framing and image-quality change detection, audio (Phase 3),
  IP/network correlation (Phase 3), risk scoring and review workflow (Phase 3).
- A modified client can drop or forge events; the server can only detect gaps (missing heartbeats), not prevent them.
- Blur + visibility events can both fire for one tab switch; the Phase 3 risk engine must correlate them.
- WebSocket ticket travels in the query string (browsers cannot set headers); it is single-use and short-lived.
