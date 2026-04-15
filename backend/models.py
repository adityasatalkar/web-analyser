from pydantic import BaseModel


class SessionCreate(BaseModel):
    name: str
    url: str


class Session(BaseModel):
    id: int
    name: str
    url: str
    created_at: str
    request_count: int = 0
    is_active: bool = False


class CapturedRequest(BaseModel):
    id: int
    session_id: int
    timestamp: str
    method: str
    url: str
    host: str
    path: str
    query_params: dict
    request_headers: dict
    request_body: str | None
    response_status: int
    response_headers: dict
    response_body: str | None
    response_time_ms: float
    content_type: str | None


class VulnerabilityFinding(BaseModel):
    id: str
    session_id: int
    request_id: int | None
    severity: str  # critical, high, medium, low, info
    category: str
    title: str
    description: str
    evidence: str
    recommendation: str
    url: str | None = None
