import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RotateCcw,
  Settings,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { loadBestRun, type BestRunRecord } from '../utils/bestRun';
import { soundManager } from '../utils/soundManager';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onResetComplete?: () => void;
}

export function SettingsModal({ open, onClose, onResetComplete }: SettingsModalProps) {
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const resetGame = useGameStore((s) => s.resetGame);

  const [exportCode, setExportCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [bestRun, setBestRun] = useState<BestRunRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setExportCode(exportSave());
    setCopied(false);
    setImportCode('');
    setImportFeedback(null);
    setResetStep(1);
    setBestRun(loadBestRun());
  }, [open, exportSave]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const volume = settings.soundVolume ?? 100;

  const handleToggleMute = () => {
    const nextEnabled = !settings.soundEnabled;
    updateSettings({ soundEnabled: nextEnabled });
    if (nextEnabled) {
      soundManager.play('click');
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    updateSettings({ soundVolume: nextVol, soundEnabled: nextVol > 0 ? true : settings.soundEnabled });
  };

  const handleCopySave = () => {
    const latest = exportSave();
    setExportCode(latest);
    soundManager.play('click');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(latest)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2200);
        })
        .catch(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2200);
        });
    } else {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleImportSave = () => {
    const res = importSave(importCode);
    if (!res.ok) {
      setImportFeedback({ tone: 'err', message: res.error });
      return;
    }
    soundManager.play('victory');
    setImportFeedback({ tone: 'ok', message: 'Save berhasil dimuat! Progres telah diterapkan.' });
    setExportCode(exportSave());
    setImportCode('');
  };

  const handleNewGame = () => {
    soundManager.play('click');
    if (resetStep === 1) {
      setResetStep(2);
      return;
    }
    resetGame();
    setResetStep(1);
    onResetComplete?.();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#131926] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#1B2230] px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#C59B27]" />
            <h2 id="settings-modal-title" className="text-sm font-extrabold tracking-wide text-slate-100">
              PENGATURAN
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              onClose();
            }}
            aria-label="Tutup Pengaturan"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {bestRun && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
                <span className="font-bold text-amber-200">Rekor Best Run</span>
              </div>
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-300">
                  Rank {bestRun.bestRank}
                </span>
                <span>{bestRun.bestDays} Hari</span>
                <span className="text-slate-500">•</span>
                <span className="text-rose-300">{bestRun.fewestDeaths} Gugur</span>
              </div>
            </div>
          )}

          {/* 1. Audio / SFX */}
          <section className="rounded-lg border border-slate-700/80 bg-[#0B0F19] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {settings.soundEnabled && volume > 0 ? (
                  <Volume2 className="h-4 w-4 text-[#22C55E]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" />
                )}
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Audio / SFX
                </h3>
              </div>
              <button
                type="button"
                onClick={handleToggleMute}
                className={`min-h-[34px] rounded border px-3 py-1 text-xs font-bold transition ${
                  settings.soundEnabled
                    ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E] hover:bg-[#22C55E]/25'
                    : 'border-slate-600 bg-[#1B2230] text-slate-400 hover:text-slate-200'
                }`}
              >
                {settings.soundEnabled ? 'SFX Aktif (Mute)' : 'SFX Mute (Unmute)'}
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sfx-volume-slider" className="text-slate-400">
                  Volume SFX
                </label>
                <span className="font-mono font-bold text-[#C59B27]">{volume}%</span>
              </div>
              <input
                id="sfx-volume-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                onMouseUp={() => settings.soundEnabled && soundManager.play('click')}
                onTouchEnd={() => settings.soundEnabled && soundManager.play('click')}
                className="h-2 w-full cursor-pointer accent-[#C59B27]"
              />
            </div>
          </section>

          {/* 2. Export & Import Save */}
          <section className="space-y-3 rounded-lg border border-slate-700/80 bg-[#0B0F19] p-3.5">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <Download className="h-4 w-4 text-[#C59B27]" />
              Export &amp; Import Save
            </h3>

            {/* Export */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Kode Save Saat Ini</span>
                <button
                  type="button"
                  onClick={handleCopySave}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-[#C59B27]/60 bg-[#C59B27]/15 px-2.5 py-1 text-xs font-bold text-[#C59B27] transition hover:bg-[#C59B27]/25"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span className="text-[#22C55E]">Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin Kode Save</span>
                    </>
                  )}
                </button>
              </div>
              <textarea
                readOnly
                rows={2}
                value={exportCode}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Kode Save Ter-encode"
                className="w-full resize-none rounded border border-slate-700 bg-[#1B2230] p-2 font-mono text-[11px] break-all text-slate-300 focus:border-[#C59B27] focus:outline-none"
              />
            </div>

            {/* Import */}
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <label htmlFor="import-save-input" className="block text-[11px] text-slate-400">
                Tempel Kode Save untuk Memuat Progres
              </label>
              <textarea
                id="import-save-input"
                rows={3}
                value={importCode}
                onChange={(e) => {
                  setImportCode(e.target.value);
                  if (importFeedback) setImportFeedback(null);
                }}
                placeholder="Tempel string Base64 save di sini..."
                className="w-full rounded border border-slate-700 bg-[#1B2230] p-2 font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-[#C59B27] focus:outline-none"
              />
              {importFeedback && (
                <div
                  className={`rounded border px-2.5 py-1.5 text-xs ${
                    importFeedback.tone === 'ok'
                      ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#22C55E]'
                      : 'border-[#A61C3C] bg-[#A61C3C]/15 text-rose-300'
                  }`}
                >
                  {importFeedback.message}
                </div>
              )}
              <button
                type="button"
                onClick={handleImportSave}
                disabled={!importCode.trim()}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded bg-[#C59B27] px-3 py-2 text-xs font-bold text-[#0B0F19] transition hover:bg-[#d8ad31] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Muat Save</span>
              </button>
            </div>
          </section>

          {/* 3. Reset Run / New Game */}
          <section className="rounded-lg border border-[#A61C3C]/60 bg-[#A61C3C]/10 p-3.5">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-200">
              <RotateCcw className="h-4 w-4 text-rose-400" />
              Reset Run / New Game
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Mengulang progres run saat ini kembali ke Hari 1. Rekor Best Run tetap tersimpan
              permanen.
            </p>

            {resetStep === 2 && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded border border-[#A61C3C] bg-[#0B0F19]/90 px-3 py-2 text-[11px] text-rose-200">
                <span>Yakin? Semua hero, resource &amp; Hall of the Fallen akan direset.</span>
                <button
                  type="button"
                  onClick={() => setResetStep(1)}
                  className="shrink-0 font-bold text-slate-300 underline hover:text-white"
                >
                  Batal
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleNewGame}
              className={`mt-3 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-bold transition ${
                resetStep === 2
                  ? 'border-[#A61C3C] bg-[#A61C3C] text-white hover:bg-[#be2246]'
                  : 'border-[#A61C3C]/70 bg-[#0B0F19] text-rose-200 hover:bg-[#A61C3C]/25'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>
                {resetStep === 2 ? 'Konfirmasi Mulai Run Baru (2/2)' : 'Mulai Run Baru'}
              </span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
