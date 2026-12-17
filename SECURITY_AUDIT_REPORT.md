# Security Audit & Hardening Report — OpenManus AI Workspace

## 1. Executive Summary
- **Application**: OpenManus AI Workspace (TypeScript + Express 4 + React 19 + Tailwind CSS v4 + `@google/genai` + PostgreSQL / Local JSON Store)
- **Audit Standard**: OWASP Top 10, OWASP ASVS, OWASP ZAP-inspired passive & active verification, Secure-by-Default
- **Audit Outcome**: Hardened and verified across all server routes, sandboxed project execution tools, client API handling, HTTP response headers, and CI/CD checks.
- **Summary Counts**:
  - **Total findings**: `12` (`1` High, `5` Medium, `4` Low, `2` Informational)
  - **Confirmed vulnerabilities**: `10` (`1` High, `5` Medium, `4` Low)
  - **Fixed vulnerabilities**: `10` (+ `1` Informational CI/CD workflow implemented)
  - **Unfixed vulnerabilities**: `0`
  - **False positives**: `0`
  - **Tests passed**: `20` (`17` live production HTTP & sandbox PoC checks + TypeScript `tsc --noEmit` + Vite production build + `bun audit`)
  - **Tests failed**: `0`

---

## 2. Project Security Inventory
| Component | Technology / Implementation | Security Boundary |
|---|---|---|
| Backend Server | Express `4.21.2` (`server.ts`) | Security headers, strict CORS, rate limiting, optional Bearer access gate, sanitized JSON error handler |
| Data Persistence | `pg` (`Pool` with `$1` bindings) & `.openmanus-data/state.json` (`server/db/store.ts`) | Parameterized PostgreSQL SQL queries; atomic `.tmp` + `renameSync` local JSON writes |
| LLM Orchestration | `@google/genai` + optional OpenAI/Groq/Ollama (`server/openmanus/llm.ts`) | Server-side `process.env` secrets only; zero client key exposure; error token redaction |
| Workspace Filesystem | Sandboxed per-project directories (`.openmanus-workspaces/<id>`) (`server/tools/filesystem.ts`) | Path traversal guard, `.env`/`.git`/`node_modules` blocklist, symlink `realpathSync` checks, 200-file limit, binary extension blocklist |
| Command Execution | Allowlisted `execFile` checks (`server/tools/command_runner.ts`) | `shell: false`, stripped child `env`, Node `--permission` filesystem & process confinement for `*.test.js`/`*.test.mjs` |
| Public URL Inspector | Manual redirect-checking `fetch` (`server/openmanus/browser_adapter.ts`) | DNS-resolved IP filtering (loopback, RFC1918, CGNAT, link-local, IPv4-mapped IPv6), max 3 manual redirects |
| Frontend Client | React 19 SPA (`src/App.tsx`, `src/lib/api.ts`, `src/components/*`) | In-memory Bearer access key (no `localStorage`), safe Markdown AST renderer, opaque iframe preview sandbox |
| Deployment & CI | `render.yaml`, `.env.example`, `.github/workflows/security-ci.yml` | No committed secrets; least-privilege CI (`contents: read`) |

---

## 3. Audit Scope & Tooling Coverage
- **Executed Verification Tools**:
  - `npm run lint` (`tsc --noEmit`) — Passed (`0` errors)
  - `npm run build` (`vite build`) — Passed (`0` errors)
  - `bun audit` — Passed (`0` vulnerabilities across `283` dependencies)
  - Live Node.js production integration & security PoC suite (`NODE_ENV=production node server.ts` on isolated test ports `3097` and `3098`) — `17/17` checks passed
- **Unavailable External Scanners in Sandbox**:
  - `OWASP ZAP` (`zap-cli`/`zaproxy`), `Semgrep`, `Gitleaks`, and `Trivy` are not installed in the container runtime. Dynamic DAST/SCA checks were performed directly via scripted HTTP security probes, static code review across all server/client modules, and `bun audit`.

---

## 4. Confirmed Findings & Implemented Fixes

### Finding 1 — [HIGH] Child Process Environment Secret Inheritance & Unconfined Test Runner
- **Location**: `server/tools/command_runner.ts` (`runSafeProjectCheck`)
- **Vulnerability**: `execFileAsync('node', ['--test', safeTestPath])` previously inherited the Node server's `process.env` (including `GEMINI_API_KEY`, `DATABASE_URL`, provider keys, and `WORKSPACE_ACCESS_KEY`) and ran without filesystem isolation, allowing generated or uploaded `*.test.js` files to inspect environment secrets or read host files outside the project directory.
- **Fix Implemented**:
  - Added `getMinimalChildEnv()` returning only `{ PATH, NODE_ENV: 'test', NODE_OPTIONS: '' }` across `node --check`, `python3 -m py_compile`, and project test execution.
  - Switched test execution to Node.js permission confinement: `node --permission --allow-fs-read=<realBaseDir> --allow-fs-write=<realBaseDir> <realTestPath>` (without `--allow-child-process`), paired with `assertRealPathInsideBase`.
