import sqlite3
import json
from datetime import datetime, timezone


CREATE_SESSIONS_TABLE = """
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_active INTEGER DEFAULT 0
);
"""

CREATE_REQUESTS_TABLE = """
CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    timestamp TEXT NOT NULL,
    method TEXT NOT NULL,
    url TEXT NOT NULL,
    host TEXT NOT NULL,
    path TEXT NOT NULL,
    query_params TEXT NOT NULL,
    request_headers TEXT NOT NULL,
    request_body TEXT,
    response_status INTEGER NOT NULL,
    response_headers TEXT NOT NULL,
    response_body TEXT,
    response_time_ms REAL NOT NULL,
    content_type TEXT,
    FOREIGN KEY (session_id) REFERENCES sessions(id)
);
"""

CREATE_VULNERABILITIES_TABLE = """
CREATE TABLE IF NOT EXISTS vulnerabilities (
    id TEXT PRIMARY KEY,
    session_id INTEGER NOT NULL,
    request_id INTEGER,
    severity TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    evidence TEXT NOT NULL,
    recommendation TEXT NOT NULL,
    url TEXT,
    FOREIGN KEY (session_id) REFERENCES sessions(id)
);
"""

CREATE_AUTH_TOKENS_TABLE = """
CREATE TABLE IF NOT EXISTS auth_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    request_id INTEGER NOT NULL,
    token_type TEXT NOT NULL,
    location TEXT NOT NULL,
    header_name TEXT,
    value_preview TEXT,
    is_jwt INTEGER DEFAULT 0,
    decoded_header TEXT,
    decoded_payload TEXT,
    algorithm TEXT,
    is_expired INTEGER,
    issued_at TEXT,
    expires_at TEXT,
    subject TEXT,
    issuer TEXT,
    warnings TEXT,
    FOREIGN KEY (session_id) REFERENCES sessions(id),
    FOREIGN KEY (request_id) REFERENCES requests(id)
);
"""


