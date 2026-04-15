"""
Auth token detection for captured HTTP requests.

Detects JWT, Bearer tokens, API keys, session cookies, and Basic auth.
For JWTs, decodes the header and payload (no signature verification needed —
we're doing traffic analysis, not validation).
"""

import base64
import json
import re
from datetime import datetime, timezone
from typing import Any

# A JWT has three base64url parts separated by dots.
# The header always starts with "eyJ" (base64url of '{"').
_JWT_RE = re.compile(
    r"(eyJ[A-Za-z0-9_-]+)"   # header
    r"\."
    r"([A-Za-z0-9_-]+)"       # payload
    r"\."
    r"([A-Za-z0-9_-]*)"       # signature (may be empty for alg:none)
)

# Header names that commonly carry auth tokens (lowercase for comparison)
_AUTH_HEADERS = {
    "x-auth-token", "x-access-token", "x-api-key", "api-key",
    "x-token", "token", "x-user-token", "x-session-token",
    "x-amz-security-token", "x-custom-auth",
}

# Cookie names that often carry session/auth tokens (lowercase)
_AUTH_COOKIES = {
    "token", "access_token", "auth_token", "jwt", "bearer", "auth",
    "id_token", "refresh_token", "session_token", "user_token",
    "authtoken", "accesstoken",
}

# Query parameter names that may carry tokens (lowercase)
_AUTH_PARAMS = {
    "token", "access_token", "api_key", "apikey", "auth",
    "jwt", "bearer", "key", "id_token",
}


# ---------------------------------------------------------------------------
# JWT helpers
# ---------------------------------------------------------------------------

def _b64url_decode(data: str) -> bytes:
    padding = 4 - len(data) % 4
    if padding != 4:
        data += "=" * padding
    return base64.urlsafe_b64decode(data)


def _decode_jwt(token: str) -> dict[str, Any] | None:
    """Decode a JWT without verifying the signature. Returns None if not a JWT."""
    m = _JWT_RE.fullmatch(token.strip())
    if not m:
        return None
    h_raw, p_raw, _ = m.groups()
    try:
        header = json.loads(_b64url_decode(h_raw))
        payload = json.loads(_b64url_decode(p_raw))
    except Exception:
        return None

    result: dict[str, Any] = {
        "is_jwt": True,
        "algorithm": header.get("alg"),
        "decoded_header": header,
        "decoded_payload": payload,
        "subject": payload.get("sub"),
        "issuer": payload.get("iss"),
        "audience": payload.get("aud"),
        "issued_at": None,
        "expires_at": None,
        "is_expired": None,
        "warnings": [],
    }

    now = datetime.now(timezone.utc).timestamp()

    if "iat" in payload:
        try:
            result["issued_at"] = datetime.fromtimestamp(
                payload["iat"], tz=timezone.utc
            ).isoformat()
        except Exception:
            pass

    if "exp" in payload:
        try:
            exp_dt = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
            result["expires_at"] = exp_dt.isoformat()
            result["is_expired"] = payload["exp"] < now
        except Exception:
            pass
    else:
        result["warnings"].append("No expiry (exp) claim — token never expires")

    alg = header.get("alg", "")
    if alg.lower() == "none":
        result["warnings"].append('Algorithm is "none" — signature not verified by server')
    if alg.startswith("HS") and len(token) < 120:
        result["warnings"].append("Short HMAC signature — may indicate a weak secret")
    if result.get("is_expired"):
        result["warnings"].append("Token is expired but was still accepted by the server")

    return result


def _preview(value: str, n: int = 48) -> str:
    return value if len(value) <= n else value[:n] + "..."


# ---------------------------------------------------------------------------
# Auth detection
# ---------------------------------------------------------------------------

def detect_auth(request: dict) -> list[dict]:
    """
    Scan one captured request dict and return a list of auth token findings.
    There may be more than one (e.g. Authorization header AND an auth cookie).
    Each finding is a flat dict ready to be stored in the auth_tokens table.
    """
    findings: list[dict] = []
    req_id = request.get("id")
    sess_id = request.get("session_id")

    headers: dict = request.get("request_headers") or {}
    if isinstance(headers, str):
        try:
            headers = json.loads(headers)
        except Exception:
            headers = {}

    query_params: dict = request.get("query_params") or {}
    if isinstance(query_params, str):
        try:
            query_params = json.loads(query_params)
        except Exception:
            query_params = {}

    def _base(token_type: str, location: str, header_name: str, preview: str) -> dict:
        return {
            "request_id": req_id,
            "session_id": sess_id,
            "token_type": token_type,
            "location": location,
            "header_name": header_name,
            "value_preview": preview,
            "is_jwt": False,
            "decoded_header": None,
            "decoded_payload": None,
            "algorithm": None,
            "is_expired": None,
            "issued_at": None,
            "expires_at": None,
            "subject": None,
            "issuer": None,
            "warnings": [],
        }

    # ── 1. Authorization header ────────────────────────────────────────────
    auth_val = next(
        (v for k, v in headers.items() if k.lower() == "authorization"),
        None,
    )
    if auth_val:
        finding = _parse_auth_header(auth_val, "Authorization", req_id, sess_id)
        if finding:
            findings.append(finding)

    # ── 2. Other known auth headers ────────────────────────────────────────
    for name, value in headers.items():
        if name.lower() == "authorization":
            continue
        if name.lower() in _AUTH_HEADERS:
            jwt_info = _decode_jwt(value)
            if jwt_info:
                f = _base("jwt", "header", name, _preview(value))
                f.update(jwt_info)
            else:
                f = _base("api_key", "header", name, _preview(value))
            findings.append(f)

    # ── 3. Cookie header ──────────────────────────────────────────────────
    cookie_val = next(
        (v for k, v in headers.items() if k.lower() == "cookie"),
        "",
    )
    for part in cookie_val.split(";"):
        part = part.strip()
        if "=" not in part:
            continue
        cname, _, cvalue = part.partition("=")
        cname = cname.strip()
        cvalue = cvalue.strip()
        if not cvalue or len(cvalue) < 8:
            continue

        jwt_info = _decode_jwt(cvalue)
        if jwt_info:
            f = _base("jwt_cookie", "cookie", cname, _preview(cvalue))
            f.update(jwt_info)
            findings.append(f)
        elif cname.lower() in _AUTH_COOKIES:
            findings.append(_base("session_cookie", "cookie", cname, _preview(cvalue)))

    # ── 4. Query parameters ───────────────────────────────────────────────
    for pname, pvalue in query_params.items():
        if isinstance(pvalue, list):
            pvalue = pvalue[0] if pvalue else ""
        pvalue = str(pvalue)
        if pname.lower() not in _AUTH_PARAMS or len(pvalue) < 8:
            continue
        jwt_info = _decode_jwt(pvalue)
        if jwt_info:
            f = _base("jwt", "query_param", pname, _preview(pvalue))
            f.update(jwt_info)
        else:
            f = _base("api_key", "query_param", pname, _preview(pvalue))
        findings.append(f)

    return findings


