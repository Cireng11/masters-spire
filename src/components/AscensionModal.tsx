import { useEffect, useMemo, useState } from 'react';
import { Calendar, Compass, Crown, Play, RotateCcw, Skull, Trophy, X } from 'lucide-react';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { getAwakeningPassive } from '../data/awakenings';
import { computeRunRank, type RunRank } from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import { getActivePartyIds, type Hero } from '../types';
import { loadBestRun, type BestRunRecord } from '../utils/bestRun';
import { soundManager } from '../utils/soundManager';
import { rarityColor, rarityStars } from './HeroCard';
import { HeroPortrait } from './HeroPortrait';

interface AscensionModalProps {
  open: boolean;
  onClose: () => void;
  onResetComplete?: () => void;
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
    subtitle: 'Clear ≤ 30 Hari & ≤ 8 Hero Gugur — mahakarya strategi seorang Master.',
    badge:
      'border-amber-300 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-[#0B0F19] shadow-[0_0_28px_rgba(251,191,36,0.55)]',
    border: 'border-amber-400/75',
    glow: 'from-amber-500/20 via-amber-500/5 to-transparent',
    accentText: 'text-amber-300',
  },
  A: {
    title: 'Panglima Agung Spire',
    subtitle: 'Clear ≤ 40 Hari & ≤ 15 Hero Gugur — kepemimpinan tajam menundukkan Sang Warden.',
    badge:
      'border-purple-300 bg-gradient-to-b from-purple-400 via-purple-600 to-purple-900 text-white shadow-[0_0_26px_rgba(168,85,247,0.5)]',
    border: 'border-purple-400/75',
    glow: 'from-purple-500/20 via-purple-500/5 to-transparent',
    accentText: 'text-purple-300',
  },
  B: {
    title: 'Penakluk Takhta Besi',
    subtitle: 'Clear ≤ 50 Hari — ketekunan membawa party melampaui kegelapan Lantai 10.',
    badge:
      'border-sky-300 bg-gradient-to-b from-sky-400 via-sky-600 to-sky-900 text-white shadow-[0_0_24px_rgba(56,189,248,0.45)]',
    border: 'border-sky-400/75',
    glow: 'from-sky-500/20 via-sky-500/5 to-transparent',
    accentText: 'text-sky-300',
  },
  C: {
    title: 'Penyintas Abadi Menara',
    subtitle: 'Berapa pun hari dan pengorbanan yang berlalu, Abyssal Warden akhirnya tumbang.',
    badge:
      'border-slate-400 bg-gradient-to-b from-slate-400 via-slate-600 to-slate-800 text-white shadow-[0_0_20px_rgba(148,163,184,0.35)]',
    border: 'border-slate-500/75',
    glow: 'from-slate-500/20 via-slate-500/5 to-transparent',
    accentText: 'text-slate-300',
  },
};

