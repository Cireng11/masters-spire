import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Crown, Play, RotateCcw, Skull, Swords, Calendar, X } from 'lucide-react';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { computeRunRank, type RunRank } from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import { getActivePartyIds, type Hero } from '../types';
import { soundManager } from '../utils/soundManager';
import { rarityColor, rarityStars } from './HeroCard';
import { HeroPortrait } from './HeroPortrait';

interface VictoryModalProps {
  open: boolean;
  onClose: () => void;
}

const RANK_STYLE: Record<
  RunRank,
  {
    title: string;
    subtitle: string;
    badge: string;
    border: string;
    glow: string;
    accentText: string;
  }
> = {
  S: {
    title: 'Sang Legenda Menara',
    subtitle: 'Penaklukan kilat di bawah 25 hari — nama Master terukir abadi.',
    badge:
      'border-amber-300 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-[#0B0F19] shadow-[0_0_28px_rgba(251,191,36,0.55)]',
    border: 'border-amber-400/70',
    glow: 'from-amber-500/20 via-amber-500/5 to-transparent',
    accentText: 'text-amber-300',
  },
  A: {
    title: 'Panglima Agung Spire',
    subtitle: 'Strategi presisi dan pengorbanan terukur menundukkan Sang Warden.',
    badge:
      'border-purple-300 bg-gradient-to-b from-purple-400 via-purple-600 to-purple-900 text-white shadow-[0_0_26px_rgba(168,85,247,0.5)]',
    border: 'border-purple-400/70',
    glow: 'from-purple-500/20 via-purple-500/5 to-transparent',
    accentText: 'text-purple-300',
  },
  B: {
    title: 'Penakluk Takhta Besi',
    subtitle: 'Ketekunan membawa party melampaui kegelapan Lantai 10.',
    badge:
      'border-sky-300 bg-gradient-to-b from-sky-400 via-sky-600 to-sky-900 text-white shadow-[0_0_24px_rgba(56,189,248,0.45)]',
    border: 'border-sky-400/70',
    glow: 'from-sky-500/20 via-sky-500/5 to-transparent',
    accentText: 'text-sky-300',
  },
  C: {
    title: 'Penyintas Abadi Menara',
    subtitle: 'Berapa pun hari yang berlalu, Takhta Sang Warden akhirnya jatuh.',
    badge:
      'border-slate-400 bg-gradient-to-b from-slate-400 via-slate-600 to-slate-800 text-white shadow-[0_0_20px_rgba(148,163,184,0.35)]',
    border: 'border-slate-500/70',
    glow: 'from-slate-500/20 via-slate-500/5 to-transparent',
    accentText: 'text-slate-300',
  },
};

