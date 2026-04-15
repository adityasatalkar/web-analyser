import { ShieldCheck, ShieldOff, ChevronLeft, AlertTriangle, Clock, User, Server, Lock } from 'lucide-react';
import { AuthSummary as AuthSummaryType, AuthToken } from '../types';

interface AuthSummaryProps {
  summary: AuthSummaryType | null;
  onBack: () => void;
  onSelectRequest: (id: number) => void;
}

const TOKEN_TYPE_LABELS: Record<string, string> = {
  jwt: 'JWT (Bearer)',
  jwt_cookie: 'JWT (Cookie)',
  bearer_token: 'Bearer Token',
  basic_auth: 'Basic Auth',
  session_cookie: 'Session Cookie',
  api_key: 'API Key',
  token: 'Token',
  custom: 'Custom Auth',
};

const TOKEN_TYPE_COLORS: Record<string, string> = {
  jwt: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  jwt_cookie: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
  bearer_token: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
  basic_auth: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  session_cookie: 'bg-green-500/20 text-green-400 border-green-500/30',
  api_key: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  token: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  custom: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
};

function TokenCard({ token, onSelectRequest }: { token: AuthToken; onSelectRequest: (id: number) => void }) {
  const typeLabel = TOKEN_TYPE_LABELS[token.token_type] ?? token.token_type;
  const typeColor = TOKEN_TYPE_COLORS[token.token_type] ?? TOKEN_TYPE_COLORS.custom;

  return (
    <div className="border border-slate-700 rounded-lg p-4 bg-slate-900/40 space-y-3">
      {/* Header row */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`px-2 py-0.5 rounded border text-xs font-medium ${typeColor}`}>
          {typeLabel}
        </span>
        <span className="text-xs text-slate-500">
          via <span className="text-slate-400">{token.location}</span>
          {token.header_name && (
            <span className="text-slate-500"> ({token.header_name})</span>
          )}
        </span>
        {token.is_expired === true && (
          <span className="px-1.5 py-0.5 rounded border text-xs bg-red-500/20 text-red-400 border-red-500/30">
            EXPIRED
          </span>
        )}
        {token.is_expired === false && (
          <span className="px-1.5 py-0.5 rounded border text-xs bg-green-500/20 text-green-400 border-green-500/30">
            VALID
          </span>
        )}
        <button
          onClick={() => onSelectRequest(token.request_id)}
          className="ml-auto text-xs text-blue-400 hover:text-blue-300 underline"
        >
          View request #{token.request_id}
        </button>
      </div>

      {/* Token preview */}
      {token.value_preview && (
        <div>
          <p className="text-xs text-slate-500 mb-1">Token preview</p>
          <code className="text-xs text-slate-300 font-mono bg-slate-900 rounded px-2 py-1 block break-all">
            {token.value_preview}
          </code>
        </div>
      )}

      {/* JWT decoded payload */}
      {token.is_jwt && token.decoded_payload && (
        <div>
          <p className="text-xs text-slate-500 mb-1">Decoded payload</p>
          <div className="bg-slate-900 rounded p-3 space-y-1.5">
            {token.subject && (
              <div className="flex items-center gap-2 text-xs">
                <User size={11} className="text-slate-500 shrink-0" />
                <span className="text-slate-500">Subject:</span>
                <span className="text-slate-300 font-mono break-all">{token.subject}</span>
              </div>
            )}
            {token.issuer && (
              <div className="flex items-center gap-2 text-xs">
                <Server size={11} className="text-slate-500 shrink-0" />
                <span className="text-slate-500">Issuer:</span>
                <span className="text-slate-300 font-mono break-all">{token.issuer}</span>
              </div>
            )}
            {token.algorithm && (
              <div className="flex items-center gap-2 text-xs">
                <Lock size={11} className="text-slate-500 shrink-0" />
                <span className="text-slate-500">Algorithm:</span>
                <span className="text-slate-300 font-mono">{token.algorithm}</span>
              </div>
            )}
            {token.issued_at && (
              <div className="flex items-center gap-2 text-xs">
                <Clock size={11} className="text-slate-500 shrink-0" />
                <span className="text-slate-500">Issued:</span>
                <span className="text-slate-300 font-mono">{new Date(token.issued_at).toLocaleString()}</span>
              </div>
            )}
            {token.expires_at && (
              <div className="flex items-center gap-2 text-xs">
                <Clock size={11} className={`shrink-0 ${token.is_expired ? 'text-red-400' : 'text-slate-500'}`} />
                <span className="text-slate-500">Expires:</span>
                <span className={`font-mono ${token.is_expired ? 'text-red-400' : 'text-slate-300'}`}>
                  {new Date(token.expires_at).toLocaleString()}
                </span>
              </div>
            )}
            {/* Full claims */}
            <details className="mt-2">
              <summary className="text-xs text-slate-500 cursor-pointer hover:text-slate-300">
                All claims
              </summary>
              <pre className="text-xs text-slate-400 font-mono mt-1 bg-slate-800/50 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                {JSON.stringify(token.decoded_payload, null, 2)}
              </pre>
            </details>
          </div>
        </div>
      )}

      {/* Warnings */}
      {token.warnings && token.warnings.length > 0 && (
        <div className="space-y-1">
          {token.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2 text-xs text-amber-400 bg-amber-900/20 rounded px-2 py-1.5">
              <AlertTriangle size={11} className="shrink-0 mt-0.5" />
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AuthSummaryPanel({ summary, onBack, onSelectRequest }: AuthSummaryProps) {
  if (!summary) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6">
        <ShieldCheck size={32} className="text-slate-600 mb-3" />
        <p className="text-sm text-slate-500">Loading auth summary...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-slate-700 bg-slate-800/50">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ChevronLeft size={14} />
          Back
        </button>
        <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          <ShieldCheck size={15} className="text-teal-400" />
          Auth Analysis
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Summary card */}
        <div className={`rounded-lg border p-4 ${
          summary.uses_auth
            ? 'border-teal-700/50 bg-teal-900/10'
            : 'border-slate-700 bg-slate-800/30'
        }`}>
          <div className="flex items-center gap-3 mb-3">
            {summary.uses_auth ? (
              <ShieldCheck size={20} className="text-teal-400" />
            ) : (
              <ShieldOff size={20} className="text-slate-500" />
            )}
            <div>
              <p className={`text-sm font-semibold ${summary.uses_auth ? 'text-teal-300' : 'text-slate-400'}`}>
                {summary.uses_auth
                  ? 'Site uses token-based authentication'
                  : 'No authentication tokens detected'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {summary.authenticated_request_count} of {summary.total_request_count} requests carry auth tokens
              </p>
            </div>
          </div>

          {summary.uses_auth && (
            <>
              {/* Schemes */}
              <div className="mb-3">
                <p className="text-xs text-slate-500 mb-1.5">Schemes detected</p>
                <div className="flex flex-wrap gap-1.5">
                  {summary.schemes.map(s => (
                    <span key={s} className="px-2 py-0.5 rounded-full bg-teal-900/30 border border-teal-700/40 text-teal-300 text-xs">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {/* Token type breakdown */}
              {Object.entries(summary.token_types).length > 0 && (
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">Breakdown</p>
                  <div className="space-y-1">
                    {Object.entries(summary.token_types).map(([type, count]) => (
                      <div key={type} className="flex items-center gap-2 text-xs">
                        <span className={`px-1.5 py-0.5 rounded border ${TOKEN_TYPE_COLORS[type] ?? TOKEN_TYPE_COLORS.custom}`}>
                          {TOKEN_TYPE_LABELS[type] ?? type}
                        </span>
                        <span className="text-slate-400">{count} request{count !== 1 ? 's' : ''}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sample tokens */}
        {summary.sample_tokens.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Sample Tokens
            </h3>
            <div className="space-y-3">
              {summary.sample_tokens.map(token => (
                <TokenCard
                  key={token.id}
                  token={token}
                  onSelectRequest={onSelectRequest}
                />
              ))}
            </div>
          </div>
        )}

        {/* Jump to first auth request */}
        {summary.first_auth_request_id && (
          <button
            onClick={() => onSelectRequest(summary.first_auth_request_id!)}
            className="w-full text-xs text-center py-2 rounded border border-teal-700/40 text-teal-400 hover:bg-teal-900/20 transition-colors"
          >
            Jump to first authenticated request #{summary.first_auth_request_id}
          </button>
        )}
      </div>
    </div>
  );
}
