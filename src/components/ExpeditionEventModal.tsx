import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Compass,
  Crown,
  Flame,
  FlaskConical,
  Gem,
  Hammer,
  HeartPulse,
  Package,
  ShieldAlert,
  Skull,
  Sparkles,
  Tent,
} from 'lucide-react';
import {
  EQUIPMENT_EFFECT_META,
  EQUIPMENT_TIER_LABEL,
  formatEquipmentStats,
} from '../data/equipment';
import { EXPEDITION_EVENT_DEFINITIONS } from '../data/expeditionEvents';
import { EXPEDITION_BY_ID } from '../data/expeditions';
import { findBestUntemperedEquipment } from '../engine/expeditionEngine';
import { useGameStore } from '../store/useGameStore';
import type { ExpeditionEventId } from '../types';
import { soundManager } from '../utils/soundManager';
import { EnemyPortrait } from './EnemyPortrait';
import { equipmentTierColor } from './HeroCard';

function EventIcon({ eventId }: { eventId: ExpeditionEventId }) {
  switch (eventId) {
    case 'LOCKED_CHEST':
      return <Package className="h-6 w-6 text-amber-300" />;
    case 'SHADOW_MERCHANT':
      return <Coins className="h-6 w-6 text-[#C59B27]" />;
    case 'ABANDONED_CAMP':
      return <Tent className="h-6 w-6 text-emerald-400" />;
    case 'BLOOD_ALTAR':
      return <Flame className="h-6 w-6 text-rose-400" />;
    case 'FALLEN_ADVENTURER':
      return <Skull className="h-6 w-6 text-slate-300" />;
    case 'TOXIC_COLLAPSE':
      return <AlertTriangle className="h-6 w-6 text-rose-400" />;
    case 'HIDDEN_RIFT_SOVEREIGN':
      return <Crown className="h-6 w-6 text-amber-300" />;
    case 'HIDDEN_WANDERING_FORGEMASTER':
      return <Hammer className="h-6 w-6 text-amber-300" />;
  }
}