- **Verification**: Passed automated PoC (`sandbox_test_isolation`) confirming `process.env.GEMINI_API_KEY === undefined`, `process.env.WORKSPACE_ACCESS_KEY === undefined`, and `fs.readFileSync('/etc/passwd')` throws `ERR_ACCESS_DENIED`.

### Finding 2 — [MEDIUM] Optional Authentication Gate Missing for Public Deployments
- **Location**: `server.ts`, `server/security.ts`, `src/lib/api.ts`, `src/App.tsx`, `.env.example`, `render.yaml`
- **Vulnerability**: API endpoints (`/api/agent/run`, `/api/projects`, `/api/data/clear-history`, file routes) had no authentication mechanism when deployed on a public internet host such as Render.
- **Fix Implemented**:
  - Added constant-time `safeCompareTokens()` (`crypto.createHash('sha256')` + `crypto.timingSafeEqual`) in `server/security.ts`.
  - Added optional `WORKSPACE_ACCESS_KEY` Bearer enforcement across `/api/*` (exempting `/api/health`, `/api/auth/status`, and `/api/auth/verify` with a 20 req/min rate limiter).
  - Updated `src/lib/api.ts` and `src/App.tsx` to check `/api/auth/status` on boot, store any entered key strictly in JS module memory (never `localStorage`/`sessionStorage`), and keep AI Studio local preview immediately usable when `WORKSPACE_ACCESS_KEY` is unset.
- **Verification**: Passed 5 automated checks (`auth_status_default`, `auth_status_required`, `unauthenticated_api_blocked_401`, `wrong_access_key_401`, `valid_access_key_200`, `authenticated_api_allowed_200`).

### Finding 3 — [MEDIUM] Missing Runtime Input & Allowlist Validation on Mutation Endpoints
- **Location**: `server.ts` (`/api/projects`, `/api/projects/:id/file`, `/api/projects/:id/upload`, `/api/agent/run`, `/api/providers/test`, `/api/browser/action`)
- **Vulnerability**: Several endpoints used TypeScript type assertions or `String(...)` coercions on untrusted JSON payloads, accepting unexpected object values (`"[object Object]"`), arbitrary framework/action strings, or unbounded agent prompt lengths.
- **Fix Implemented**: Enforced strict `typeof === 'string'` type checks, enum allowlist checks (`ALLOWED_FRAMEWORKS`, `ALLOWED_KINDS`, `ALLOWED_PROVIDERS`, `ALLOWED_BROWSER_ACTIONS`), and a `16,000`-character cap on `/api/agent/run` prompts, returning HTTP `400` on invalid input.
- **Verification**: Passed `invalid_framework_rejected`, `non_string_file_content_rejected`, `non_string_prompt_rejected`, and `invalid_browser_action_rejected`.

### Finding 4 — [MEDIUM] Incomplete Top-Level HTTP Security Headers & Production CSP
- **Location**: `server.ts`
- **Vulnerability**: Express exposed `X-Powered-By: Express`, lacked `X-Permitted-Cross-Domain-Policies: none` and conditional `Strict-Transport-Security`, and did not serve a top-level production `Content-Security-Policy` on HTML responses.
- **Fix Implemented**: Added `app.disable('x-powered-by')`, `X-Permitted-Cross-Domain-Policies: none`, HTTPS `Strict-Transport-Security`, and production HTML `Content-Security-Policy` with `object-src 'none'`, `base-uri 'self'`, and explicit `frame-ancestors` preserving AI Studio preview embedding.
- **Verification**: Passed `security_headers_html`.

### Finding 5 — [MEDIUM] SSRF via HTTP Redirects & DNS Resolution in Public URL Inspector
- **Location**: `server/openmanus/browser_adapter.ts`, `server/security.ts`
- **Vulnerability**: Previously resolved/checked initial URLs without manual redirect re-validation or DNS resolution IP inspection.
- **Fix Implemented**: Implemented `validateExternalUrlWithDns()` (`dns.lookup(..., { all: true })` + `isBlockedIpAddress` covering loopback, RFC1918, CGNAT, link-local, and IPv4-mapped IPv6) and `redirect: 'manual'` hop validation (max 3 hops).
- **Verification**: Passed `ssrf_metadata_blocked` and `ssrf_loopback_blocked`.

### Finding 6 — [MEDIUM] Generated Website Preview Iframe Shared Origin Access
- **Location**: `src/components/WebsiteBuilderView.tsx`, `server.ts`
- **Vulnerability**: Preview iframe previously included `allow-same-origin`, letting AI/user-generated preview HTML interact with workspace APIs on the same origin.
- **Fix Implemented**: Removed `allow-same-origin` (`sandbox="allow-scripts allow-forms"`) and attached `Content-Security-Policy: ... connect-src 'none';` on `/api/projects/:id/preview/*`.
- **Verification**: Verified via `WebsiteBuilderView.tsx` sandbox attributes and `/api/projects/:id/preview/*` response CSP.

