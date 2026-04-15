# Web Analyser

A local web traffic analysis tool that intercepts HTTP/S requests from any website, detects security vulnerabilities, identifies authentication mechanisms, and reverse-engineers API contracts — all in real time.

---

## What it does

You point it at a URL, log in normally in the browser it opens, and it captures everything happening under the hood:

- **Live traffic capture** — every request and response streamed to the UI in real time
- **Auth detection** — automatically identifies JWT tokens, Bearer tokens, API keys, session cookies, and Basic auth; decodes JWT payloads without verifying the signature so you can see exactly what claims the server issues
- **Vulnerability scanning** — 15 rule-based checks covering injection, broken auth, insecure transport, exposed secrets, CORS misconfiguration, and more
- **API spec generation** — builds an OpenAPI 3.0 spec from observed traffic that you can download as JSON or YAML and use as the foundation for an API client or documentation

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                        Browser                          │
│         (Chrome launched with --proxy-server)           │
└────────────────────────┬────────────────────────────────┘
                         │ HTTP/S traffic
                         ▼
┌─────────────────────────────────────────────────────────┐
│               mitmproxy  (port 8080)                    │
│   CaptureAddon → save_request() → detect_auth()         │
│               threading.Queue                           │
└────────────────────────┬────────────────────────────────┘
                         │ flow events
                         ▼
┌─────────────────────────────────────────────────────────┐
│           FastAPI backend  (port 8000)                  │
│  broadcast loop → WebSocket → REST endpoints            │
│                 SQLite (WAL)                            │
└────────────────────────┬────────────────────────────────┘
                         │ REST + WebSocket
                         ▼
┌─────────────────────────────────────────────────────────┐
│         React frontend  (port 5173)                     │
│  Sessions │ Request list │ Detail / Auth / Vuln / API   │
└─────────────────────────────────────────────────────────┘
```

mitmproxy runs in a background thread with its own asyncio event loop, completely isolated from FastAPI's event loop. A `threading.Queue` bridges the two safely.

---

## Tech stack

| Layer | Technology |
|---|---|
| Proxy | [mitmproxy](https://mitmproxy.org/) 10+ |
| Backend | [FastAPI](https://fastapi.tiangolo.com/) + [uvicorn](https://www.uvicorn.org/) |
| Storage | SQLite (WAL journal mode) |
| Frontend | React 18 + TypeScript + [Vite](https://vitejs.dev/) + Tailwind CSS |
| Icons | [Lucide React](https://lucide.dev/) |

---

## Prerequisites

- **Python 3.11+**
- **Node.js 18+** and npm
- **Google Chrome** (recommended for proxy support with `--ignore-certificate-errors`)

---

## Quick start

```bash
git clone <repo-url>
cd web-analyser
./start.sh
```

The script:
1. Creates a Python virtualenv at `backend/.venv` and installs dependencies
2. Installs frontend npm packages (skipped if `node_modules` already exists)
3. Starts the FastAPI backend on `http://localhost:8000`
4. Starts the Vite dev server on `http://localhost:5173`
5. Opens `http://localhost:5173` in your default browser

---

## HTTPS setup (one-time)

mitmproxy generates its own CA certificate to decrypt HTTPS traffic. The first time you capture HTTPS you need to trust it:

**macOS (system-wide):**
```bash
sudo security add-trusted-cert -d -r trustRoot \
  -k /Library/Keychains/System.keychain \
  ~/.mitmproxy/mitmproxy-ca-cert.pem
```

**Chrome only (no sudo required):**
Go to `chrome://settings/certificates` → Authorities → Import → select `~/.mitmproxy/mitmproxy-ca-cert.pem` → check "Trust this certificate for identifying websites".

The cert is regenerated if you delete `~/.mitmproxy/`. You only need to do this once per machine.

---

## Usage

### 1. Create a session

Click **New Session** in the left sidebar. Give it a name (e.g. `GitHub Login`) and the URL you want to analyse (e.g. `https://github.com`).

### 2. Start the session

Click **Start** in the header. This:
- Starts the mitmproxy proxy on port 8080 (auto-finds a free port if 8080 is taken)
- Launches Chrome with `--proxy-server=http://127.0.0.1:8080 --ignore-certificate-errors`
- Connects the WebSocket so the UI updates in real time

### 3. Browse and log in

Use the browser normally. Every request appears in the middle panel as it happens. Requests carrying auth tokens show a lock icon.

