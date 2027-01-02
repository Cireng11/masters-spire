import { useEffect } from 'react';
import {
  BookOpen,
  Compass,
  FlaskConical,
  ShieldAlert,
  Skull,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { soundManager } from '../utils/soundManager';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_ITEMS = [
  {
    num: '01',
    title: 'Permadeath & Equipment',
    icon: Skull,
    accent: 'text-rose-400 border-rose-500/40 bg-rose-500/10',
    body: 'Hero yang gugur hilang permanen (masuk Hall of the Fallen) dan ada 30% peluang equipment yang sedang dipakai ikut hancur.',
  },
  {
    num: '02',
    title: 'Boss CHARGING & Guard Fatigue',
    icon: ShieldAlert,
    accent: 'text-amber-300 border-amber-400/40 bg-amber-500/10',
    body: 'Aktifkan Formasi Bertahan saat Boss CHARGING untuk memangkas damage drastis + memicu EXPOSED tanpa penalti lelah. Spam Bertahan di luar counter menurunkan bonus DEF (+40% → +30% → +20% → +10%).',
  },
  {
    num: '03',
    title: 'Potion & Suplai',
    icon: FlaskConical,
    accent: 'text-[#22C55E] border-[#22C55E]/40 bg-[#22C55E]/10',
    body: 'Potion bersifat terbatas (consumable); beli di Toko Suplai Lobby (90 Gold) atau dapatkan dari Reruntuhan Luar.',
  },
  {
    num: '04',
    title: 'Dual Party & Promote',
    icon: Users,
    accent: 'text-sky-400 border-sky-400/40 bg-sky-500/10',
    body: 'Gunakan Party 1 & Party 2 untuk rotasi (terutama saat ada hero MOGOK). Naik bintang (Promote) butuh Hero di Max Level + 2 tumbal bintang sama.',
  },
  {
    num: '05',
    title: 'Reruntuhan Luar & Hidden Anomaly',
    icon: Compass,
    accent: 'text-amber-200 border-amber-300/40 bg-amber-500/10',
    body: 'Sumber Equipment, Gem langka, Potion, Event Random, serta 8% peluang Hidden Encounter (termasuk Tier 4 Relic).',
  },
  {
    num: '06',
    title: 'Pasif 3★, Death Awakening & Drama Lobby',
    icon: Sparkles,
    accent: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/10',
    body: '4 Hero dasar 3★ punya pasif unik; setiap hero punya peluang murni 2.5% bangkit ([Awakened]) saat kena hit fatal; jaga Morale agar hero tidak mogok atau gelud di Lobby.',
  },
] as const;

export function GuideModal({ open, onClose }: GuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#C59B27]/50 bg-[#131926] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#1B2230] px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#C59B27]" />
            <div>
              <h2
                id="guide-modal-title"
                className="text-sm font-extrabold tracking-wide text-[#C59B27]"
              >
                KITAB MASTER
              </h2>
              <p className="text-[11px] text-slate-400">
                Panduan taktis singkat menaklukkan Master&apos;s Spire
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              onClose();
            }}
            aria-label="Tutup Kitab Master"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable 6-Point Tactical Cards */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 sm:p-4">
          {GUIDE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.num}
                className="flex items-start gap-3 rounded-lg border border-slate-700/80 bg-[#0B0F19] p-3"
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.accent}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#C59B27]">
                      {item.num}
                    </span>
                    <h3 className="text-xs font-extrabold text-slate-100 sm:text-sm">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.body}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800 bg-[#0B0F19]/90 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              onClose();
            }}
            className="min-h-[42px] w-full rounded-lg bg-[#C59B27] px-4 py-2 text-xs font-extrabold text-[#0B0F19] transition hover:bg-[#d8ad31]"
          >
            Paham, Kembali ke Menara
          </button>
        </div>
      </div>
    </div>
  );
}
