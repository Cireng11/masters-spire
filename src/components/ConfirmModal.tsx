import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { soundManager } from '../utils/soundManager';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  singleStep?: boolean;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  consequences = [],
  confirmLabel,
  cancelLabel = 'Batal',
  singleStep = false,
  danger = true,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (open) setStep(1);
  }, [open]);

  if (!open) return null;

  const handlePrimary = () => {
    soundManager.play('click');
    if (!singleStep && step === 1) {
      setStep(2);
      return;
    }
    onConfirm();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div
        className={`w-full max-w-md rounded-lg border bg-[#1B2230] p-5 shadow-2xl ${
          danger ? 'border-[#A61C3C]' : 'border-[#C59B27]'
        }`}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 ${danger ? 'text-[#A61C3C]' : 'text-[#C59B27]'}`}
            />
            <h3 className="text-base font-bold text-slate-100">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300">{description}</p>

        {consequences.length > 0 && (
          <ul className="mt-3 space-y-1 rounded border border-slate-700/80 bg-[#0B0F19] p-3 text-xs text-slate-300">
            {consequences.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className={danger ? 'text-[#A61C3C]' : 'text-[#C59B27]'}>•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        {!singleStep && (
          <div className="mt-4 flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Konfirmasi 2-Tap ({step}/2)</span>
            {step === 2 && (
              <span className="font-semibold text-[#C59B27]">
                Tekan sekali lagi untuk mengeksekusi!
              </span>
            )}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded border border-slate-600 bg-[#0B0F19] px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handlePrimary}
            className={`min-h-[44px] rounded px-3 py-2 text-sm font-bold text-white transition ${
              !singleStep && step === 1
                ? 'border border-[#C59B27] bg-[#C59B27]/20 text-[#C59B27] hover:bg-[#C59B27]/30'
                : danger
                  ? 'bg-[#A61C3C] hover:bg-[#be2246]'
                  : 'bg-[#C59B27] text-[#0B0F19] hover:bg-[#d8ad31]'
            }`}
          >
            {singleStep ? confirmLabel : step === 1 ? 'Lanjutkan (1/2)' : `${confirmLabel} (2/2)`}
          </button>
        </div>
      </div>
    </div>
  );
}