### 4. Analyse

| Button | What it does |
|---|---|
| **Auth** | Session-level auth summary — detected schemes, decoded JWT sample, count of authenticated requests |
| **Scan** | Runs all 15 vulnerability checks against every captured request |
| **API** | Generates and displays an OpenAPI 3.0 spec; download as JSON or YAML |

### 5. Stop the session

Click **Stop** in the header. The proxy and browser process are shut down; captured data remains in the database.

---

## Request list

- **Filter bar** — search by URL, path, host, or method
- **Method pills** — ALL / GET / POST / PUT / DELETE / PATCH
- **Status pills** — ALL / 2xx / 3xx / 4xx / 5xx
- **Lock toggle** — show only requests that carry auth tokens

Click any row to open the detail panel on the right.

---

## Request detail tabs

| Tab | Contents |
|---|---|
| **Request** | Full URL, method, query parameters, headers, body (JSON pretty-printed) |
| **Response** | Status code, headers, body |
| **Auth** | Decoded auth tokens found in this request — JWT claims, expiry, algorithm, security warnings |
| **Timing** | Response time in ms with visual indicator |
| **Raw** | Raw HTTP request and response text |

---

## Auth detection

Scanned locations, in order:

| Location | Examples |
|---|---|
| `Authorization` header | `Bearer <jwt>`, `Token <token>`, `Basic <b64>` |
| Other auth headers | `X-API-Key`, `X-Auth-Token`, `X-Access-Token` |
| `Cookie` header | JWT-shaped values; cookies named `token`, `auth_token`, `jwt`, `access_token`, etc. |
| Query parameters | `?token=`, `?access_token=`, `?api_key=`, etc. |

For every JWT found, the tool decodes the header and payload (no signature verification — this is traffic analysis, not validation) and surfaces:

- Algorithm (`alg`) — flags `none` as a critical warning
- Subject (`sub`), issuer (`iss`), audience (`aud`)
- Issued at / expires at — flags expired tokens that are still being accepted
- Missing `exp` claim — flags tokens that never expire

The **Auth Summary** panel (`Auth` button) gives a session-level view: which schemes were detected, how many requests are authenticated vs total, and one representative decoded sample per scheme.

---

## Vulnerability checks

| # | Category | Check |
|---|---|---|
| 1 | Transport Security | HTTP instead of HTTPS |
| 2 | Sensitive Data Exposure | Passwords / secrets in URL query parameters |
| 3 | Security Headers | Missing X-Frame-Options, CSP, HSTS, X-Content-Type-Options, X-XSS-Protection |
| 4 | Insecure Cookies | Cookies missing `HttpOnly` or `Secure` flag |
| 5 | CORS Misconfiguration | `Access-Control-Allow-Origin: *` with credentials |
| 6 | Injection | SQL keywords in request parameters |
| 7 | XSS | `<script>`, `javascript:`, event handlers in request parameters |
| 8 | Sensitive Data Exposure | Passwords, private keys, AWS access keys, JWTs in response bodies |
| 9 | Information Disclosure | Stack traces, SQL errors, debug output in responses |
| 10 | Access Control | 401/403 responses on sensitive paths |
| 11 | CSRF | POST/PUT/DELETE requests missing CSRF tokens |
| 12 | Open Redirect | `Location` header pointing to a different domain |
| 13 | Sensitive File Exposure | `/.env`, `/.git`, `/wp-config.php`, etc. returning 200 |
| 14 | Broken Authentication | JWT with `alg:none`, no expiry claim, or using a weak HMAC |
| 15 | Information Disclosure | Server / X-Powered-By headers exposing version numbers |

Severity levels: **Critical** → **High** → **Medium** → **Low** → **Info**

---

## API spec generation

After capturing traffic, clicking **API** builds an OpenAPI 3.0 specification:

- Groups requests by `(method, normalised path)` — `/users/123` becomes `/users/{id}`
- Extracts query parameters and infers their JSON Schema types
- Extracts path parameters from normalised segments
- Builds request body schemas from JSON payloads
- Builds response schemas from JSON responses
- Merges duplicate operations (preserves first, merges response codes)
- Skips static assets (images, CSS, fonts, plain HTML navigation)

Download as **JSON** or **YAML**. The YAML file is named `<session-name>_openapi.yaml`.

---

## REST API reference

The backend exposes these endpoints directly at `http://localhost:8000`:

