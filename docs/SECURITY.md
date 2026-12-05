# Security notes (current state)

Implemented: JWT (15 min access, 1 day refresh, silent refresh on 401), role + object-level permissions,
throttling (auth, events), explicit CORS/CSRF origins, no hard-coded secrets, append-only audit log,
single-use WebSocket tickets, origin validation, server-side event validation and replay protection.

Known gaps before production: tokens live in sessionStorage (move to httpOnly cookies), no DB-level audit
immutability, REMOTE_ADDR trust behind proxies not configured, no TLS/Nginx config yet, no security test pass.
Desktop client (Phase 4) cannot guarantee OS lockdown and clients can be modified.