def _parse_auth_header(
    value: str, header_name: str, req_id: Any, sess_id: Any
) -> dict | None:
    def _base(token_type: str, preview: str) -> dict:
        return {
            "request_id": req_id,
            "session_id": sess_id,
            "token_type": token_type,
            "location": "header",
            "header_name": header_name,
            "value_preview": preview,
            "is_jwt": False,
            "decoded_header": None,
            "decoded_payload": None,
            "algorithm": None,
            "is_expired": None,
            "issued_at": None,
            "expires_at": None,
            "subject": None,
            "issuer": None,
            "warnings": [],
        }

    parts = value.strip().split(" ", 1)

    # Bare token (no scheme prefix)
    if len(parts) == 1:
        jwt_info = _decode_jwt(parts[0])
        if jwt_info:
            f = _base("jwt", _preview(value))
            f.update(jwt_info)
            return f
        return None

    scheme, token = parts[0].lower(), parts[1]

    if scheme == "bearer":
        jwt_info = _decode_jwt(token)
        if jwt_info:
            f = _base("jwt", f"Bearer {_preview(token)}")
            f.update(jwt_info)
        else:
            f = _base("bearer_token", f"Bearer {_preview(token)}")
        return f

    if scheme == "basic":
        try:
            decoded = base64.b64decode(token).decode("utf-8", errors="replace")
            username = decoded.split(":")[0] if ":" in decoded else decoded
        except Exception:
            username = "(decode error)"
        f = _base("basic_auth", f"Basic — user: {username}")
        f["decoded_payload"] = {"username": username}
        return f

    if scheme == "token":
        jwt_info = _decode_jwt(token)
        if jwt_info:
            f = _base("jwt", f"Token {_preview(token)}")
            f.update(jwt_info)
        else:
            f = _base("token", f"Token {_preview(token)}")
        return f

    # Unknown scheme — try JWT decode anyway
    jwt_info = _decode_jwt(token)
    if jwt_info:
        f = _base("jwt", f"{parts[0]} {_preview(token)}")
        f.update(jwt_info)
        return f

    return _base("custom", f"{parts[0]} {_preview(token)}")


# ---------------------------------------------------------------------------
# Session-level summary
# ---------------------------------------------------------------------------

def build_auth_summary(auth_tokens: list[dict], total_requests: int) -> dict:
    """
    Given all auth_token rows for a session, return a human-readable summary.
    """
    if not auth_tokens:
        return {
            "uses_auth": False,
            "schemes": [],
            "authenticated_request_count": 0,
            "total_request_count": total_requests,
            "token_types": {},
            "sample_tokens": [],
            "first_auth_request_id": None,
        }

    unique_req_ids = {t["request_id"] for t in auth_tokens}
    type_counts: dict[str, int] = {}
    seen_types: set[str] = set()
    samples: list[dict] = []

    for t in auth_tokens:
        tt = t["token_type"]
        type_counts[tt] = type_counts.get(tt, 0) + 1
        if tt not in seen_types:
            seen_types.add(tt)
            samples.append(t)

    # Human-readable scheme names
    _labels = {
        "jwt": "JWT (Bearer)",
        "jwt_cookie": "JWT (Cookie)",
        "bearer_token": "Bearer Token",
        "basic_auth": "Basic Auth",
        "session_cookie": "Session Cookie",
        "api_key": "API Key",
        "token": "Token",
        "custom": "Custom Auth",
    }
    schemes = list({_labels.get(t["token_type"], t["token_type"]) for t in auth_tokens})

    return {
        "uses_auth": True,
        "schemes": sorted(schemes),
        "authenticated_request_count": len(unique_req_ids),
        "total_request_count": total_requests,
        "token_types": type_counts,
        "sample_tokens": samples[:3],   # at most 3 representative samples
        "first_auth_request_id": min(unique_req_ids),
    }
