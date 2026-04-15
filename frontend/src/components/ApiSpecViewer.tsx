import { ArrowLeft, Download, FileCode } from 'lucide-react';

interface ApiSpecViewerProps {
  spec: Record<string, unknown> | null;
  onBack: () => void;
}

const METHOD_COLORS: Record<string, string> = {
  get: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  post: 'bg-green-500/20 text-green-400 border-green-500/30',
  put: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  delete: 'bg-red-500/20 text-red-400 border-red-500/30',
  patch: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  head: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  options: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
};

function downloadJson(spec: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'openapi.json';
  a.click();
  URL.revokeObjectURL(url);
}

function downloadYaml(spec: Record<string, unknown>) {
  // Simple JSON-to-YAML conversion
  const yaml = jsonToYaml(spec, 0);
  const blob = new Blob([yaml], { type: 'text/yaml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'openapi.yaml';
  a.click();
  URL.revokeObjectURL(url);
}

function jsonToYaml(obj: unknown, indent: number): string {
  const pad = '  '.repeat(indent);
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj === 'boolean') return obj ? 'true' : 'false';
  if (typeof obj === 'number') return String(obj);
  if (typeof obj === 'string') {
    if (obj.includes('\n') || obj.includes(':') || obj.includes('#') || obj.startsWith('{')) {
      return `"${obj.replace(/"/g, '\\"')}"`;
    }
    return obj;
  }
  if (Array.isArray(obj)) {
    if (obj.length === 0) return '[]';
    return obj.map(item => `\n${pad}- ${jsonToYaml(item, indent + 1)}`).join('');
  }
  if (typeof obj === 'object') {
    const entries = Object.entries(obj as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return entries
      .map(([k, v]) => {
        const valStr = jsonToYaml(v, indent + 1);
        if (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length > 0) {
          return `\n${pad}${k}:${valStr}`;
        }
        if (Array.isArray(v) && (v as unknown[]).length > 0) {
          return `\n${pad}${k}:${valStr}`;
        }
        return `\n${pad}${k}: ${valStr}`;
      })
      .join('');
  }
  return String(obj);
}

interface OAPath {
  [method: string]: {
    summary?: string;
    operationId?: string;
    parameters?: unknown[];
    requestBody?: unknown;
    responses?: Record<string, unknown>;
    tags?: string[];
  };
}

export default function ApiSpecViewer({ spec, onBack }: ApiSpecViewerProps) {
  if (!spec) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6">
        <FileCode size={32} className="text-slate-600 mb-3" />
        <p className="text-sm text-slate-500">No API spec generated yet</p>
      </div>
    );
  }

  const paths = (spec.paths ?? {}) as Record<string, OAPath>;
  const info = spec.info as { title?: string; version?: string; description?: string } | undefined;
  const pathEntries = Object.entries(paths);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-slate-700 bg-slate-800/50">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ArrowLeft size={14} />
          Back
        </button>
        <div className="h-4 w-px bg-slate-700" />
        <FileCode size={16} className="text-purple-400" />
        <span className="text-sm font-semibold text-slate-100">OpenAPI Spec</span>

        <div className="ml-auto flex gap-2">
          <button
            onClick={() => downloadJson(spec)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-300 text-xs rounded transition-colors"
          >
            <Download size={12} />
            JSON
          </button>
          <button
            onClick={() => downloadYaml(spec)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-300 text-xs rounded transition-colors"
          >
            <Download size={12} />
            YAML
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Info block */}
        {info && (
          <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-4">
            <h2 className="text-base font-semibold text-slate-100 mb-1">
              {info.title ?? 'API Specification'}
            </h2>
            {info.version && (
              <span className="text-xs text-slate-500 font-mono">v{info.version}</span>
            )}
            {info.description && (
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">{info.description}</p>
            )}
          </div>
        )}

        {/* Paths */}
        {pathEntries.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-slate-500">No paths found in spec</p>
          </div>
        ) : (
          pathEntries.map(([path, methods]) => (
            <PathBlock key={path} path={path} methods={methods} />
          ))
        )}

        {/* Raw spec */}
        <details className="border border-slate-700 rounded-lg overflow-hidden">
          <summary className="px-4 py-3 cursor-pointer text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-700/30 transition-colors select-none">
            Raw JSON spec
          </summary>
          <pre className="text-xs text-slate-300 bg-slate-900/60 p-4 overflow-x-auto whitespace-pre font-mono leading-relaxed max-h-96 overflow-y-auto">
            {JSON.stringify(spec, null, 2)}
          </pre>
        </details>
      </div>
    </div>
  );
}

function PathBlock({ path, methods }: { path: string; methods: OAPath }) {
  const methodEntries = Object.entries(methods).filter(([m]) =>
    ['get', 'post', 'put', 'delete', 'patch', 'head', 'options'].includes(m.toLowerCase())
  );

  return (
    <div className="border border-slate-700 rounded-lg overflow-hidden">
      <div className="px-4 py-2 bg-slate-800/60 border-b border-slate-700">
        <code className="text-sm text-slate-200 font-mono">{path}</code>
      </div>
      <div className="divide-y divide-slate-700/50">
        {methodEntries.map(([method, op]) => (
          <MethodBlock key={method} method={method} op={op} />
        ))}
      </div>
    </div>
  );
}

function MethodBlock({ method, op }: { method: string; op: OAPath[string] }) {
  const colorClass = METHOD_COLORS[method.toLowerCase()] ?? 'bg-slate-500/20 text-slate-400 border-slate-500/30';
  const params = (op.parameters ?? []) as Array<{ name: string; in: string; required?: boolean; schema?: { type?: string } }>;
  const responses = op.responses ?? {};

  return (
    <div className="px-4 py-3 space-y-2">
      <div className="flex items-center gap-3 flex-wrap">
        <span className={`px-2 py-0.5 rounded border text-xs font-mono font-semibold uppercase ${colorClass}`}>
          {method}
        </span>
        {op.summary && (
          <span className="text-sm text-slate-300">{op.summary}</span>
        )}
        {op.operationId && (
          <span className="text-xs text-slate-500 font-mono">{op.operationId}</span>
        )}
        {(op.tags ?? []).map(tag => (
          <span key={tag} className="px-1.5 py-0.5 bg-slate-700 text-slate-400 text-xs rounded">
            {tag}
          </span>
        ))}
      </div>

      {params.length > 0 && (
        <div>
          <p className="text-xs text-slate-500 mb-1">Parameters</p>
          <div className="flex flex-wrap gap-1">
            {params.map((p, i) => (
              <span key={i} className="text-xs font-mono bg-slate-900/60 border border-slate-700 px-2 py-0.5 rounded text-slate-300">
                {p.name}
                <span className="text-slate-500 ml-1">({p.in})</span>
                {p.required && <span className="text-red-400 ml-1">*</span>}
                {p.schema?.type && <span className="text-slate-500 ml-1">{p.schema.type}</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {Object.keys(responses).length > 0 && (
        <div>
          <p className="text-xs text-slate-500 mb-1">Responses</p>
          <div className="flex flex-wrap gap-1">
            {Object.keys(responses).map(code => (
              <span
                key={code}
                className={`text-xs font-mono px-2 py-0.5 rounded border ${
                  code.startsWith('2') ? 'bg-green-500/10 border-green-500/30 text-green-400' :
                  code.startsWith('4') ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' :
                  code.startsWith('5') ? 'bg-red-500/10 border-red-500/30 text-red-400' :
                  'bg-slate-700/50 border-slate-600 text-slate-400'
                }`}
              >
                {code}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