export function VictoryModal({ open, onClose }: VictoryModalProps) {
  const dayCount = useGameStore((s) => s.dayCount);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const parties = useGameStore((s) => s.parties);
  const activePartyId = useGameStore((s) => s.activePartyId);
  const fallenRoster = useGameStore((s) => s.fallenRoster);
  const resetGame = useGameStore((s) => s.resetGame);

  const [copied, setCopied] = useState(false);
  const [resetConfirmStep, setResetConfirmStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (open) {
      setCopied(false);
      setResetConfirmStep(1);
    }
  }, [open]);

  const rank = computeRunRank(dayCount);
  const style = RANK_STYLE[rank];

  const totalKills = useMemo(() => {
    const activeKills = activeRoster.reduce((sum, h) => sum + (h.killCount ?? 0), 0);
    const fallenKills = fallenRoster.reduce((sum, h) => sum + (h.killCount ?? 0), 0);
    return activeKills + fallenKills;
  }, [activeRoster, fallenRoster]);

  const champions = useMemo(() => {
    const alive = activeRoster.filter((h) => h.status === 'ALIVE');
    const activeIds = getActivePartyIds({ parties, activePartyId });
    const partyChampions = activeIds
      .map((id) => alive.find((h) => h.id === id))
      .filter((h): h is Hero => Boolean(h));

    if (partyChampions.length > 0) return partyChampions.slice(0, 4);
    return [...alive].sort((a, b) => b.level - a.level || b.rarity - a.rarity).slice(0, 4);
  }, [activeRoster, parties, activePartyId]);

  if (!open) return null;

  const buildShareText = () => {
    const champLines =
      champions.length > 0
        ? champions
            .map(
              (h) =>
                `- ${h.name} (${rarityStars(h.rarity)} Lv.${h.level} ${ARCHETYPE_BY_ID[h.archetypeId]?.name ?? h.role} | ${h.killCount} Kill)`,
            )
            .join('\n')
        : '- (Tidak ada penyintas tersisa)';

    return [
      `🏆 MASTER'S SPIRE — TAKHTA SANG WARDEN TAKLUK!`,
      `Rank: [${rank}] ${style.title}`,
      `📅 Total Hari: ${dayCount} Hari`,
      `💀 Hero Gugur: ${fallenRoster.length}`,
      `⚔️ Total Musuh Dikalahkan: ${totalKills}`,
      `🛡️ Surviving Champions:`,
      champLines,
    ].join('\n');
  };

  const handleCopy = () => {
    soundManager.play('click');
    const text = buildShareText();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2400);
        })
        .catch(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2400);
        });
    } else {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const handleContinue = () => {
    soundManager.play('click');
    onClose();
  };

  const handleNewRun = () => {
    soundManager.play('click');
    if (resetConfirmStep === 1) {
      setResetConfirmStep(2);
      return;
    }
    resetGame();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-modal-title"
    >
      <div
        className={`relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-[#131926] shadow-2xl ${style.border}`}
      >
        {/* Dramatic Top Gradient Header */}
        <div className={`relative bg-gradient-to-b ${style.glow} px-4 pt-5 pb-4 sm:px-6`}>
          <button
            type="button"
            onClick={handleContinue}
            aria-label="Tutup Ringkasan Kemenangan"
            className="absolute top-3 right-3 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C59B27]/50 bg-[#0B0F19]/80 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#C59B27]">
              <Crown className="h-3.5 w-3.5" />
              Lantai 10 • Takhta Sang Warden Takluk
            </div>

            <div className="mt-4 flex flex-col items-center gap-2.5 sm:flex-row sm:gap-4 sm:text-left">
              <div
                className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 text-5xl font-black tracking-tight sm:h-24 sm:w-24 sm:text-6xl ${style.badge}`}
              >
                {rank}
              </div>
              <div>
                <h2
                  id="victory-modal-title"
                  className={`text-xl font-extrabold tracking-tight sm:text-2xl ${style.accentText}`}
                >
                  {style.title}
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-300 sm:text-sm">{style.subtitle}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 sm:px-6">
          {/* Run Stats */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-lg border border-slate-700/80 bg-[#0B0F19] p-2.5 text-center sm:p-3">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
                <Calendar className="h-3.5 w-3.5 text-[#C59B27]" />
                <span>Total Hari</span>
              </div>
              <div className="mt-1 text-lg font-extrabold text-[#C59B27] sm:text-2xl">
                {dayCount}
              </div>
            </div>

            <div className="rounded-lg border border-slate-700/80 bg-[#0B0F19] p-2.5 text-center sm:p-3">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
                <Skull className="h-3.5 w-3.5 text-[#A61C3C]" />
                <span>Hero Gugur</span>
              </div>
              <div className="mt-1 text-lg font-extrabold text-rose-400 sm:text-2xl">
                {fallenRoster.length}
              </div>
            </div>

            <div className="rounded-lg border border-slate-700/80 bg-[#0B0F19] p-2.5 text-center sm:p-3">
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
                <Swords className="h-3.5 w-3.5 text-sky-400" />
                <span>Musuh Kalah</span>
              </div>
              <div className="mt-1 text-lg font-extrabold text-sky-300 sm:text-2xl">
                {totalKills}
              </div>
            </div>
          </div>

          {/* Surviving Champions */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Surviving Champions ({champions.length})
              </h3>
              <span className="text-[11px] text-slate-400">Penakluk Lantai 10</span>
            </div>

            {champions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 bg-[#0B0F19] p-4 text-center text-xs text-slate-400">
                Tidak ada hero aktif yang tercatat.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
                {champions.map((hero) => {
                  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
                  return (
                    <div
                      key={hero.id}
                      className="flex items-center gap-2.5 rounded-lg border border-slate-700/80 bg-[#0B0F19] p-2.5"
                    >
                      <HeroPortrait hero={hero} size="md" morale={hero.morale} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="truncate text-xs font-bold text-slate-100 sm:text-sm"
                            title={hero.name}
                          >
                            {hero.name}
                          </span>
                          <span
                            className={`shrink-0 text-xs font-bold ${rarityColor(hero.rarity)}`}
                          >
                            {rarityStars(hero.rarity)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {arch?.name ?? hero.archetypeId} • [{hero.role}]
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-sky-300">Lv.{hero.level}</span>
                          <span className="font-semibold text-[#C59B27]">
                            {hero.killCount} Kill
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons Footer */}
        <div className="border-t border-slate-800 bg-[#0B0F19]/90 px-4 py-3 sm:px-6">
          {resetConfirmStep === 2 && (
            <div className="mb-2 flex items-center justify-between rounded border border-[#A61C3C]/70 bg-[#A61C3C]/15 px-3 py-1.5 text-[11px] text-rose-200">
              <span>Tap sekali lagi untuk mereset seluruh save ke Hari 1.</span>
              <button
                type="button"
                onClick={() => setResetConfirmStep(1)}
                className="ml-2 font-semibold text-slate-300 underline hover:text-white"
              >
                Batal
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-600 bg-[#1B2230] px-3 py-2 text-xs font-bold text-slate-100 transition hover:border-slate-400 hover:bg-slate-800"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[#22C55E]" />
                  <span className="text-[#22C55E]">Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-[#C59B27]" />
                  <span>Salin Hasil Run</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleContinue}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#C59B27] px-3 py-2 text-xs font-bold text-[#0B0F19] transition hover:bg-[#d8ad31]"
            >
              <Play className="h-4 w-4" />
              <span>Lanjutkan Bermain</span>
            </button>

            <button
              type="button"
              onClick={handleNewRun}
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                resetConfirmStep === 2
                  ? 'border-[#A61C3C] bg-[#A61C3C] text-white hover:bg-[#be2246]'
                  : 'border-[#A61C3C]/70 bg-[#A61C3C]/15 text-rose-200 hover:bg-[#A61C3C]/30'
              }`}
            >
              <RotateCcw className="h-4 w-4" />
              <span>
                {resetConfirmStep === 2 ? 'Konfirmasi Reset (2/2)' : 'Mulai Run Baru'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
