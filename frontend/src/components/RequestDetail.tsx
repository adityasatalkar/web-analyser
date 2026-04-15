import { useState } from 'react';
import { Copy, Check, MousePointerClick, Lock, AlertTriangle, Clock, User, Server } from 'lucide-react';
import { CapturedRequest, AuthToken } from '../types';

interface RequestDetailProps {
  request: CapturedRequest | null;
}

type DetailTab = 'request' | 'response' | 'timing' | 'raw' | 'auth';

function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return { copied, copy };
}

function CopyButton({ text }: { text: string }) {
  const { copied, copy } = useCopy(text);
  return (
    <button
      onClick={copy}
      className="p-1 text-slate-500 hover:text-slate-300 transition-colors"
      title="Copy"
    >
      {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
    </button>
  );
}

function HeadersTable({ headers }: { headers: Record<string, string> }) {
  const entries = Object.entries(headers);
  if (entries.length === 0) return <p className="text-xs text-slate-500 italic">No headers</p>;
  return (
    <table className="w-full text-xs">
      <tbody>
        {entries.map(([k, v]) => (
          <tr key={k} className="border-b border-slate-700/50 hover:bg-slate-700/20">
            <td className="py-1.5 pr-3 text-slate-400 font-medium whitespace-nowrap align-top w-2/5 break-all">{k}</td>
            <td className="py-1.5 text-slate-300 break-all">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BodyView({ body, contentType }: { body: string | null; contentType?: string | null }) {
  if (!body) return <p className="text-xs text-slate-500 italic">No body</p>;

  const isJson = contentType?.includes('json') || (() => {
    try { JSON.parse(body); return true; } catch { return false; }
  })();

  let displayBody = body;
  if (isJson) {
    try {
      displayBody = JSON.stringify(JSON.parse(body), null, 2);
    } catch { /* use raw */ }
  }

  return (
    <div className="relative group">
      <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <CopyButton text={displayBody} />
      </div>
      <pre className="text-xs text-slate-300 bg-slate-900/60 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono leading-relaxed max-h-64 overflow-y-auto">
        {displayBody}
      </pre>
    </div>
  );
}

const TOKEN_TYPE_LABELS: Record<string, string> = {
  jwt: 'JWT Bearer', jwt_cookie: 'JWT Cookie', bearer_token: 'Bearer Token',
  basic_auth: 'Basic Auth', session_cookie: 'Session Cookie',
  api_key: 'API Key', token: 'Token', custom: 'Custom',
};
const TOKEN_COLORS: Record<string, string> = {
  jwt: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  jwt_cookie: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
  bearer_token: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
  basic_auth: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  session_cookie: 'bg-green-500/20 text-green-400 border-green-500/30',
  api_key: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  token: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  custom: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
};

function AuthTab({ tokens }: { tokens: AuthToken[] }) {
  if (tokens.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <Lock size={24} className="text-slate-600 mb-2" />
        <p className="text-xs text-slate-500">No auth tokens detected in this request</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {tokens.map(token => (
        <div key={token.id} className="border border-slate-700 rounded-lg p-3 bg-slate-900/40 space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-1.5 py-0.5 rounded border text-xs font-medium ${TOKEN_COLORS[token.token_type] ?? TOKEN_COLORS.custom}`}>
              {TOKEN_TYPE_LABELS[token.token_type] ?? token.token_type}
            </span>
            <span className="text-xs text-slate-500">
              {token.location}{token.header_name ? ` · ${token.header_name}` : ''}
            </span>
            {token.is_expired === true && (
              <span className="px-1.5 py-0.5 rounded border text-xs bg-red-500/20 text-red-400 border-red-500/30">EXPIRED</span>
            )}
            {token.is_expired === false && (
              <span className="px-1.5 py-0.5 rounded border text-xs bg-green-500/20 text-green-400 border-green-500/30">VALID</span>
            )}
          </div>
          {token.value_preview && (
            <code className="text-xs font-mono text-slate-400 bg-slate-900 rounded px-2 py-1 block break-all">
              {token.value_preview}
            </code>
          )}
          {token.is_jwt && token.decoded_payload && (
            <div className="bg-slate-900 rounded p-2 space-y-1.5">
              {token.algorithm && (
                <div className="flex gap-2 text-xs"><Lock size={10} className="mt-0.5 text-slate-600" /><span className="text-slate-500">alg:</span><span className="text-slate-300 font-mono">{token.algorithm}</span></div>
              )}
              {token.subject && (
                <div className="flex gap-2 text-xs"><User size={10} className="mt-0.5 text-slate-600" /><span className="text-slate-500">sub:</span><span className="text-slate-300 font-mono break-all">{token.subject}</span></div>
              )}
              {token.issuer && (
                <div className="flex gap-2 text-xs"><Server size={10} className="mt-0.5 text-slate-600" /><span className="text-slate-500">iss:</span><span className="text-slate-300 font-mono break-all">{token.issuer}</span></div>
              )}
              {token.expires_at && (
                <div className="flex gap-2 text-xs"><Clock size={10} className={`mt-0.5 ${token.is_expired ? 'text-red-400' : 'text-slate-600'}`} /><span className="text-slate-500">exp:</span><span className={`font-mono ${token.is_expired ? 'text-red-400' : 'text-slate-300'}`}>{new Date(token.expires_at).toLocaleString()}</span></div>
              )}
              <details className="mt-1">
                <summary className="text-xs text-slate-500 cursor-pointer hover:text-slate-300">Full payload</summary>
                <pre className="text-xs text-slate-400 font-mono mt-1 bg-slate-800/50 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                  {JSON.stringify(token.decoded_payload, null, 2)}
                </pre>
              </details>
            </div>
          )}
          {token.warnings && token.warnings.length > 0 && token.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5 text-xs text-amber-400 bg-amber-900/20 rounded px-2 py-1.5">
              <AlertTriangle size={10} className="shrink-0 mt-0.5" />{w}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{title}</h3>
      {children}
    </div>
  );
}

export default function RequestDetail({ request }: RequestDetailProps) {
  const [tab, setTab] = useState<DetailTab>('request');

  if (!request) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6">
        <MousePointerClick size={32} className="text-slate-600 mb-3" />
        <p className="text-sm text-slate-500">Select a request to view details</p>
      </div>
    );
  }

  const hasAuth = (request.auth_tokens?.length ?? 0) > 0;

  const tabs: { id: DetailTab; label: string; badge?: number }[] = [
    { id: 'request', label: 'Request' },
    { id: 'response', label: 'Response' },
    { id: 'auth', label: 'Auth', badge: request.auth_tokens?.length },
    { id: 'timing', label: 'Timing' },
    { id: 'raw', label: 'Raw' },
  ];

  const rawRequest = [
    `${request.method} ${request.path}${
      Object.keys(request.query_params).length
        ? '?' + Object.entries(request.query_params).flatMap(([k, vs]) => vs.map(v => `${k}=${v}`)).join('&')
        : ''
    } HTTP/1.1`,
    `Host: ${request.host}`,
    ...Object.entries(request.request_headers).map(([k, v]) => `${k}: ${v}`),
    '',
    request.request_body ?? '',
  ].join('\n');

  const rawResponse = [
    `HTTP/1.1 ${request.response_status}`,
    ...Object.entries(request.response_headers).map(([k, v]) => `${k}: ${v}`),
    '',
    request.response_body ?? '',
  ].join('\n');

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Tab bar */}
      <div className="flex border-b border-slate-700 bg-slate-800/50 shrink-0 px-2">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors border-b-2 -mb-px ${
              tab === t.id
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.id === 'auth' && <Lock size={10} className={hasAuth ? 'text-teal-400' : 'text-slate-600'} />}
            {t.label}
            {t.badge ? (
              <span className="px-1 py-0.5 rounded-full bg-teal-600/30 text-teal-300 text-xs leading-none">
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'request' && (
          <div>
            <Section title="URL">
              <div className="flex items-start gap-2">
                <code className="flex-1 text-xs text-blue-300 break-all font-mono">{request.url}</code>
                <CopyButton text={request.url} />
              </div>
            </Section>

            <Section title="Method">
              <span className="text-xs text-slate-300">{request.method}</span>
            </Section>

            {Object.keys(request.query_params).length > 0 && (
              <Section title="Query Parameters">
                <table className="w-full text-xs">
                  <tbody>
                    {Object.entries(request.query_params).map(([k, vs]) => (
                      <tr key={k} className="border-b border-slate-700/50">
                        <td className="py-1.5 pr-3 text-slate-400 w-2/5 break-all">{k}</td>
                        <td className="py-1.5 text-slate-300 break-all">{vs.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            )}

            <Section title="Headers">
              <HeadersTable headers={request.request_headers} />
            </Section>

            <Section title="Body">
              <BodyView body={request.request_body} contentType={request.content_type} />
            </Section>
          </div>
        )}

        {tab === 'response' && (
          <div>
            <Section title="Status">
              <span className={`text-sm font-mono font-semibold ${
                request.response_status >= 500 ? 'text-red-400' :
                request.response_status >= 400 ? 'text-amber-400' :
                request.response_status >= 300 ? 'text-blue-400' :
                'text-green-400'
              }`}>
                {request.response_status}
              </span>
            </Section>

            {request.content_type && (
              <Section title="Content Type">
                <span className="text-xs text-slate-300 font-mono">{request.content_type}</span>
              </Section>
            )}

            <Section title="Headers">
              <HeadersTable headers={request.response_headers} />
            </Section>

            <Section title="Body">
              <BodyView body={request.response_body} contentType={request.content_type} />
            </Section>
          </div>
        )}

        {tab === 'auth' && (
          <AuthTab tokens={request.auth_tokens ?? []} />
        )}

        {tab === 'timing' && (
          <div>
            <Section title="Response Time">
              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-mono font-bold text-slate-100">
                    {request.response_time_ms}
                  </span>
                  <span className="text-sm text-slate-400">ms</span>
                </div>
                <div className="w-full bg-slate-700 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      request.response_time_ms > 2000 ? 'bg-red-500' :
                      request.response_time_ms > 500 ? 'bg-amber-500' :
                      'bg-green-500'
                    }`}
                    style={{ width: `${Math.min((request.response_time_ms / 3000) * 100, 100)}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {request.response_time_ms < 200 ? 'Excellent' :
                   request.response_time_ms < 500 ? 'Good' :
                   request.response_time_ms < 1000 ? 'Acceptable' :
                   request.response_time_ms < 2000 ? 'Slow' : 'Very slow'}
                </p>
              </div>
            </Section>

            <Section title="Timestamp">
              <span className="text-xs font-mono text-slate-300">{request.timestamp}</span>
            </Section>
          </div>
        )}

        {tab === 'raw' && (
          <div className="space-y-4">
            <Section title="Request">
              <div className="relative group">
                <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <CopyButton text={rawRequest} />
                </div>
                <pre className="text-xs text-slate-300 bg-slate-900/60 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono leading-relaxed max-h-64 overflow-y-auto">
                  {rawRequest}
                </pre>
              </div>
            </Section>
            <Section title="Response">
              <div className="relative group">
                <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <CopyButton text={rawResponse} />
                </div>
                <pre className="text-xs text-slate-300 bg-slate-900/60 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono leading-relaxed max-h-64 overflow-y-auto">
                  {rawResponse}
                </pre>
              </div>
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
