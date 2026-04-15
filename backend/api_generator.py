import json
import re
from collections import defaultdict


def normalize_path(path: str) -> str:
    """Replace numeric/UUID path segments with {id} or {hash}."""
    # Replace UUIDs
    path = re.sub(
        r"/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
        "/{id}",
        path,
        flags=re.IGNORECASE,
    )
    # Replace pure numbers
    path = re.sub(r"/\d+", "/{id}", path)
    # Replace common hash-like segments (32+ hex chars)
    path = re.sub(r"/[0-9a-f]{32,}", "/{hash}", path, flags=re.IGNORECASE)
    return path


def infer_type(value: str) -> dict:
    """Infer JSON schema type from a string value."""
    if value.isdigit():
        return {"type": "integer"}
    try:
        float(value)
        return {"type": "number"}
    except ValueError:
        pass
    if value.lower() in ("true", "false"):
        return {"type": "boolean"}
    return {"type": "string"}


def build_schema(value) -> dict:
    """Recursively build JSON schema from a value."""
    if isinstance(value, dict):
        props = {k: build_schema(v) for k, v in value.items()}
        return {"type": "object", "properties": props}
    elif isinstance(value, list):
        if value:
            return {"type": "array", "items": build_schema(value[0])}
        return {"type": "array", "items": {}}
    elif isinstance(value, bool):
        return {"type": "boolean"}
    elif isinstance(value, int):
        return {"type": "integer"}
    elif isinstance(value, float):
        return {"type": "number"}
    elif value is None:
        return {"nullable": True}
    else:
        return {"type": "string"}


def http_status_description(status: int) -> str:
    descriptions = {
        200: "OK",
        201: "Created",
        204: "No Content",
        301: "Moved Permanently",
        302: "Found",
        304: "Not Modified",
        400: "Bad Request",
        401: "Unauthorized",
        403: "Forbidden",
        404: "Not Found",
        405: "Method Not Allowed",
        409: "Conflict",
        422: "Unprocessable Entity",
        429: "Too Many Requests",
        500: "Internal Server Error",
        502: "Bad Gateway",
        503: "Service Unavailable",
    }
    return descriptions.get(status, "Response")


def generate_openapi_spec(requests: list[dict], title: str = "Captured API") -> dict:
    """
    Generate an OpenAPI 3.0 spec from captured requests.
    Groups by (method, normalized_path), extracts params/body/response schemas.
    Returns the spec as a dict.
    """
    paths: dict = defaultdict(lambda: defaultdict(dict))
    servers: set = set()

    for req in requests:
        # Only process API-like requests (skip images, CSS, JS, fonts)
        ct = (req.get("content_type") or "").lower()
        if any(x in ct for x in ["image/", "text/css", "javascript", "font/"]):
            continue
        # Skip HTML navigation requests without a body
        if "text/html" in ct and not req.get("request_body"):
            continue

        method = req["method"].lower()
        normalized = normalize_path(req["path"])

        # Build server URL
        scheme = "https" if "https" in req["url"] else "http"
        servers.add(f"{scheme}://{req['host']}")

        operation_id = (
            f"{method}_{normalized.replace('/', '_').replace('{', '').replace('}', '').strip('_')}"
        )

        operation: dict = {
            "summary": f"{req['method']} {normalized}",
            "operationId": operation_id,
            "parameters": [],
            "responses": {},
        }

        # Query parameters
        raw_qp = req.get("query_params", {})
        qp = raw_qp if isinstance(raw_qp, dict) else (json.loads(raw_qp) if raw_qp else {})
        for name, vals in qp.items():
            val = vals[0] if isinstance(vals, list) else vals
            operation["parameters"].append(
                {
                    "name": name,
                    "in": "query",
                    "schema": infer_type(str(val)),
                }
            )

        # Path parameters (from normalised path)
        for param in re.findall(r"\{(\w+)\}", normalized):
            if not any(
                p["name"] == param and p["in"] == "path"
                for p in operation["parameters"]
            ):
                operation["parameters"].append(
                    {
                        "name": param,
                        "in": "path",
                        "required": True,
                        "schema": {"type": "string"},
                    }
                )

        # Request body
        req_body = req.get("request_body")
        raw_req_headers = req.get("request_headers", {})
        req_headers = (
            raw_req_headers
            if isinstance(raw_req_headers, dict)
            else (json.loads(raw_req_headers) if raw_req_headers else {})
        )
        req_ct = req_headers.get("content-type", req_headers.get("Content-Type", ""))

        if req_body and method in ("post", "put", "patch"):
            if "json" in req_ct.lower():
                try:
                    parsed = json.loads(req_body)
                    operation["requestBody"] = {
                        "content": {
                            "application/json": {
                                "schema": build_schema(parsed),
                                "example": parsed,
                            }
                        }
                    }
                except Exception:
                    operation["requestBody"] = {
                        "content": {
                            "application/json": {"schema": {"type": "object"}}
                        }
                    }
            elif "form" in req_ct.lower():
                operation["requestBody"] = {
                    "content": {
                        "application/x-www-form-urlencoded": {
                            "schema": {"type": "object"}
                        }
                    }
                }

        # Response
        status = str(req["response_status"])
        resp_body = req.get("response_body")
        resp_ct = (req.get("content_type") or "").lower()

        response_obj: dict = {
            "description": http_status_description(req["response_status"])
        }
        if resp_body and "json" in resp_ct:
            try:
                parsed_resp = json.loads(resp_body)
                response_obj["content"] = {
                    "application/json": {
                        "schema": build_schema(parsed_resp),
                        "example": parsed_resp if len(resp_body) < 2000 else None,
                    }
                }
            except Exception:
                pass

        operation["responses"][status] = response_obj

        # Merge: preserve existing operation, only update responses
        existing = paths[normalized][method]
        if existing:
            existing.get("responses", {}).update(operation.get("responses", {}))
        else:
            paths[normalized][method] = operation

    spec = {
        "openapi": "3.0.0",
        "info": {"title": title, "version": "1.0.0"},
        "servers": [{"url": s} for s in sorted(servers)],
        "paths": {path: dict(methods) for path, methods in paths.items()},
    }

    return spec