export function AscensionModal({ open, onClose, onResetComplete }: AscensionModalProps) {
  const dayCount = useGameStore((s) => s.dayCount);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const parties = useGameStore((s) => s.parties);
  const activePartyId = useGameStore((s) => s.activePartyId);
  const fallenRoster = useGameStore((s) => s.fallenRoster);
  const expeditionRunCount = useGameStore((s) => s.expeditionRunCount ?? 0);
  const resetGame = useGameStore((s) => s.resetGame);

  const [resetConfirmStep, setResetConfirmStep] = useState<1 | 2>(1);
  const [bestRun, setBestRun] = useState<BestRunRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setResetConfirmStep(1);
    setBestRun(loadBestRun());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const rank = computeRunRank(dayCount, fallenRoster.length);
  const style = RANK_STYLE[rank];

  const survivors = useMemo(() => {
    const alive = activeRoster.filter((h) => h.status === 'ALIVE');
    const activeIds = getActivePartyIds({ parties, activePartyId });
    const partySurvivors = activeIds
      .map((id) => alive.find((h) => h.id === id))
      .filter((h): h is Hero => Boolean(h));

    if (partySurvivors.length > 0) return partySurvivors.slice(0, 4);
    return [...alive].sort((a, b) => b.level - a.level || b.rarity - a.rarity).slice(0, 4);
  }, [activeRoster, parties, activePartyId]);

  if (!open) return null;

  const handleFreePlay = () => {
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
    onResetComplete?.();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ascension-modal-title"
    >
      <div
        className={`relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-[#131926] shadow-2xl ${style.border}`}
      >
        {/* Top Chronicle Banner */}
        <div className={`relative bg-gradient-to-b ${style.glow} px-4 pt-5 pb-4 sm:px-6`}>
          <button
            type="button"
            onClick={handleFreePlay}
            aria-label="Tutup Ascension Chronicle"
            className="absolute top-3 right-3 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C59B27]/60 bg-[#0B0F19]/85 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#C59B27] sm:text-[11px]">
              <Crown className="h-3.5 w-3.5" />
              Ascension Chronicle • Abyssal Warden Takluk
            </div>

            <div className="mt-4 flex flex-col items-center gap-2.5 sm:flex-row sm:gap-4 sm:text-left">
              <div
                className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border-2 sm:h-24 sm:w-24 ${style.badge}`}
              >
                <span className="text-[10px] font-extrabold uppercase tracking-widest opacity-80">
                  RANK
                </span>
                <span className="text-4xl leading-none font-black tracking-tight sm:text-5xl">
                  {rank}
                </span>
              </div>
              <div>
                <h2
                  id="ascension-modal-title"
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
                <Compass className="h-3.5 w-3.5 text-amber-300" />
                <span>Reruntuhan</span>
              </div>
              <div className="mt-1 text-lg font-extrabold text-amber-200 sm:text-2xl">
                {expeditionRunCount}
              </div>
            </div>
          </div>

          {/* Best Run Record */}
          {bestRun && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-200">
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                <span>Rekor Best Run Tersimpan</span>
              </div>
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-300">
                  Rank {bestRun.bestRank}
                </span>
                <span>Tercepat: {bestRun.bestDays} Hari</span>
                <span className="text-slate-500">•</span>
                <span className="text-rose-300">Tersedikit: {bestRun.fewestDeaths} Gugur</span>
              </div>
            </div>
          )}

          {/* Party Penyintas F10 */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Party Penyintas F10 ({survivors.length})
              </h3>
              <span className="text-[11px] text-slate-400">Penakluk Abyssal Warden</span>
            </div>

            {survivors.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 bg-[#0B0F19] p-4 text-center text-xs text-slate-400">
                Tidak ada hero penyintas yang tercatat.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
                {survivors.map((hero) => {
                  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
                  const awakeningPassive = hero.isAwakened
                    ? getAwakeningPassive(hero.awakeningPassiveId)
                    : null;
                  return (
                    <div
                      key={hero.id}
                      className={`flex items-center gap-2.5 rounded-lg border bg-[#0B0F19] p-2.5 ${
                        hero.isAwakened
                          ? 'border-amber-400/75 ring-1 ring-fuchsia-500/40'
                          : 'border-slate-700/80'
                      }`}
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
                          {arch?.name ?? hero.archetypeId} • Lv.{hero.level} [{hero.role}]
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          {hero.isAwakened ? (
                            <span
                              className="rounded border border-amber-300/80 bg-gradient-to-r from-amber-500/25 via-fuchsia-500/25 to-amber-500/25 px-1.5 py-0.5 font-extrabold text-amber-200"
                              title={awakeningPassive?.description ?? 'Death Awakening'}
                            >
                              ✦ AWAKENED
                            </span>
                          ) : (
                            <span className="text-slate-500">{hero.killCount} Kill</span>
                          )}
                          {hero.isAwakened && (
                            <span className="font-semibold text-[#C59B27]">
                              {hero.killCount} Kill
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 2 Action Buttons Footer */}
        <div className="border-t border-slate-800 bg-[#0B0F19]/90 px-4 py-3 sm:px-6">
          {resetConfirmStep === 2 && (
            <div className="mb-2 flex items-center justify-between rounded border border-[#A61C3C]/70 bg-[#A61C3C]/15 px-3 py-1.5 text-[11px] text-rose-200">
              <span>Tap sekali lagi untuk mereset run ke Hari 1 (Best Run tetap tersimpan).</span>
              <button
                type="button"
                onClick={() => setResetConfirmStep(1)}
                className="ml-2 shrink-0 font-semibold text-slate-300 underline hover:text-white"
              >
                Batal
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleFreePlay}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#C59B27] px-4 py-2 text-xs font-extrabold text-[#0B0F19] transition hover:bg-[#d8ad31]"
            >
              <Play className="h-4 w-4" />
              <span>Lanjut Free Play</span>
            </button>

            <button
              type="button"
              onClick={handleNewRun}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-extrabold transition ${
                resetConfirmStep === 2
                  ? 'border-[#A61C3C] bg-[#A61C3C] text-white hover:bg-[#be2246]'
                  : 'border-[#A61C3C]/70 bg-[#A61C3C]/15 text-rose-200 hover:bg-[#A61C3C]/30'
              }`}
            >
              <RotateCcw className="h-4 w-4" />
              <span>
                {resetConfirmStep === 2 ? 'Konfirmasi Run Baru (2/2)' : 'Mulai Run Baru'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
