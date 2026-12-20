# Security Policy & Production Hardening Checklist (V2 Security)

## Reporting a Vulnerability
If you discover a security vulnerability in this project, please report it privately to the repository maintainers via GitHub Security Advisories (`artyrroma35-wq/Minecraft-by-Gemini`) instead of opening a public issue. Include reproduction steps and affected endpoints or components.

## Built-in V2 Safeguards
- **Secrets Hygiene**: `.env*` files, private keys (`*.pem`, `*.key`), and service-account JSON credentials are excluded via `.gitignore`. Server secrets (`GEMINI_API_KEY`, `SQL_*`) stay strictly in server environment variables (`process.env`), and Google Workspace OAuth access tokens live strictly in JS memory (never `localStorage`/`sessionStorage`) and are wiped immediately on sign-out.
- **Verified Authentication & Strict Ownership**: All Cloud SQL routes (`/api/cloud/*`) require a verified Firebase ID token (`Authorization: Bearer <token>`) with verified email enforcement (`email_verified !== false`) and strict per-user ownership checks on every query, update, and deletion.
- **Strict Per-User Firestore Isolation (`firestore.rules`)**: Global default-deny rules (`rules_version = '2'`) scope all records exclusively under `/users/{userId}/rooms/{roomId}` (`players`, `blocks`, `messages`) with `request.auth.uid == userId`, `request.auth.token.email_verified == true` on writes, `hasAll`/`hasOnly` schema validation, immutable ownership/seed fields, strict server timestamps (`request.time`), `existsAfter` parent-room integrity checks on subcollection creation, and zero blanket `list` reads.
- **Abuse, Origin & DoS Defenses**: Express applies hardened response headers (`X-Content-Type-Options`, `X-XSS-Protection: 0`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Permissions-Policy`, `HSTS`, and scoped `Content-Security-Policy` directives `object-src 'none'; base-uri 'self'; form-action 'self'`), tiered JSON payload caps (`64 KB` default, `1 MB` Decisions multimodal, `5 MB` world saves), per-IP rate limiting, same-origin checks on `/api/maps-config`, `/api/maps/environment`, `/api/decisions/evaluate`, and `/ws`, right-most `X-Forwarded-For` proxy-safe IP extraction for WebSocket connection caps, and prototype-pollution filtering on incoming WebSocket and world-save JSON payloads.
- **Safe External Links & Parameterized SQL**: Dynamic external URLs are restricted to `https:`/`http:` schemes with allowlisted hosts and `rel="noopener noreferrer"`; all PostgreSQL queries use Drizzle ORM parameterized bindings.
- **Supply Chain Hygiene**: Transitive dependency `websocket-driver` is pinned to `>=0.8.3` via `package.json` `overrides` to resolve known frame-handling advisories.

## Pre-Publication Checklist
1. **Verify Git History**: Confirm no `.env`, service-account JSON, or private credential files are tracked.
2. **Restrict Browser Keys**: In Google Cloud Console → *APIs & Services → Credentials*, restrict `VITE_GOOGLE_MAPS_API_KEY` by **HTTP referrers** and **API restrictions**.
3. **Use Hosting Secrets**: Configure `GEMINI_API_KEY`, `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and `APP_URL` exclusively in your cloud secret manager.
4. **Review & Deploy `firestore.rules`**: Re-run `npm run lint:rules` and deploy rules whenever Firestore collections or access patterns change.
5. **Run Regular Audits**: Periodically run `npm audit` and `npm run test` to verify dependencies, rules, and backend safeguards.
