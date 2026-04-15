import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getSessions, startSession, stopSession,
  getRequests, analyzeSession, getApiSpec, getAuthSummary, deleteSession,
  WebSocketManager,
} from './api';
import { Session, CapturedRequest, VulnerabilityFinding, AuthSummary, RightPanelMode } from './types';
import Header from './components/Header';
import SessionPanel from './components/SessionPanel';
import RequestList from './components/RequestList';
import RequestDetail from './components/RequestDetail';
import VulnerabilityReport from './components/VulnerabilityReport';
import ApiSpecViewer from './components/ApiSpecViewer';
import AuthSummaryPanel from './components/AuthSummary';

export interface Toast {
  id: number;
  message: string;
  type: 'error' | 'success' | 'info';
}

let toastId = 0;

export default function App() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [requests, setRequests] = useState<CapturedRequest[]>([]);
  const [selectedRequestId, setSelectedRequestId] = useState<number | null>(null);
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>('detail');
  const [vulnerabilities, setVulnerabilities] = useState<VulnerabilityFinding[]>([]);
  const [apiSpec, setApiSpec] = useState<Record<string, unknown> | null>(null);
  const [authSummary, setAuthSummary] = useState<AuthSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const wsManagerRef = useRef<WebSocketManager | null>(null);

  const addToast = useCallback((message: string, type: Toast['type'] = 'error') => {
    const id = ++toastId;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const data = await getSessions();
      setSessions(data);
    } catch (e) {
      addToast((e as Error).message);
    }
  }, [addToast]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleSessionAdded = useCallback((session: Session) => {
    setSessions(prev => [session, ...prev]);
    setActiveSessionId(session.id);
  }, []);

  const handleDeleteSession = useCallback(async (id: number) => {
    try {
      await deleteSession(id);
      setSessions(prev => prev.filter(s => s.id !== id));
      if (activeSessionId === id) {
        setActiveSessionId(null);
        setRequests([]);
        setSelectedRequestId(null);
      }
    } catch (e) {
      addToast((e as Error).message);
    }
  }, [activeSessionId, addToast]);

  const loadRequests = useCallback(async (sessionId: number) => {
    try {
      const data = await getRequests(sessionId);
      setRequests(data.items);
    } catch (e) {
      addToast((e as Error).message);
    }
  }, [addToast]);

  useEffect(() => {
    if (activeSessionId === null) {
      setRequests([]);
      setSelectedRequestId(null);
      setRightPanelMode('detail');
      return;
    }

    const session = sessions.find(s => s.id === activeSessionId);
    setIsRunning(session?.is_active ?? false);

    loadRequests(activeSessionId);

    // Setup WebSocket
    if (!wsManagerRef.current) {
      wsManagerRef.current = new WebSocketManager((req) => {
        setRequests(prev => {
          if (prev.some(r => r.id === req.id)) return prev;
          return [req, ...prev];
        });
        setSessions(prev =>
          prev.map(s =>
            s.id === req.session_id
              ? { ...s, request_count: s.request_count + 1 }
              : s
          )
        );
      });
    }

    if (session?.is_active) {
      wsManagerRef.current.connect(activeSessionId);
    }

    return () => {
      wsManagerRef.current?.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionId]);

  const handleStartSession = useCallback(async () => {
    if (activeSessionId === null) return;
    setIsLoading(true);
    try {
      await startSession(activeSessionId);
      setIsRunning(true);
      setSessions(prev =>
        prev.map(s => s.id === activeSessionId ? { ...s, is_active: true } : s)
      );
      wsManagerRef.current?.connect(activeSessionId);
      addToast('Session started', 'success');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, addToast]);

  const handleStopSession = useCallback(async () => {
    if (activeSessionId === null) return;
    setIsLoading(true);
    try {
      await stopSession(activeSessionId);
      setIsRunning(false);
      setSessions(prev =>
        prev.map(s => s.id === activeSessionId ? { ...s, is_active: false } : s)
      );
      wsManagerRef.current?.disconnect();
      addToast('Session stopped', 'info');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, addToast]);

  const handleAnalyze = useCallback(async () => {
    if (activeSessionId === null) return;
    setIsLoading(true);
    try {
      const findings = await analyzeSession(activeSessionId);
      setVulnerabilities(findings);
      setRightPanelMode('vulnerabilities');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, addToast]);

  const handleApiSpec = useCallback(async () => {
    if (activeSessionId === null) return;
    setIsLoading(true);
    try {
      const spec = await getApiSpec(activeSessionId);
      setApiSpec(spec);
      setRightPanelMode('api-spec');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, addToast]);

  const handleAuthSummary = useCallback(async () => {
    if (activeSessionId === null) return;
    setIsLoading(true);
    try {
      const summary = await getAuthSummary(activeSessionId);
      setAuthSummary(summary);
      setRightPanelMode('auth-summary');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, addToast]);

  const activeSession = sessions.find(s => s.id === activeSessionId) ?? null;
  const selectedRequest = requests.find(r => r.id === selectedRequestId) ?? null;

  return (
    <div className="flex flex-col h-screen bg-slate-900 text-slate-200 overflow-hidden">
      <Header
        activeSession={activeSession}
        isRunning={isRunning}
        isLoading={isLoading}
        onStart={handleStartSession}
        onStop={handleStopSession}
      />

      <div className="flex flex-1 overflow-hidden">
        <SessionPanel
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={setActiveSessionId}
          onSessionAdded={handleSessionAdded}
          onDeleteSession={handleDeleteSession}
          addToast={addToast}
        />

        <RequestList
          requests={requests}
          selectedRequestId={selectedRequestId}
          onSelectRequest={(id) => {
            setSelectedRequestId(id);
            setRightPanelMode('detail');
          }}
          onAnalyze={handleAnalyze}
          onApiSpec={handleApiSpec}
          onAuthSummary={handleAuthSummary}
          isLoading={isLoading}
          hasSession={activeSessionId !== null}
        />

        <div className="flex-1 overflow-hidden">
          {rightPanelMode === 'vulnerabilities' ? (
            <VulnerabilityReport
              findings={vulnerabilities}
              onBack={() => setRightPanelMode('detail')}
              onSelectRequest={(id) => {
                setSelectedRequestId(id);
                setRightPanelMode('detail');
              }}
            />
          ) : rightPanelMode === 'api-spec' ? (
            <ApiSpecViewer
              spec={apiSpec}
              onBack={() => setRightPanelMode('detail')}
            />
          ) : rightPanelMode === 'auth-summary' ? (
            <AuthSummaryPanel
              summary={authSummary}
              onBack={() => setRightPanelMode('detail')}
              onSelectRequest={(id) => {
                setSelectedRequestId(id);
                setRightPanelMode('detail');
              }}
            />
          ) : (
            <RequestDetail request={selectedRequest} />
          )}
        </div>
      </div>

      {/* Toast notifications */}
      <div className="fixed bottom-4 right-4 flex flex-col gap-2 z-50">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg text-sm shadow-lg border animate-slide-in ${
              t.type === 'error'
                ? 'bg-red-900/90 border-red-700 text-red-200'
                : t.type === 'success'
                ? 'bg-green-900/90 border-green-700 text-green-200'
                : 'bg-slate-700/90 border-slate-500 text-slate-200'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
