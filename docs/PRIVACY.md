# Privacy

Collected during monitored exams: event type, timestamp, confidence, small metadata (e.g. durations, face count),
camera/connection status. NOT collected: video, audio, screenshots, face images, biometric templates, identity matches.
Camera frames are analysed on the device only.

Access: the exam's owner and administrators. Viewing an attempt timeline is written to the audit log.
Retention: `MONITORING_RETENTION_DAYS` (default 180); a daily Celery task deletes older events.
Consent: shown before start, versioned (`monitoring/disclosure.py`), stored per attempt.
No automated penalties: scores and events are signals for human review only.