def _get_conn(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db(db_path: str) -> None:
    """Create all tables if they do not exist."""
    with _get_conn(db_path) as conn:
        conn.execute(CREATE_SESSIONS_TABLE)
        conn.execute(CREATE_REQUESTS_TABLE)
        conn.execute(CREATE_VULNERABILITIES_TABLE)
        conn.execute(CREATE_AUTH_TOKENS_TABLE)
        conn.commit()
    print(f"[database] Initialized DB at {db_path}")


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------

def save_session(db_path: str, name: str, url: str) -> int:
    """Insert a new session and return its id."""
    created_at = datetime.now(timezone.utc).isoformat()
    with _get_conn(db_path) as conn:
        cur = conn.execute(
            "INSERT INTO sessions (name, url, created_at, is_active) VALUES (?, ?, ?, 0)",
            (name, url, created_at),
        )
        conn.commit()
        return cur.lastrowid


def get_sessions(db_path: str) -> list[dict]:
    """Return all sessions with their request counts."""
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            """
            SELECT s.id, s.name, s.url, s.created_at, s.is_active,
                   COUNT(r.id) AS request_count
            FROM sessions s
            LEFT JOIN requests r ON r.session_id = s.id
            GROUP BY s.id
            ORDER BY s.id DESC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def get_session(db_path: str, session_id: int) -> dict | None:
    """Return a single session dict or None."""
    with _get_conn(db_path) as conn:
        row = conn.execute(
            """
            SELECT s.id, s.name, s.url, s.created_at, s.is_active,
                   COUNT(r.id) AS request_count
            FROM sessions s
            LEFT JOIN requests r ON r.session_id = s.id
            WHERE s.id = ?
            GROUP BY s.id
            """,
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def update_session_active(db_path: str, session_id: int, is_active: bool) -> None:
    with _get_conn(db_path) as conn:
        conn.execute(
            "UPDATE sessions SET is_active = ? WHERE id = ?",
            (1 if is_active else 0, session_id),
        )
        conn.commit()


def delete_session(db_path: str, session_id: int) -> None:
    """Delete a session and its associated data."""
    with _get_conn(db_path) as conn:
        conn.execute("DELETE FROM vulnerabilities WHERE session_id = ?", (session_id,))
        conn.execute("DELETE FROM auth_tokens WHERE session_id = ?", (session_id,))
        conn.execute("DELETE FROM requests WHERE session_id = ?", (session_id,))
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        conn.commit()


# ---------------------------------------------------------------------------
# Requests
# ---------------------------------------------------------------------------

def save_request(db_path: str, data: dict) -> int:
    """Insert a captured request and return its id."""
    with _get_conn(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO requests (
                session_id, timestamp, method, url, host, path,
                query_params, request_headers, request_body,
                response_status, response_headers, response_body,
                response_time_ms, content_type
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["session_id"],
                data["timestamp"],
                data["method"],
                data["url"],
                data["host"],
                data["path"],
                data["query_params"] if isinstance(data["query_params"], str) else json.dumps(data["query_params"]),
                data["request_headers"] if isinstance(data["request_headers"], str) else json.dumps(data["request_headers"]),
                data.get("request_body"),
                data["response_status"],
                data["response_headers"] if isinstance(data["response_headers"], str) else json.dumps(data["response_headers"]),
                data.get("response_body"),
                data["response_time_ms"],
                data.get("content_type"),
            ),
        )
        conn.commit()
        return cur.lastrowid


def _deserialize_request(row: sqlite3.Row) -> dict:
    d = dict(row)
    for field in ("query_params", "request_headers", "response_headers"):
        if isinstance(d.get(field), str):
            try:
                d[field] = json.loads(d[field])
            except Exception:
                d[field] = {}
    return d


def get_requests(
    db_path: str, session_id: int, limit: int = 100, offset: int = 0
) -> tuple[list[dict], int]:
    """Return paginated requests and the total count for the session."""
    with _get_conn(db_path) as conn:
        total = conn.execute(
            "SELECT COUNT(*) FROM requests WHERE session_id = ?", (session_id,)
        ).fetchone()[0]
        rows = conn.execute(
            """
            SELECT r.*,
                EXISTS(SELECT 1 FROM auth_tokens a WHERE a.request_id = r.id) AS has_auth
            FROM requests r
            WHERE r.session_id = ?
            ORDER BY r.id DESC
            LIMIT ? OFFSET ?
            """,
            (session_id, limit, offset),
        ).fetchall()
    return [_deserialize_request(r) for r in rows], total


def get_request(db_path: str, request_id: int) -> dict | None:
    with _get_conn(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM requests WHERE id = ?", (request_id,)
        ).fetchone()
    return _deserialize_request(row) if row else None


# ---------------------------------------------------------------------------
# Vulnerabilities
# ---------------------------------------------------------------------------

def save_vulnerability(db_path: str, finding: dict) -> None:
    with _get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO vulnerabilities (
                id, session_id, request_id, severity, category,
                title, description, evidence, recommendation, url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                finding["id"],
                finding["session_id"],
                finding.get("request_id"),
                finding["severity"],
                finding["category"],
                finding["title"],
                finding["description"],
                finding["evidence"],
                finding["recommendation"],
                finding.get("url"),
            ),
        )
        conn.commit()


def get_vulnerabilities(db_path: str, session_id: int) -> list[dict]:
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM vulnerabilities WHERE session_id = ? ORDER BY severity",
            (session_id,),
        ).fetchall()
    return [dict(row) for row in rows]


def delete_vulnerabilities(db_path: str, session_id: int) -> None:
    with _get_conn(db_path) as conn:
        conn.execute("DELETE FROM vulnerabilities WHERE session_id = ?", (session_id,))
        conn.commit()


# ---------------------------------------------------------------------------
# Auth tokens
# ---------------------------------------------------------------------------

def save_auth_tokens(db_path: str, findings: list[dict]) -> None:
    """Bulk-insert auth token findings for a request."""
    if not findings:
        return
    with _get_conn(db_path) as conn:
        for f in findings:
            conn.execute(
                """
                INSERT INTO auth_tokens (
                    session_id, request_id, token_type, location, header_name,
                    value_preview, is_jwt, decoded_header, decoded_payload,
                    algorithm, is_expired, issued_at, expires_at,
                    subject, issuer, warnings
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f["session_id"],
                    f["request_id"],
                    f["token_type"],
                    f["location"],
                    f.get("header_name"),
                    f.get("value_preview"),
                    1 if f.get("is_jwt") else 0,
                    json.dumps(f["decoded_header"]) if f.get("decoded_header") else None,
                    json.dumps(f["decoded_payload"]) if f.get("decoded_payload") else None,
                    f.get("algorithm"),
                    (1 if f["is_expired"] else 0) if f.get("is_expired") is not None else None,
                    f.get("issued_at"),
                    f.get("expires_at"),
                    f.get("subject"),
                    f.get("issuer"),
                    json.dumps(f.get("warnings") or []),
                ),
            )
        conn.commit()


def _deserialize_auth_token(row: sqlite3.Row) -> dict:
    d = dict(row)
    for field in ("decoded_header", "decoded_payload", "warnings"):
        if isinstance(d.get(field), str):
            try:
                d[field] = json.loads(d[field])
            except Exception:
                d[field] = None
    return d


def get_auth_tokens_for_request(db_path: str, request_id: int) -> list[dict]:
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM auth_tokens WHERE request_id = ?", (request_id,)
        ).fetchall()
    return [_deserialize_auth_token(r) for r in rows]


def get_auth_tokens_for_session(db_path: str, session_id: int) -> list[dict]:
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM auth_tokens WHERE session_id = ? ORDER BY request_id",
            (session_id,),
        ).fetchall()
    return [_deserialize_auth_token(r) for r in rows]