```
POST   /sessions                       Create a session
GET    /sessions                       List all sessions
GET    /sessions/{id}                  Get a session
DELETE /sessions/{id}                  Delete a session and all its data
POST   /sessions/{id}/start            Start proxy + launch browser
POST   /sessions/{id}/stop             Stop proxy + browser
GET    /sessions/{id}/requests         Paginated request list  ?limit=&offset=
GET    /requests/{id}                  Single request with auth tokens
GET    /sessions/{id}/analyze          Run vulnerability scan
GET    /sessions/{id}/auth-summary     Auth token summary for the session
GET    /sessions/{id}/api-spec         OpenAPI 3.0 spec (JSON)
GET    /sessions/{id}/api-spec/yaml    OpenAPI 3.0 spec (YAML download)
WS     /ws/{session_id}                Real-time request stream
```

Interactive docs: `http://localhost:8000/docs`

---

## Project structure

```
web-analyser/
├── start.sh                    # One-command launcher
├── .gitignore
├── README.md
│
├── backend/
│   ├── main.py                 # FastAPI app, all endpoints, WebSocket broadcaster
│   ├── proxy_manager.py        # mitmproxy in background thread + threading.Queue bridge
│   ├── auth_detector.py        # JWT/token detection and decoding
│   ├── vulnerability.py        # 15 vulnerability check functions
│   ├── api_generator.py        # OpenAPI 3.0 spec builder
│   ├── database.py             # SQLite wrapper (WAL mode)
│   ├── models.py               # Pydantic request/response models
│   └── requirements.txt
│
└── frontend/
    ├── src/
    │   ├── App.tsx             # Root state, layout, WebSocket wiring
    │   ├── api.ts              # Fetch helpers + WebSocketManager
    │   ├── types.ts            # TypeScript interfaces
    │   └── components/
    │       ├── Header.tsx          # Top bar with start/stop
    │       ├── SessionPanel.tsx    # Left sidebar + new session modal
    │       ├── RequestList.tsx     # Middle panel with filters
    │       ├── RequestDetail.tsx   # Right panel — Request/Response/Auth/Timing/Raw tabs
    │       ├── AuthSummary.tsx     # Session-level auth analysis panel
    │       ├── VulnerabilityReport.tsx  # Vulnerability findings list
    │       └── ApiSpecViewer.tsx   # OpenAPI spec viewer + download
    ├── package.json
    ├── vite.config.ts          # Dev proxy: /api → :8000, /ws → :8000
    ├── tailwind.config.js
    ├── tsconfig.json
    └── index.html
```

---

## Data storage

All captured data is stored in `backend/traffic.db` (SQLite, WAL mode). The database is created automatically on first run and is excluded from version control.

Tables:

| Table | Contents |
|---|---|
| `sessions` | Name, URL, created timestamp, active flag |
| `requests` | Full request/response pairs — headers, bodies, timing |
| `auth_tokens` | Detected tokens per request — type, location, decoded JWT payload |
| `vulnerabilities` | Findings from the last vulnerability scan per session |

To reset all data, delete `backend/traffic.db` (and the `*.db-shm` / `*.db-wal` WAL files alongside it). The database is recreated on the next start.

---

## Security notes

- The proxy listens on `127.0.0.1` only — it is not exposed to your network
- Captured traffic (including credentials and tokens) is stored locally in `backend/traffic.db` — treat it as sensitive and do not commit it
- This tool is intended for **your own websites** or **sites you have explicit permission to test**
- The mitmproxy CA certificate should only be trusted on machines used for testing — remove it when no longer needed

---

## Troubleshooting

**Proxy fails to start (`RuntimeError: no running event loop`)**
This was a known issue on first release and has been fixed. If you see it, make sure you are running the latest code.

**HTTPS traffic not captured / certificate errors in browser**
Run the one-time CA trust command listed in the [HTTPS setup](#https-setup-one-time) section above.

**Chrome not found / browser does not open with proxy**
The launcher looks for Chrome at `/Applications/Google Chrome.app`. If you use Chromium or a different path, you can edit the `chrome_paths` list in `backend/main.py`. As a fallback it calls `open <url>` but that browser will not route through the proxy.

**Port 8080 already in use**
The backend automatically scans ports 8080–8179 and picks the first free one. The chosen port is shown in the start response and in the backend logs.

**Frontend shows stale data after restarting the backend**
Refresh the browser tab. The WebSocket reconnects automatically within 3 seconds.