export function ExpeditionEventModal() {
  const activeEvent = useGameStore((s) => s.activeExpeditionEvent);
  const resources = useGameStore((s) => s.resources);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const parties = useGameStore((s) => s.parties);
  const activePartyId = useGameStore((s) => s.activePartyId);
  const potions = useGameStore((s) => s.potions);
  const inventory = useGameStore((s) => s.inventory);
  const resolveExpeditionEvent = useGameStore((s) => s.resolveExpeditionEvent);
  const dismissExpeditionEvent = useGameStore((s) => s.dismissExpeditionEvent);

  const [error, setError] = useState<string | null>(null);

  const bestUntempered = useMemo(() => {
    if (!activeEvent || activeEvent.eventId !== 'HIDDEN_WANDERING_FORGEMASTER') return null;
    return findBestUntemperedEquipment({
      version: '1.5.0',
      mode: 'NORMAL',
      dayCount: 1,
      resources,
      highestFloorCleared: 0,
      dormFreeVoucher: false,
      activeRoster,
      parties,
      activePartyId,
      potions,
      fallenRoster: [],
      inventory: inventory ?? [],
      activeCombatState: null,
      settings: { combatSpeed: 1, soundEnabled: true },
    });
  }, [activeEvent, resources, activeRoster, parties, activePartyId, potions, inventory]);

  if (!activeEvent) return null;

  const zone = EXPEDITION_BY_ID[activeEvent.zoneId];
  const def = EXPEDITION_EVENT_DEFINITIONS[activeEvent.eventId];
  if (!zone || !def) return null;

  const options = def.getOptions(zone);
  const isAnomaly = activeEvent.isAnomaly;
  const outcome = activeEvent.outcome ?? null;

  const optionADisabled =
    (activeEvent.eventId === 'SHADOW_MERCHANT' && resources.gold < zone.merchantCost) ||
    (activeEvent.eventId === 'HIDDEN_WANDERING_FORGEMASTER' && !bestUntempered);

  const optionADisabledReason =
    activeEvent.eventId === 'SHADOW_MERCHANT' && resources.gold < zone.merchantCost
      ? `Gold tidak cukup (butuh ${zone.merchantCost}G, punya ${resources.gold}G)`
      : activeEvent.eventId === 'HIDDEN_WANDERING_FORGEMASTER' && !bestUntempered
        ? 'Belum ada Equipment yang belum ditempa ([Tempered])'
        : null;

  const handleChoose = (choice: 'A' | 'B') => {
    setError(null);
    const res = resolveExpeditionEvent(choice);
    if (!res.ok) {
      setError(res.reason);
      return;
    }
    if (res.triggeredCombat) {
      soundManager.play('command');
    } else if (res.outcome?.droppedEquipment || res.outcome?.temperedSummary) {
      soundManager.play('gachaEpic');
    } else if ((res.outcome?.moraleDelta ?? 0) < 0 || res.outcome?.hpSummary?.includes('-')) {
      soundManager.play('hit');
    } else {
      soundManager.play('heal');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expedition-event-title"
    >
      <div
        className={`relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border bg-[#131926] shadow-2xl ${
          isAnomaly
            ? 'border-amber-400/90 ring-2 ring-[#A61C3C]/70 shadow-[0_0_38px_rgba(245,158,11,0.35),0_0_24px_rgba(166,28,60,0.45)]'
            : activeEvent.eventId === 'TOXIC_COLLAPSE'
              ? 'border-[#A61C3C]/80'
              : 'border-slate-700'
        }`}
      >
        {/* Header */}
        <div
          className={`px-4 pt-4 pb-3 sm:px-5 ${
            isAnomaly
              ? 'bg-gradient-to-br from-[#A61C3C]/45 via-[#241320] to-amber-500/25'
              : activeEvent.eventId === 'TOXIC_COLLAPSE'
                ? 'bg-gradient-to-b from-[#A61C3C]/25 to-transparent'
                : 'bg-gradient-to-b from-amber-500/15 to-transparent'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                isAnomaly
                  ? 'animate-pulse border-amber-300 bg-gradient-to-r from-[#A61C3C] to-amber-600 text-amber-50 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                  : 'border-slate-600 bg-[#0B0F19]/80 text-[#C59B27]'
              }`}
            >
              {isAnomaly ? <Sparkles className="h-3 w-3" /> : <Compass className="h-3 w-3" />}
              {def.badge}
            </span>
            <span className="text-[11px] font-bold text-slate-400">
              {zone.code} • {zone.name}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3">
            {activeEvent.portraitSlug ? (
              <EnemyPortrait
                name={
                  activeEvent.portraitSlug === 'rift_sovereign'
                    ? 'Rift Sovereign'
                    : 'Wandering Forgemaster'
                }
                isBoss={activeEvent.portraitSlug === 'rift_sovereign'}
                size="lg"
              />
            ) : (
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                  activeEvent.eventId === 'TOXIC_COLLAPSE'
                    ? 'border-[#A61C3C]/70 bg-[#A61C3C]/20'
                    : 'border-slate-700 bg-[#0B0F19]'
                }`}
              >
                <EventIcon eventId={activeEvent.eventId} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2
                id="expedition-event-title"
                className={`text-base font-extrabold leading-tight sm:text-lg ${
                  isAnomaly ? 'text-amber-200' : 'text-slate-100'
                }`}
              >
                {activeEvent.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {activeEvent.description}
              </p>
            </div>
          </div>

          {activeEvent.initialEffectSummary && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-500/70 bg-[#A61C3C]/25 px-3 py-2 text-xs font-bold text-rose-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-300" />
              <span>{activeEvent.initialEffectSummary}</span>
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
            <div className="space-y-2.5">
              {/* Option A */}
              <button
                type="button"
                disabled={optionADisabled}
                onClick={() => handleChoose('A')}
                className={`w-full rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  isAnomaly
                    ? 'border-amber-400/80 bg-gradient-to-r from-[#A61C3C]/30 via-[#1B2230] to-amber-500/20 hover:border-amber-300 hover:from-[#A61C3C]/45'
                    : 'border-[#C59B27]/60 bg-[#1B2230] hover:border-[#C59B27] hover:bg-[#232c3d]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-200 sm:text-sm">
                    [Opsi A] {options.A.label}
                  </span>
                  {activeEvent.eventId === 'SHADOW_MERCHANT' && (
                    <span className="shrink-0 rounded bg-[#0B0F19] px-2 py-0.5 text-[11px] font-bold text-[#C59B27]">
                      {zone.merchantCost}G
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{options.A.detail}</p>
                {activeEvent.eventId === 'HIDDEN_WANDERING_FORGEMASTER' && bestUntempered && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-300">
                    Target Otomatis: {bestUntempered.item.name} ({bestUntempered.ownerName})
                  </p>
                )}
                {optionADisabledReason && (
                  <p className="mt-1 text-[11px] font-bold text-rose-300">
                    ✕ {optionADisabledReason}
                  </p>
                )}
              </button>

              {/* Option B */}
              <button
                type="button"
                onClick={() => handleChoose('B')}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F19] p-3 text-left transition hover:border-slate-500 hover:bg-[#171f2e]"
              >
                <div className="text-xs font-extrabold text-slate-100 sm:text-sm">
                  [Opsi B] {options.B.label}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{options.B.detail}</p>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-700 bg-[#0B0F19] p-3.5">
                <div className="text-sm font-extrabold text-amber-300">{outcome.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {outcome.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                  {typeof outcome.goldDelta === 'number' && outcome.goldDelta !== 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                        outcome.goldDelta > 0
                          ? 'border-[#C59B27]/60 bg-[#C59B27]/15 text-[#C59B27]'
                          : 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      <Coins className="h-3.5 w-3.5" />
                      {outcome.goldDelta > 0 ? `+${outcome.goldDelta}` : outcome.goldDelta} Gold
                    </span>
                  )}
                  {typeof outcome.gemsDelta === 'number' && outcome.gemsDelta > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-sky-400/60 bg-sky-500/15 px-2 py-0.5 text-sky-300">
                      <Gem className="h-3.5 w-3.5" />+{outcome.gemsDelta} Gems
                    </span>
                  )}
                  {typeof outcome.potionsDelta === 'number' && outcome.potionsDelta > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-[#22C55E]/60 bg-[#22C55E]/15 px-2 py-0.5 text-[#22C55E]">
                      <FlaskConical className="h-3.5 w-3.5" />+{outcome.potionsDelta} Potion
                    </span>
                  )}
                  {typeof outcome.expPerHero === 'number' && outcome.expPerHero > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-[#22C55E]/60 bg-[#22C55E]/15 px-2 py-0.5 text-[#22C55E]">
                      +{outcome.expPerHero} EXP/Hero
                    </span>
                  )}
                  {typeof outcome.moraleDelta === 'number' && outcome.moraleDelta !== 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                        outcome.moraleDelta > 0
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {outcome.moraleDelta > 0
                        ? `+${outcome.moraleDelta}`
                        : outcome.moraleDelta}{' '}
                      Morale
                    </span>
                  )}
                  {outcome.hpSummary && (
                    <span className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800/80 px-2 py-0.5 text-slate-200">
                      <HeartPulse className="h-3.5 w-3.5 text-rose-400" />
                      {outcome.hpSummary}
                    </span>
                  )}
                </div>
              </div>

              {outcome.droppedEquipment && (
                <div
                  className={`rounded-lg border p-3 text-xs ${equipmentTierColor(outcome.droppedEquipment.tier)}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold">EQUIPMENT DIPEROLEH!</span>
                    <span className="rounded bg-[#0B0F19]/80 px-1.5 py-0.5 text-[10px] font-bold">
                      {EQUIPMENT_TIER_LABEL[outcome.droppedEquipment.tier]}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-slate-100">
                    [{outcome.droppedEquipment.slot}] {outcome.droppedEquipment.name}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-90">
                    {formatEquipmentStats(outcome.droppedEquipment)}
                  </div>
                  {outcome.droppedEquipment.effect !== 'NONE' && (
                    <div className="mt-1 text-[11px] text-amber-200">
                      Pasif: {EQUIPMENT_EFFECT_META[outcome.droppedEquipment.effect].label}
                    </div>
                  )}
                </div>
              )}

              {outcome.temperedSummary && (
                <div
                  className={`rounded-lg border p-3 text-xs ${equipmentTierColor(outcome.temperedSummary.afterItem.tier)}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-300">
                      ⚡ EQUIPMENT DITEMPA (+35% STAT)!
                    </span>
                    <span className="rounded bg-[#0B0F19]/80 px-1.5 py-0.5 text-[10px] font-bold">
                      {outcome.temperedSummary.ownerName}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-slate-100">
                    {outcome.temperedSummary.afterItem.name}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-95">
                    {formatEquipmentStats(outcome.temperedSummary.afterItem)}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  dismissExpeditionEvent();
                }}
                className="min-h-[44px] w-full rounded-lg bg-[#C59B27] px-4 py-2.5 text-sm font-bold text-[#0B0F19] transition hover:bg-[#d8ad31]"
              >
                Kembali ke Lobby
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
