import { useMemo, useState } from 'react';
import { Castle, Play, RotateCcw, Swords, Trophy } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { loadBestRun } from '../utils/bestRun';
import { soundManager } from '../utils/soundManager';

interface TitleScreenProps {
  onEnter: () => void;
}

export function TitleScreen({ onEnter }: TitleScreenProps) {
  const dayCount = useGameStore((s) => s.dayCount);
  const highestFloorCleared = useGameStore((s) => s.highestFloorCleared);
  const activeRosterCount = useGameStore((s) => s.activeRoster.length);
  const fallenRosterCount = useGameStore((s) => s.fallenRoster.length);
  const activeCombatState = useGameStore((s) => s.activeCombatState);
  const activeExpeditionEvent = useGameStore((s) => s.activeExpeditionEvent);
  const pendingLobbyEvent = useGameStore((s) => s.pendingLobbyEvent);
  const resetGame = useGameStore((s) => s.resetGame);

  const [resetConfirmStep, setResetConfirmStep] = useState<1 | 2>(1);

  const bestRun = useMemo(() => loadBestRun(), []);

  const hasSavedProgress =
    dayCount > 1 ||
    highestFloorCleared > 0 ||
    activeRosterCount > 0 ||
    fallenRosterCount > 0 ||
    Boolean(activeCombatState) ||
    Boolean(activeExpeditionEvent) ||
    Boolean(pendingLobbyEvent);

  const displayFloor = activeCombatState
    ? activeCombatState.floor
    : Math.max(1, highestFloorCleared);

  const coverUrl = `${import.meta.env.BASE_URL}assets/cover_art.webp`;

  const handleContinueOrEnter = () => {
    soundManager.unlock();
    soundManager.play('command');
    onEnter();
  };

  const handleNewRun = () => {
    soundManager.unlock();
    soundManager.play('click');
    if (resetConfirmStep === 1) {
      setResetConfirmStep(2);
      return;
    }
    resetGame();
    setResetConfirmStep(1);
    soundManager.play('command');
    onEnter();
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-x-clip overflow-y-auto bg-[#0B0F19] px-4 py-8 text-slate-100">
      {/* Background Cover Art */}
      <img
        src={coverUrl}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
      />

      {/* Dark Fantasy Gradient + Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0F19]/80 via-[#0B0F19]/50 to-[#0B0F19]/95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,rgba(11,15,25,0.9)_100%)]"
      />

      {/* Foreground Content */}
      <main className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        {/* Top Emblem */}
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#C59B27]/50 bg-[#0B0F19]/80 px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#C59B27] shadow-[0_0_20px_rgba(197,155,39,0.2)] backdrop-blur-xs sm:text-[11px]">
          <Castle className="h-3.5 w-3.5 shrink-0" />
          <span>Dark-Fantasy Roguelite</span>
        </div>

        {/* Main Title */}
        <h1 className="bg-gradient-to-b from-amber-100 via-[#E2BA4B] to-[#9E7818] bg-clip-text text-4xl font-black tracking-[0.08em] text-transparent drop-shadow-[0_6px_24px_rgba(0,0,0,0.95)] sm:text-5xl">
          MASTER&apos;S SPIRE
        </h1>

        <div
          aria-hidden="true"
          className="mt-2.5 h-[2px] w-36 bg-gradient-to-r from-transparent via-[#C59B27] to-transparent opacity-80"
        />

        {/* Subtitle */}
        <p className="mt-3 max-w-sm text-xs font-medium leading-relaxed text-slate-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] sm:text-sm">
          Dark-Fantasy Tower Management &amp; Semi-Auto Battler
        </p>

        {/* Best Run Badge (if completed F10 before) */}
        {bestRun && (
          <div className="mt-4 inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-[#0B0F19]/85 px-3 py-1.5 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-xs">
            <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>Best Run:</span>
            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-300">
              Rank {bestRun.bestRank}
            </span>
            <span className="text-slate-200">{bestRun.bestDays} Hari</span>
            <span className="text-slate-500">•</span>
            <span className="text-rose-300">{bestRun.fewestDeaths} Gugur</span>
          </div>
        )}

        {/* Active Combat / Pending Notice */}
        {activeCombatState && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded border border-[#A61C3C]/70 bg-[#A61C3C]/25 px-3 py-1 text-[11px] font-bold text-rose-200 backdrop-blur-xs">
            <Swords className="h-3.5 w-3.5 shrink-0 text-rose-300" />
            <span>Pertarungan Lantai {activeCombatState.floor} sedang berlangsung</span>
          </div>
        )}

        {/* Action Panel */}
        <div className="mt-7 w-full space-y-2.5 rounded-xl border border-slate-700/70 bg-[#0B0F19]/80 p-4 shadow-2xl backdrop-blur-xs">
          {hasSavedProgress ? (
            <>
              <button
                type="button"
                onClick={handleContinueOrEnter}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#D9AF37] to-[#B58A1E] px-4 py-3 text-sm font-extrabold text-[#0B0F19] shadow-[0_0_24px_rgba(197,155,39,0.35)] transition hover:brightness-110 active:scale-[0.99]"
              >
                <Play className="h-4 w-4 shrink-0 fill-current" />
                <span className="truncate">
                  Lanjutkan Run (Hari {dayCount} • Lantai {displayFloor})
                </span>
              </button>

              {resetConfirmStep === 2 && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#A61C3C]/80 bg-[#A61C3C]/20 px-3 py-2 text-left text-[11px] text-rose-200">
                  <span>
                    Yakin menimpa save saat ini ke Hari 1? Rekor Best Run tetap tersimpan.
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetConfirmStep(1)}
                    className="shrink-0 font-bold text-slate-200 underline hover:text-white"
                  >
                    Batal
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleNewRun}
                className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-bold transition ${
                  resetConfirmStep === 2
                    ? 'border-[#A61C3C] bg-[#A61C3C] text-white hover:bg-[#be2246]'
                    : 'border-slate-600/80 bg-[#1B2230]/85 text-slate-200 hover:border-rose-500/70 hover:text-rose-200'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {resetConfirmStep === 2 ? 'Konfirmasi Mulai Run Baru (2/2)' : 'Mulai Run Baru'}
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleContinueOrEnter}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#D9AF37] to-[#B58A1E] px-4 py-3 text-sm font-extrabold text-[#0B0F19] shadow-[0_0_24px_rgba(197,155,39,0.35)] transition hover:brightness-110 active:scale-[0.99]"
            >
              <Swords className="h-4 w-4 shrink-0" />
              <span>Masuk ke Menara</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
