# Risk engine, behavioural analysis and network intelligence (Phase 3)

## Principles
Scores are triage signals for human review. They are never used to grade, fail, disqualify or penalise anyone
(a test asserts that risk does not change score or attempt status). Everything shown to instructors is explained.

## Risk score (`risk_engine/scoring.py`, pure and unit-tested)
1. Events reviewed as `false_positive` or `dismissed` are excluded; `info` events never score.
2. Base points = type weight x confidence x duration factor (1..2, from `duration_ms`/`away_ms`).
3. Correlated events (same family within 5 s: tab/focus/fullscreen; face/camera; connection/reload/IP) are one
   incident: the strongest counts fully, the others 25 %.
4. Repeated incidents of one type decay (0.75^k); a pattern bonus applies to 4+ incidents of a type.
5. Score is capped at 100. Levels: low < 20 <= medium < 50 <= high (per-exam overrides of weights/thresholds via
   `Exam.risk_config`, validated by `merge_config`).
6. Output: score, level, per-type contributions, merged/excluded counts, Persian summary, disclaimer.
Recalculation runs in Celery (debounced to one pending task per attempt per 3 s), after ingest, review and analysis.

## Behavioural signals (server-generated, low confidence, run after an attempt ends)
- Rapid answers: median gap between first answers < 2.5 s (>= 5 answers).
- Repeated answer changes: a choice answer changed 4+ times.
- Similarity: identical WRONG answers between two finished attempts, flagged only if the chance probability
  (binomial, from option counts) is <= 1 %; the probability is stored with the event. Capped confidence 0.6.
  Never evidence on its own; typical shared study material or a common misconception can cause matches.

## Network intelligence
- Public IP recorded at start and on later requests/connections; IPv6 compared by /64; events show masked addresses.
- `IP_ADDRESS_CHANGED` (medium, confidence 0.6) once per newly seen address.
- Shared-IP groups: different students, same global address, overlapping >= 60 s. Private/loopback/documentation
  addresses are never correlated. Groups of 6+ are labelled very high uncertainty (likely institutional NAT).
- `X-Forwarded-For` is trusted only for `TRUSTED_PROXY_COUNT` proxies; default 0 (use the socket address).
- No GPS or precise location is collected.

## Review workflow
Instructor sets an event to confirmed_concern / false_positive / needs_review / dismissed with an optional note.
Each decision is an append-only `EventReview` row (also written to the audit log); annotations are append-only too.

## Audio (optional per exam)
On-device level/spectrum analysis (Web Audio). Only `AUDIO_ACTIVITY_DETECTED` metadata (duration, average level,
speech_like flag) and `MICROPHONE_DISCONNECTED` leave the device. Overlapping-speech detection is NOT implemented.

## Known limitations
Thresholds and weights are untuned defaults (no labelled data yet); expect to calibrate. Camera framing/quality-change
detection is still missing. The disclosure text changed (version 2026-12-v2). AnswerRevision only tracks choice changes,
not text edits. Similarity is O(n^2) per finished attempt and may need batching for very large exams.