### Finding 7 — [LOW] Incomplete Symlink Escapes, Project File Caps & Binary Extension Blocking
- **Location**: `server/tools/filesystem.ts`
- **Vulnerability**: `createProjectDirectory`, `strReplaceProjectFile`, and `exportProjectAsZip` omitted `assertRealPathInsideBase()`; `writeProjectFile` had no total file-count cap and allowed uploading binary executable extensions (`.exe`, `.dll`, `.bat`, `.ps1`, etc.).
- **Fix Implemented**: Added `assertRealPathInsideBase` to all remaining filesystem operations, enforced `MAX_FILES_PER_PROJECT = 200`, and added `FORBIDDEN_WRITE_EXTENSIONS` rejection.
- **Verification**: Passed `path_traversal_blocked` and `executable_extension_rejected`.

### Finding 8 — [LOW] Unbounded In-Memory Rate-Limiter Map
- **Location**: `server/security.ts` (`createRateLimiter`)
- **Vulnerability**: Client IP bucket `Map` did not evict expired entries under sustained distinct-IP traffic.
- **Fix Implemented**: Added expired-bucket pruning whenever `buckets.size > 500`.

### Finding 9 — [LOW] Unhandled Express Body-Parser JSON Syntax Errors
- **Location**: `server.ts`
- **Vulnerability**: Malformed JSON bodies triggered Express's default error handler instead of returning sanitized JSON.
- **Fix Implemented**: Added terminal Express error middleware returning sanitized `{ error: 'Invalid JSON request body.' }` (`400`), `{ error: 'Request payload exceeds 4 MB limit.' }` (`413`), and `{ error: 'Internal server error.' }` (`500`).
- **Verification**: Passed `malformed_json_sanitized`.

### Finding 10 — [LOW] Broad Development CORS Origin Reflection
- **Location**: `server.ts`
- **Vulnerability**: Non-production CORS previously reflected arbitrary `Origin` headers.
- **Fix Implemented**: Restricted CORS reflection in all modes to `APP_URL`, `ALLOWED_ORIGINS`, and the active request host, with `Cache-Control: no-store` on `/api/*`.

### Finding 11 — [INFORMATIONAL] Missing CI/CD Security & Build Workflow
- **Location**: `.github/workflows/security-ci.yml`
- **Fix Implemented**: Added least-privilege (`permissions: { contents: read }`) GitHub Actions workflow executing `npm ci`, `npm run lint`, `npm run build`, and `npm audit --audit-level=high`.

### Finding 12 — [INFORMATIONAL] Environment & Runtime Operational Notes
- `WORKSPACE_ACCESS_KEY` is intentionally unset by default so local development and embedded AI Studio previews work without extra setup; public deployments should configure a strong `WORKSPACE_ACCESS_KEY` and `ALLOWED_ORIGINS`.
- PostgreSQL TLS uses `rejectUnauthorized: false` only for non-localhost `DATABASE_URL` hosts to support managed cloud PostgreSQL certificates without a bundled CA file.
- Node's `--permission` flag is marked experimental in Node 22; it adds defense-in-depth alongside minimal stripped `env`, non-shell `execFile`, and path containment.

---

## 5. Authentication & Authorization Review
- Server API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `WORKSPACE_ACCESS_KEY`) remain strictly server-side in `process.env`.
- No hardcoded secrets exist in repository files; `.env.example` contains empty/placeholder strings only.
- When `WORKSPACE_ACCESS_KEY` is set, every `/api/*` endpoint except `/api/health`, `/api/auth/status`, and `/api/auth/verify` rejects missing or invalid Bearer tokens with HTTP `401` using constant-time SHA-256 digest comparison (`safeCompareTokens`).

## 6. Injection, XSS, CSRF & SSRF Review
- **SQL Injection**: All PostgreSQL queries in `server/db/store.ts` use `$1, $2` parameterized bindings (`pg.Pool`).
- **Command Injection**: `server/tools/command_runner.ts` strictly invokes `execFile` (`shell: false`) with fixed allowlisted executables (`node`, `python3`), stripped environment, and `--permission` test confinement.
- **XSS**: `src/components/MarkdownRenderer.tsx` renders Markdown cleanly into React components with zero `dangerouslySetInnerHTML`, blocking `javascript:`, `data:`, and `vbscript:` links; generated website previews load inside a sandboxed `iframe` without `allow-same-origin`.
- **CSRF**: API authentication uses `Authorization: Bearer` headers kept strictly in JS memory rather than ambient cookies, neutralizing cross-site request forgery.
- **SSRF**: `validateExternalUrlWithDns` + manual redirect inspection blocks metadata endpoints (`169.254.169.254`), loopback (`127.0.0.1`, `::1`), RFC1918, CGNAT, and internal DNS targets.

## 7. Remaining Risks & Recommendations
1. On any public Render or cloud deployment, set a strong random `WORKSPACE_ACCESS_KEY` and explicit `ALLOWED_ORIGINS` environment variable.
2. In your GitHub repository CI/CD settings, enable branch protection requiring the `verify` job in `.github/workflows/security-ci.yml`.
3. Note that local sandbox execution relies on Node 22's experimental `--permission` flag; for untrusted multi-tenant code execution beyond single-workspace development, run workloads inside isolated OS/container sandboxes (e.g., gVisor or Firecracker microVMs).
