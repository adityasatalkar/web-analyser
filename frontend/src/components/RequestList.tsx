import { useState, useMemo } from 'react';
import { Search, X, AlertTriangle, FileCode, Loader2, Activity, ShieldCheck, Lock } from 'lucide-react';
import { CapturedRequest, MethodFilter, StatusFilter } from '../types';

interface RequestListProps {
  requests: CapturedRequest[];
  selectedRequestId: number | null;
  onSelectRequest: (id: number) => void;
  onAnalyze: () => void;
  onApiSpec: () => void;
  onAuthSummary: () => void;
  isLoading: boolean;
  hasSession: boolean;
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  POST: 'bg-green-500/20 text-green-400 border-green-500/30',
  PUT: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  DELETE: 'bg-red-500/20 text-red-400 border-red-500/30',
  PATCH: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  HEAD: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  OPTIONS: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
};

function getStatusColor(status: number): string {
  if (status >= 500) return 'bg-red-500/20 text-red-400 border-red-500/30';
  if (status >= 400) return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
  if (status >= 300) return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
  if (status >= 200) return 'bg-green-500/20 text-green-400 border-green-500/30';
  return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
}

function formatTime(ts: string): string {
  try {
    return new Date(ts).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return ts;
  }
}

const METHODS: MethodFilter[] = ['ALL', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
const STATUSES: StatusFilter[] = ['ALL', '2xx', '3xx', '4xx', '5xx'];

export default function RequestList({
  requests,
  selectedRequestId,
  onSelectRequest,
  onAnalyze,
  onApiSpec,
  onAuthSummary,
  isLoading,
  hasSession,
}: RequestListProps) {
  const [filter, setFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [authOnly, setAuthOnly] = useState(false);

  const authCount = useMemo(() => requests.filter(r => r.has_auth).length, [requests]);

  const filtered = useMemo(() => {
    return requests.filter(req => {
      if (authOnly && !req.has_auth) return false;
      if (methodFilter !== 'ALL' && req.method !== methodFilter) return false;
      if (statusFilter !== 'ALL') {
        const prefix = parseInt(statusFilter[0]);
        const hundred = Math.floor(req.response_status / 100);
        if (hundred !== prefix) return false;
      }
      if (filter) {
        const q = filter.toLowerCase();
        return (
          req.url.toLowerCase().includes(q) ||
          req.path.toLowerCase().includes(q) ||
          req.host.toLowerCase().includes(q) ||
          req.method.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requests, methodFilter, statusFilter, filter, authOnly]);

  // Simple windowing: show at most 500 rows for performance
  const visible = filtered.slice(0, 500);

  return (
    <div className="w-80 shrink-0 flex flex-col bg-slate-800/50 border-r border-slate-700 overflow-hidden">
      {/* Toolbar */}
      <div className="shrink-0 border-b border-slate-700 p-2 space-y-2">
        {/* Search */}
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter requests..."
            className="w-full bg-slate-900 border border-slate-600 rounded pl-7 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
          />
          {filter && (
            <button
              onClick={() => setFilter('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Method filter pills */}
        <div className="flex gap-1 flex-wrap">
          {METHODS.map(m => (
            <button
              key={m}
              onClick={() => setMethodFilter(m)}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                methodFilter === m
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-700/50 border-slate-600 text-slate-400 hover:text-slate-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Status filter pills */}
        <div className="flex gap-1 flex-wrap">
          {STATUSES.map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                statusFilter === s
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-700/50 border-slate-600 text-slate-400 hover:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Actions row */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-500 flex-1 min-w-0">
            {filtered.length}/{requests.length}
          </span>
          {/* Auth-only toggle */}
          <button
            onClick={() => setAuthOnly(v => !v)}
            disabled={requests.length === 0}
            title={authOnly ? 'Show all requests' : 'Show only authenticated requests'}
            className={`flex items-center gap-1 px-2 py-1 border text-xs rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
              authOnly
                ? 'bg-teal-600/30 border-teal-500/50 text-teal-300'
                : 'bg-slate-700/50 border-slate-600 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock size={11} />
            {authCount > 0 ? authCount : ''}
          </button>
          <button
            onClick={onAuthSummary}
            disabled={isLoading || requests.length === 0}
            title="View auth token summary"
            className="flex items-center gap-1 px-2 py-1 bg-teal-600/20 hover:bg-teal-600/40 border border-teal-600/30 text-teal-400 text-xs rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? <Loader2 size={11} className="animate-spin" /> : <ShieldCheck size={11} />}
            Auth
          </button>
          <button
            onClick={onAnalyze}
            disabled={isLoading || requests.length === 0}
            title="Run vulnerability analysis"
            className="flex items-center gap-1 px-2 py-1 bg-amber-600/20 hover:bg-amber-600/40 border border-amber-600/30 text-amber-400 text-xs rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
            Scan
          </button>
          <button
            onClick={onApiSpec}
            disabled={isLoading || requests.length === 0}
            title="Generate OpenAPI spec"
            className="flex items-center gap-1 px-2 py-1 bg-purple-600/20 hover:bg-purple-600/40 border border-purple-600/30 text-purple-400 text-xs rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? <Loader2 size={11} className="animate-spin" /> : <FileCode size={11} />}
            API
          </button>
        </div>
      </div>

      {/* Request rows */}
      <div className="flex-1 overflow-y-auto">
        {!hasSession ? (
          <div className="flex flex-col items-center justify-center h-full px-4 text-center">
            <Activity size={28} className="text-slate-600 mb-3" />
            <p className="text-xs text-slate-500 leading-relaxed">
              Create and start a session, then open a website to see traffic here
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full px-4 text-center">
            <Activity size={28} className="text-slate-600 mb-3" />
            <p className="text-xs text-slate-500">
              {requests.length === 0
                ? 'Start the session and browse to capture requests'
                : 'No requests match the current filters'}
            </p>
          </div>
        ) : (
          visible.map(req => (
            <RequestRow
              key={req.id}
              request={req}
              selected={req.id === selectedRequestId}
              onClick={() => onSelectRequest(req.id)}
            />
          ))
        )}
        {filtered.length > 500 && (
          <div className="px-3 py-2 text-xs text-slate-500 text-center border-t border-slate-700">
            Showing 500 of {filtered.length} results
          </div>
        )}
      </div>
    </div>
  );
}

function RequestRow({
  request,
  selected,
  onClick,
}: {
  request: CapturedRequest;
  selected: boolean;
  onClick: () => void;
}) {
  const methodColor = METHOD_COLORS[request.method] ?? 'bg-slate-500/20 text-slate-400 border-slate-500/30';
  const statusColor = getStatusColor(request.response_status);

  return (
    <div
      onClick={onClick}
      className={`flex flex-col px-3 py-2 cursor-pointer border-b border-slate-700/50 transition-colors animate-slide-in ${
        selected
          ? 'bg-blue-900/20 border-l-2 border-l-blue-500'
          : 'hover:bg-slate-700/30'
      }`}
    >
      <div className="flex items-center gap-2 mb-1">
        <span className={`shrink-0 px-1.5 py-0.5 rounded border text-xs font-mono font-medium ${methodColor}`}>
          {request.method}
        </span>
        <span className={`shrink-0 px-1.5 py-0.5 rounded border text-xs font-mono ${statusColor}`}>
          {request.response_status}
        </span>
        <span className="text-slate-400 text-xs truncate flex-1 font-mono">{request.path || '/'}</span>
        {request.has_auth && (
          <Lock size={10} className="shrink-0 text-teal-400" title="Contains auth token" />
        )}
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <span className="truncate flex-1">{request.host}</span>
        <span className="shrink-0 text-slate-500">{request.response_time_ms}ms</span>
        <span className="shrink-0">{formatTime(request.timestamp)}</span>
      </div>
    </div>
  );
}
