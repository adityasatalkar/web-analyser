export interface Session {
  id: number;
  name: string;
  url: string;
  created_at: string;
  request_count: number;
  is_active: boolean;
}

export interface AuthToken {
  id: number;
  session_id: number;
  request_id: number;
  token_type: string;        // jwt, jwt_cookie, bearer_token, basic_auth, session_cookie, api_key, token, custom
  location: string;          // header, cookie, query_param
  header_name: string | null;
  value_preview: string | null;
  is_jwt: boolean;
  decoded_header: Record<string, unknown> | null;
  decoded_payload: Record<string, unknown> | null;
  algorithm: string | null;
  is_expired: boolean | null;
  issued_at: string | null;
  expires_at: string | null;
  subject: string | null;
  issuer: string | null;
  warnings: string[];
}

export interface AuthSummary {
  uses_auth: boolean;
  schemes: string[];
  authenticated_request_count: number;
  total_request_count: number;
  token_types: Record<string, number>;
  sample_tokens: AuthToken[];
  first_auth_request_id: number | null;
}

export interface CapturedRequest {
  id: number;
  session_id: number;
  timestamp: string;
  method: string;
  url: string;
  host: string;
  path: string;
  query_params: Record<string, string[]>;
  request_headers: Record<string, string>;
  request_body: string | null;
  response_status: number;
  response_headers: Record<string, string>;
  response_body: string | null;
  response_time_ms: number;
  content_type: string | null;
  has_auth?: boolean;        // set by list endpoint (LEFT JOIN)
  auth_tokens?: AuthToken[]; // set by detail endpoint
}

export interface VulnerabilityFinding {
  id: string;
  session_id: number;
  request_id: number | null;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  category: string;
  title: string;
  description: string;
  evidence: string;
  recommendation: string;
  url?: string;
}

export type RightPanelMode = 'detail' | 'vulnerabilities' | 'api-spec' | 'auth-summary';

export type MethodFilter = 'ALL' | 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
export type StatusFilter = 'ALL' | '2xx' | '3xx' | '4xx' | '5xx';
export type SeverityFilter = 'ALL' | 'critical' | 'high' | 'medium' | 'low' | 'info';
