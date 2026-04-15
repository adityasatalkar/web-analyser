import { Shield, Play, Square, Loader2 } from 'lucide-react';
import { Session } from '../types';

interface HeaderProps {
  activeSession: Session | null;
  isRunning: boolean;
  isLoading: boolean;
  onStart: () => void;
  onStop: () => void;
}

export default function Header({ activeSession, isRunning, isLoading, onStart, onStop }: HeaderProps) {
  return (
    <header className="flex items-center gap-4 px-4 py-3 bg-slate-800 border-b border-slate-700 shrink-0">
      <div className="flex items-center gap-2">
        <Shield className="text-blue-500" size={20} />
        <span className="font-semibold text-slate-100 tracking-wide text-sm">Web Analyser</span>
      </div>

      <div className="h-4 w-px bg-slate-700" />

      {activeSession ? (
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {isRunning && (
              <span className="w-2 h-2 rounded-full bg-green-500 shrink-0 animate-pulse" />
            )}
            <span className="text-slate-300 text-sm font-medium truncate">{activeSession.name}</span>
            <span className="text-slate-500 text-xs truncate hidden sm:block">{activeSession.url}</span>
          </div>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            <span className="text-xs text-slate-400 hidden md:block">
              {activeSession.request_count} requests
            </span>
            {isRunning ? (
              <button
                onClick={onStop}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs rounded transition-colors"
              >
                {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Square size={12} />}
                Stop
              </button>
            ) : (
              <button
                onClick={onStart}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs rounded transition-colors"
              >
                {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                Start
              </button>
            )}
          </div>
        </div>
      ) : (
        <span className="text-slate-500 text-sm">No session selected</span>
      )}
    </header>
  );
}
