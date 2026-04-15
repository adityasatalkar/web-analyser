import { Session, CapturedRequest, VulnerabilityFinding, AuthSummary } from './types';

const BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

// Sessions
export const getSessions = () => request<Session[]>('/sessions');
export const getSession = (id: number) => request<Session>(`/sessions/${id}`);
export const createSession = (name: string, url: string) =>
  request<Session>('/sessions', { method: 'POST', body: JSON.stringify({ name, url }) });
export const deleteSession = (id: number) =>
  request<void>(`/sessions/${id}`, { method: 'DELETE' });
export const startSession = (id: number) =>
  request<{ proxy_port: number; message: string }>(`/sessions/${id}/start`, { method: 'POST' });
export const stopSession = (id: number) =>
  request<void>(`/sessions/${id}/stop`, { method: 'POST' });

// Requests
export const getRequests = (sessionId: number, limit = 200, offset = 0) =>
  request<{ items: CapturedRequest[]; total: number }>(
    `/sessions/${sessionId}/requests?limit=${limit}&offset=${offset}`
  );
export const getRequest = (id: number) => request<CapturedRequest>(`/requests/${id}`);

// Analysis
export const analyzeSession = (sessionId: number) =>
  request<VulnerabilityFinding[]>(`/sessions/${sessionId}/analyze`);

// API Spec
export const getApiSpec = (sessionId: number) =>
  request<Record<string, unknown>>(`/sessions/${sessionId}/api-spec`);

// Auth summary
export const getAuthSummary = (sessionId: number) =>
  request<AuthSummary>(`/sessions/${sessionId}/auth-summary`);

// WebSocket manager
export class WebSocketManager {
  private ws: WebSocket | null = null;
  private sessionId: number | null = null;
  private onRequest: (req: CapturedRequest) => void;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private shouldReconnect = false;

  constructor(onRequest: (req: CapturedRequest) => void) {
    this.onRequest = onRequest;
  }

  connect(sessionId: number) {
    this.disconnect();
    this.sessionId = sessionId;
    this.shouldReconnect = true;
    this.openSocket();
  }

  private openSocket() {
    if (this.sessionId === null) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/${this.sessionId}`;
    this.ws = new WebSocket(wsUrl);

    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as { type: string; data: CapturedRequest };
        if (msg.type === 'request') {
          this.onRequest(msg.data);
        }
      } catch {
        // ignore malformed messages
      }
    };

    this.ws.onclose = () => {
      this.ws = null;
      if (this.shouldReconnect) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  disconnect() {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.sessionId = null;
  }

  private scheduleReconnect() {
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 3000);
  }
}
