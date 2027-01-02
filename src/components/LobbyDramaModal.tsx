import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Coins,
  Flame,
  Gavel,
  HandCoins,
  HeartPulse,
  ShieldAlert,
  Skull,
  Swords,
} from 'lucide-react';
import { BRAWL_BRIBE_COST, STRIKE_BRIBE_COST } from '../engine/lobbyDramaEngine';
import { useGameStore } from '../store/useGameStore';
import { soundManager } from '../utils/soundManager';
import { HeroPortrait } from './HeroPortrait';

export function LobbyDramaModal() {
  const drama = useGameStore((s) => s.pendingLobbyEvent);
  const resources = useGameStore((s) => s.resources);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const resolveLobbyDrama = useGameStore((s) => s.resolveLobbyDrama);
  const suspendSuddenLobbyInstigator = useGameStore((s) => s.suspendSuddenLobbyInstigator);
  const dismissLobbyDrama = useGameStore((s) => s.dismissLobbyDrama);

  const [error, setError] = useState<string | null>(null);

  if (!drama) return null;

  const isSudden =
    Boolean(drama.isSudden) || drama.type === 'sudden_brawl' || drama.type === 'sudden_duel';
  const isSuddenDuel = drama.type === 'sudden_duel';
  const isBrawl = drama.type === 'brawl' || drama.type === 'sudden_brawl' || isSuddenDuel;
  const bribeCost = isBrawl ? BRAWL_BRIBE_COST : STRIKE_BRIBE_COST;
  const canAffordBribe = resources.gold >= bribeCost;
  const outcome = drama.outcome ?? null;

  const involvedHeroes = drama.affectedHeroIds
    .map((id) => activeRoster.find((h) => h.id === id))
    .filter((h): h is NonNullable<typeof h> => Boolean(h));

  const instigator = activeRoster.find((h) => h.id === drama.instigatorId);
  const target = drama.targetId ? activeRoster.find((h) => h.id === drama.targetId) : undefined;

  const handleChoose = (option: 1 | 2 | 3) => {
    setError(null);
    const res = resolveLobbyDrama(option);
    if (!res.ok) {
      setError(res.reason);
      return;
    }
    if (res.outcome.fallenHeroName) {
      soundManager.play('death');
    } else if (option === 1) {
      soundManager.play('click');
    } else if (option === 3) {
      soundManager.play('hit');
    } else {
      soundManager.play('command');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lobby-drama-title"
    >
      <div
        className={`relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border bg-[#131926] shadow-2xl ${
          isBrawl
            ? 'border-[#A61C3C]/90 shadow-[0_0_32px_rgba(166,28,60,0.4)]'
            : 'border-amber-500/80 shadow-[0_0_32px_rgba(245,158,11,0.3)]'
        }`}
      >
        {/* Header */}
        <div
          className={`px-4 pt-4 pb-3 sm:px-5 ${
            isBrawl
              ? 'bg-gradient-to-br from-[#A61C3C]/40 via-[#1f1420] to-transparent'
              : 'bg-gradient-to-br from-amber-500/30 via-[#1e1b14] to-transparent'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                isBrawl
                  ? 'border-rose-400/80 bg-[#A61C3C]/40 text-rose-100'
                  : 'border-amber-400/80 bg-amber-500/25 text-amber-100'
              }`}
            >
              {isSuddenDuel ? (
                <Skull className="h-3 w-3" />
              ) : isBrawl ? (
                <Swords className="h-3 w-3" />
              ) : (
                <Ban className="h-3 w-3" />
              )}
              {isSudden ? `INSIDEN MENDADAK • HARI ${drama.day}` : `DRAMA LOBBY • HARI ${drama.day}`}
            </span>
            <span className="flex items-center gap-1 text-[11px] font-bold text-[#C59B27]">
              <Coins className="h-3.5 w-3.5" />
              {resources.gold} Gold
            </span>
          </div>

          <h2
            id="lobby-drama-title"
            className={`mt-2.5 text-base font-extrabold leading-tight sm:text-lg ${
              isBrawl ? 'text-rose-200' : 'text-amber-200'
            }`}
          >
            {drama.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">{drama.description}</p>

          {!outcome && involvedHeroes.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {involvedHeroes.map((hero) => (
                <div
                  key={hero.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0B0F19]/85 px-2.5 py-1.5"
                >
                  <HeroPortrait hero={hero} size="xs" morale={hero.morale} />
                  <div className="text-[11px]">
                    <div className="font-bold text-slate-100">
                      {hero.name}
                      {hero.id === drama.instigatorId && (
                        <span className="ml-1 text-[10px] text-rose-300">
                          ({isBrawl ? 'Pemicu' : 'Pemimpin'})
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Morale {hero.morale} • {hero.traits.join(', ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5">
          {error && (
            <div className="rounded border border-[#A61C3C] bg-[#A61C3C]/20 px-3 py-2 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          {!outcome ? (
            isBrawl ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={!canAffordBribe}
                  onClick={() => handleChoose(1)}
                  className="w-full rounded-lg border border-[#C59B27]/60 bg-[#1B2230] p-3 text-left transition hover:border-[#C59B27] hover:bg-[#232c3d] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200 sm:text-sm">
                      <HandCoins className="h-4 w-4 shrink-0 text-[#C59B27]" />
                      [Opsi 1] Lerai &amp; Kompensasi
                    </span>
                    <span className="shrink-0 rounded bg-[#0B0F19] px-2 py-0.5 text-[11px] font-bold text-[#C59B27]">
                      {BRAWL_BRIBE_COST}G
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Damai paksa. Kedua hero menderita luka ringan (-15% Max HP, min 1 HP) dan
                    Morale -5.
                  </p>
                  {!canAffordBribe && (
                    <p className="mt-1 text-[11px] font-bold text-rose-300">
                      ✕ Gold tidak cukup (butuh {BRAWL_BRIBE_COST}G).
                    </p>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(2)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F19] p-3 text-left transition hover:border-slate-500 hover:bg-[#171f2e]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-100 sm:text-sm">
                      <Gavel className="h-4 w-4 shrink-0 text-sky-400" />
                      [Opsi 2] Skors Pemicu (Gratis)
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                      GRATIS
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {instigator?.name ?? 'Pemicu'} kena status MOGOK/SKORS 1 hari (-15 Morale).{' '}
                    {target?.name ?? 'Korban'} aman tanpa luka.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(3)}
                  className="w-full rounded-lg border border-[#A61C3C]/80 bg-[#A61C3C]/15 p-3 text-left transition hover:border-rose-400 hover:bg-[#A61C3C]/25"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-rose-200 sm:text-sm">
                      <Flame className="h-4 w-4 shrink-0 text-rose-400" />
                      [Opsi 3] Biarkan Selesaikan Sendiri (Kejam)
                    </span>
                    <span className="shrink-0 rounded bg-[#A61C3C] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      RISIKO PERMADEATH
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-rose-100/85">
                    Keduanya saling serang (-40% s/d -65% Max HP). Jika HP jatuh ke ≤ 0 (atau 30%
                    fatal jika pemicu Egois/Nekat &amp; korban &lt; 50% HP), 1 hero TEWAS PERMANEN!
                    Yang selamat dapat +10 Morale &amp; +50 EXP.
                  </p>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={!canAffordBribe}
                  onClick={() => handleChoose(1)}
                  className="w-full rounded-lg border border-[#C59B27]/60 bg-[#1B2230] p-3 text-left transition hover:border-[#C59B27] hover:bg-[#232c3d] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200 sm:text-sm">
                      <HandCoins className="h-4 w-4 shrink-0 text-[#C59B27]" />
                      [Opsi 1] Uang Tutup Mulut
                    </span>
                    <span className="shrink-0 rounded bg-[#0B0F19] px-2 py-0.5 text-[11px] font-bold text-[#C59B27]">
                      {STRIKE_BRIBE_COST}G
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Langsung damai, Morale +15, dan bebas mogok hari ini.
                  </p>
                  {!canAffordBribe && (
                    <p className="mt-1 text-[11px] font-bold text-rose-300">
                      ✕ Gold tidak cukup (butuh {STRIKE_BRIBE_COST}G).
                    </p>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(2)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F19] p-3 text-left transition hover:border-slate-500 hover:bg-[#171f2e]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-100 sm:text-sm">
                      <HeartPulse className="h-4 w-4 shrink-0 text-[#22C55E]" />
                      [Opsi 2] Biarkan Istirahat 1 Hari
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                      GRATIS
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Hero terdampak berstatus MOGOK 1 hari (tidak bisa berangkat), Morale pulih +12.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(3)}
                  className="w-full rounded-lg border border-[#A61C3C]/80 bg-[#A61C3C]/15 p-3 text-left transition hover:border-rose-400 hover:bg-[#A61C3C]/25"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-rose-200 sm:text-sm">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                      [Opsi 3] Ancam Jadi Tumbal Synthesis (Intimidasi)
                    </span>
                    <span className="shrink-0 rounded bg-[#A61C3C] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      65% SUKSES
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-rose-100/85">
                    65% langsung patuh hari ini (-10 Morale). 35% gagal &amp; ricuh: hero utama
                    MOGOK 1 hari, Morale -20, dan terluka -30% Max HP (bisa fatal jika HP kritis!).
                  </p>
                </button>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <div
                className={`rounded-lg border p-3.5 ${
                  outcome.fallenHeroName
                    ? 'border-[#A61C3C] bg-[#A61C3C]/20'
                    : 'border-slate-700 bg-[#0B0F19]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                  {outcome.fallenHeroName ? (
                    <Skull className="h-4 w-4 text-rose-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-300" />
                  )}
                  <span className={outcome.fallenHeroName ? 'text-rose-200' : 'text-amber-300'}>
                    {outcome.title}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                  {outcome.description}
                </p>

                {drama.duelChronicle && drama.duelChronicle.length > 0 && (
                  <div className="mt-2.5 space-y-1 rounded border border-slate-700/80 bg-[#131926] p-2.5 text-[11px] leading-relaxed text-slate-200">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                      Kronologi Duel 1v1
                    </div>
                    {drama.duelChronicle.map((line, idx) => (
                      <div key={idx} className="text-slate-200">
                        {line}
                      </div>
                    ))}
                  </div>
                )}

                {outcome.summaryTags && outcome.summaryTags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                    {outcome.summaryTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-slate-700 bg-[#1B2230] px-2 py-0.5 text-slate-200"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {outcome.equipmentFates && outcome.equipmentFates.length > 0 && (
                  <div className="mt-2.5 space-y-1 border-t border-slate-700/70 pt-2 text-[11px]">
                    <div className="font-bold text-slate-300">Nasib Equipment Hero Gugur:</div>
                    {outcome.equipmentFates.map((fate) => (
                      <div
                        key={fate.item.id}
                        className={
                          fate.status === 'LOST' ? 'text-rose-300' : 'text-emerald-300'
                        }
                      >
                        {fate.status === 'LOST' ? '✕ HANCUR:' : '✓ DISELAMATKAN:'}{' '}
                        {fate.item.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {isSudden ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  {drama.type === 'sudden_brawl' && drama.canSuspendInstigator && (
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.play('command');
                        const res = suspendSuddenLobbyInstigator();
                        if (!res.ok) setError(res.reason);
                      }}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-400/70 bg-sky-500/20 px-4 py-2.5 text-xs font-bold text-sky-100 transition hover:bg-sky-500/30 sm:text-sm"
                    >
                      <Gavel className="h-4 w-4" />
                      Skors Pelaku 1 Hari
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.play('click');
                      dismissLobbyDrama();
                    }}
                    className="min-h-[44px] flex-1 rounded-lg bg-[#C59B27] px-4 py-2.5 text-sm font-bold text-[#0B0F19] transition hover:bg-[#d8ad31]"
                  >
                    Tutup Laporan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play('click');
                    dismissLobbyDrama();
                  }}
                  className="min-h-[44px] w-full rounded-lg bg-[#C59B27] px-4 py-2.5 text-sm font-bold text-[#0B0F19] transition hover:bg-[#d8ad31]"
                >
                  Kembali ke Lobby
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
