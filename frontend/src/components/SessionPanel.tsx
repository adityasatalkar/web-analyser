import { useState } from 'react';
import { Plus, Trash2, Globe, X, Loader2 } from 'lucide-react';
import { Session } from '../types';
import { createSession } from '../api';
import { Toast } from '../App';

interface SessionPanelProps {
  sessions: Session[];
  activeSessionId: number | null;
  onSelectSession: (id: number) => void;
  onSessionAdded: (session: Session) => void;
  onDeleteSession: (id: number) => void;
  addToast: (message: string, type?: Toast['type']) => void;
}

export default function SessionPanel({
  sessions,
  activeSessionId,
  onSelectSession,
  onSessionAdded,
  onDeleteSession,
  addToast,
}: SessionPanelProps) {
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const handleCreate = async () => {
    if (!name.trim() || !url.trim()) {
      addToast('Name and URL are required');
      return;
    }
    setCreating(true);
    try {
      const session = await createSession(name.trim(), url.trim());
      onSessionAdded(session);
      setShowModal(false);
      setName('');
      setUrl('');
      addToast('Session created', 'success');
    } catch (e) {
      addToast((e as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleCreate();
    if (e.key === 'Escape') setShowModal(false);
  };

  return (
    <>
      <aside className="w-60 shrink-0 flex flex-col bg-slate-800 border-r border-slate-700 overflow-hidden">
        <div className="px-3 py-3 border-b border-slate-700 shrink-0">
          <button
            onClick={() => setShowModal(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-colors"
          >
            <Plus size={14} />
            New Session
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {sessions.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <Globe size={24} className="mx-auto text-slate-600 mb-2" />
              <p className="text-xs text-slate-500">No sessions yet</p>
            </div>
          ) : (
            sessions.map(session => (
              <div
                key={session.id}
                onClick={() => onSelectSession(session.id)}
                onMouseEnter={() => setHoveredId(session.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`relative flex items-start gap-2 px-3 py-3 cursor-pointer border-b border-slate-700/50 transition-colors group ${
                  activeSessionId === session.id
                    ? 'bg-blue-900/30 border-l-2 border-l-blue-500'
                    : 'hover:bg-slate-700/40'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {session.is_active && (
                      <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                    )}
                    <span className="text-xs font-medium text-slate-200 truncate">{session.name}</span>
                  </div>
                  <p className="text-xs text-slate-500 truncate">{session.url}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{session.request_count} reqs</p>
                </div>

                {hoveredId === session.id && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    className="shrink-0 p-1 text-slate-500 hover:text-red-400 transition-colors mt-0.5"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </aside>

      {/* New Session Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-lg w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
              <h2 className="text-sm font-semibold text-slate-100">New Session</h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-200 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Session Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="My API Test"
                  autoFocus
                  className="w-full bg-slate-900 border border-slate-600 rounded px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Target URL</label>
                <input
                  type="text"
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="https://example.com"
                  className="w-full bg-slate-900 border border-slate-600 rounded px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-700">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={creating}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs rounded transition-colors"
              >
                {creating && <Loader2 size={12} className="animate-spin" />}
                Create Session
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
