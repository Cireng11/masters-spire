import { useEffect, useRef } from 'react';
import { ScrollText, X } from 'lucide-react';
import type { CombatLogEntry } from '../types';

export function logColorClass(type: CombatLogEntry['type']): string {
  switch (type) {
    case 'DEATH':
      return 'text-[#F87171] font-semibold';
    case 'HEAL':
      return 'text-[#22C55E]';
    case 'COMMAND':
      return 'text-[#C59B27] font-semibold';
    case 'AWAKENING':
      return 'text-amber-300 font-extrabold drop-shadow-[0_0_6px_rgba(251,191,36,0.55)]';
    case 'DIALOGUE':
      return 'text-amber-200 italic';
    case 'SYSTEM':
      return 'text-slate-400';
    default:
      return 'text-slate-200';
  }
}

interface CombatLogDrawerProps {
  open: boolean;
  logs: CombatLogEntry[];
  onClose: () => void;
}

export function CombatLogDrawer({ open, logs, onClose }: CombatLogDrawerProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, logs.length]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/70 lg:hidden">
      <button
        type="button"
        aria-label="Tutup log"
        className="flex-1"
        onClick={onClose}
      />
      <div className="flex max-h-[72dvh] flex-col rounded-t-xl border-t border-slate-700 bg-[#1B2230] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700/80 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#C59B27]">
            <ScrollText className="h-4 w-4" />
            <span>COMBAT LOG ({logs.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded border border-slate-700 bg-[#0B0F19] text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto bg-[#0B0F19] p-3 font-mono text-xs">
          {logs.map((entry) => (
            <div key={entry.id} className={logColorClass(entry.type)}>
              <span className="mr-1.5 text-slate-500">[A{entry.turn}]</span>
              <span>{entry.text}</span>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </div>
    </div>
  );
}
