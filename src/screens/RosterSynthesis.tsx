import { useMemo, useRef, useState } from 'react';
import { Backpack, Coins, Flame, Shield, Sparkles, Sword, Users } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  HeroCard,
  equipmentTierColor,
  rarityColor,
  rarityStars,
} from '../components/HeroCard';
import { HeroPortrait } from '../components/HeroPortrait';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import {
  EQUIPMENT_EFFECT_META,
  EQUIPMENT_TIER_LABEL,
  formatEquipmentStats,
} from '../data/equipment';
import { resolveDialogue } from '../engine/dialogueEngine';
import { MAX_LEVEL, synthesisTransferExp } from '../engine/stats';
import { MAX_SYNTH_BONUS_COUNT } from '../engine/synthesis';
import { useGameStore } from '../store/useGameStore';
import {
  getAllPartyHeroIds,
  type EquipmentSlot,
  type Hero,
  type NewcomerRejectionInfo,
  type PartyId,
  type Rarity,
  type Role,
} from '../types';
import { soundManager } from '../utils/soundManager';

const ROLES: Array<'ALL' | Role> = ['ALL', 'TANK', 'WARRIOR', 'RANGER', 'MAGE', 'HEALER'];
const RARITIES: Array<'ALL' | Rarity> = ['ALL', 1, 2, 3, 4];
type RosterTab = 'party1' | 'party2' | 'bench';

export function RosterSynthesis() {
  const activeRoster = useGameStore((s) => s.activeRoster);
  const parties = useGameStore((s) => s.parties);
  const resources = useGameStore((s) => s.resources);
  const inventory = useGameStore((s) => s.inventory ?? []);
  const assignToParty = useGameStore((s) => s.assignToParty);
  const forceAssignToParty = useGameStore((s) => s.forceAssignToParty);
  const removeFromParty = useGameStore((s) => s.removeFromParty);
  const synthesize = useGameStore((s) => s.synthesize);
  const equipItem = useGameStore((s) => s.equipItem);
  const unequipItem = useGameStore((s) => s.unequipItem);
  const salvageItem = useGameStore((s) => s.salvageItem);

  const [rosterTab, setRosterTab] = useState<RosterTab>('party1');
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');
  const [sideTab, setSideTab] = useState<'synthesis' | 'equipment'>('synthesis');
  const [slotFilter, setSlotFilter] = useState<'ALL' | EquipmentSlot>('ALL');
  const [mainHeroId, setMainHeroId] = useState<string>('');
  const [equipHeroId, setEquipHeroId] = useState<string>('');
  const [fodderIds, setFodderIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingRejection, setPendingRejection] = useState<NewcomerRejectionInfo | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    dialogue?: string;
    isErr?: boolean;
  } | null>(null);

  const sidePanelRef = useRef<HTMLElement>(null);

  const aliveRoster = useMemo(
    () => activeRoster.filter((h) => h.status === 'ALIVE'),
    [activeRoster],
  );

  const allPartyIdSet = useMemo(() => getAllPartyHeroIds(parties), [parties]);

  const party1Heroes = useMemo(
    () =>
      parties[1]
        .map((id) => aliveRoster.find((h) => h.id === id))
        .filter((h): h is Hero => Boolean(h)),
    [parties, aliveRoster],
  );

  const party2Heroes = useMemo(
    () =>
      parties[2]
        .map((id) => aliveRoster.find((h) => h.id === id))
        .filter((h): h is Hero => Boolean(h)),
    [parties, aliveRoster],
  );

  const benchHeroes = useMemo(
    () => aliveRoster.filter((h) => !allPartyIdSet.has(h.id)),
    [aliveRoster, allPartyIdSet],
  );

  const currentTabHeroes =
    rosterTab === 'party1' ? party1Heroes : rosterTab === 'party2' ? party2Heroes : benchHeroes;

  const filteredRoster = useMemo(
    () =>
      currentTabHeroes.filter(
        (h) =>
          (roleFilter === 'ALL' || h.role === roleFilter) &&
          (rarityFilter === 'ALL' || h.rarity === rarityFilter),
      ),
    [currentTabHeroes, roleFilter, rarityFilter],
  );

  const mainHero = aliveRoster.find((h) => h.id === mainHeroId) ?? null;
  const equipHero =
    aliveRoster.find((h) => h.id === equipHeroId) ??
    party1Heroes[0] ??
    party2Heroes[0] ??
    aliveRoster[0] ??
    null;

  const filteredInventory = useMemo(
    () =>
      inventory
        .filter((item) => slotFilter === 'ALL' || item.slot === slotFilter)
        .sort((a, b) => b.tier - a.tier || a.slot.localeCompare(b.slot)),
    [inventory, slotFilter],
  );

  const fodders = fodderIds
    .map((id) => aliveRoster.find((h) => h.id === id))
    .filter((h): h is Hero => h !== undefined && h.id !== mainHeroId && !allPartyIdSet.has(h.id));

  const goldCost = mainHero ? 80 * mainHero.rarity : 0;
  const expPreview = fodders.reduce((sum, f) => sum + synthesisTransferExp(f), 0);

  const bonusPreview = useMemo(() => {
    if (!mainHero) return { hp: 0, atk: 0, slotsUsed: 0 };
    let slots = mainHero.synthBonusCount;
    let hp = 0;
    let atk = 0;
    for (const f of fodders) {
      if (slots >= MAX_SYNTH_BONUS_COUNT) break;
      slots += 1;
      hp += 2 * f.rarity;
      atk += 1 * f.rarity;
    }
    return { hp, atk, slotsUsed: slots - mainHero.synthBonusCount };
  }, [mainHero, fodders]);

  const isMainAtMaxLevel = Boolean(mainHero && mainHero.level >= MAX_LEVEL[mainHero.rarity]);
  const sameStarFodderCount = mainHero
    ? fodders.filter((f) => f.rarity === mainHero.rarity).length
    : 0;
  const willPromote = Boolean(
    mainHero && isMainAtMaxLevel && mainHero.rarity < 4 && sameStarFodderCount >= 2,
  );
  const nextRarity = mainHero && mainHero.rarity < 4 ? ((mainHero.rarity + 1) as Rarity) : null;

  const canSynthesize = Boolean(
    mainHero && fodders.length >= 1 && fodders.length <= 3 && resources.gold >= goldCost,
  );

  const handleAssignParty = (heroId: string, targetPartyId: PartyId) => {
    const res = assignToParty(heroId, targetPartyId);
    if (!res.ok) {
      if (res.rejection) {
        soundManager.play('hit');
        setPendingRejection(res.rejection);
        return;
      }
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
    if (fodderIds.includes(heroId)) {
      setFodderIds((prev) => prev.filter((id) => id !== heroId));
    }
  };

  const handleForceAssignParty = () => {
    if (!pendingRejection) return;
    const res = forceAssignToParty(
      pendingRejection.newcomerId,
      pendingRejection.targetPartyId,
      pendingRejection.rejectorId,
    );
    const info = pendingRejection;
    setPendingRejection(null);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('command');
    if (fodderIds.includes(info.newcomerId)) {
      setFodderIds((prev) => prev.filter((id) => id !== info.newcomerId));
    }
    setFeedback({
      text: `Otoritas Master! ${info.newcomerName} dipaksa masuk Party ${info.targetPartyId}. ${info.newcomerName} & ${info.rejectorName} terkena status FRIKSI (3 Battle).`,
    });
  };

  const handleRemoveFromParty = (heroId: string) => {
    const res = removeFromParty(heroId);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
  };

  const handleSelectMain = (heroId: string) => {
    soundManager.play('click');
    setMainHeroId((prev) => (prev === heroId ? '' : heroId));
    setFodderIds((prev) => prev.filter((id) => id !== heroId));
    setSideTab('synthesis');
  };

  const handleSelectEquipHero = (heroId: string) => {
    soundManager.play('click');
    setEquipHeroId(heroId);
    setSideTab('equipment');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      sidePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleToggleFodder = (heroId: string) => {
    if (heroId === mainHeroId || allPartyIdSet.has(heroId)) return;
    soundManager.play('click');
    setFodderIds((prev) => {
      if (prev.includes(heroId)) return prev.filter((id) => id !== heroId);
      if (prev.length >= 3) return prev;
      return [...prev, heroId];
    });
    setSideTab('synthesis');
  };

  const handleEquip = (itemId: string) => {
    if (!equipHero) return;
    const item = inventory.find((i) => i.id === itemId);
    const res = equipItem(equipHero.id, itemId);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
    setFeedback({
      text: `${item?.name ?? 'Equipment'} dipasang pada ${equipHero.name}.`,
    });
  };

  const handleUnequip = (slot: EquipmentSlot) => {
    if (!equipHero) return;
    const res = unequipItem(equipHero.id, slot);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
    setFeedback({
      text: `Slot ${slot === 'WEAPON' ? 'Weapon' : 'Armor'} milik ${equipHero.name} dilepas ke Inventory.`,
    });
  };

  const handleSalvage = (itemId: string) => {
    const item = inventory.find((i) => i.id === itemId);
    const res = salvageItem(itemId);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
    setFeedback({
      text: `${item?.name ?? 'Item'} dijual (Salvage) untuk +${res.goldGained} Gold.`,
    });
  };

  const handleConfirmSynthesis = () => {
    if (!mainHero || fodders.length === 0) return;
    const sacrificedNames = fodders.map((f) => f.name).join(', ');
    const dialogue = resolveDialogue('ON_SYNTHESIS_SACRIFICE', mainHero.name, mainHero.traits, {
      hero: mainHero.name,
      ally: fodders[0].name,
    });

    const res = synthesize(
      mainHero.id,
      fodders.map((f) => f.id),
    );
    setConfirmOpen(false);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('synthesis');
    setFodderIds([]);
    const titleChanged = res.promoted && res.newName !== res.previousName;
    const promoText = res.promoted
      ? titleChanged
        ? ` • PROMOTE ke ${res.newRarity}★! Gelar baru: "${res.newName}"!`
        : ` • PROMOTE ke ${res.newRarity}★!`
      : '';
    setFeedback({
      text: `${res.previousName} menyerap ${sacrificedNames} (+${res.expGained} EXP${promoText}).`,
      dialogue: dialogue.text,
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-5">
      {feedback && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm ${
            feedback.isErr
              ? 'border-[#A61C3C] bg-[#A61C3C]/15 text-rose-200'
              : 'border-[#C59B27]/60 bg-[#C59B27]/10 text-amber-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold">{feedback.text}</div>
              {feedback.dialogue && (
                <div className="mt-1 italic text-amber-200/90">{feedback.dialogue}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-slate-400 hover:text-slate-100"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Roster & Dual Party Management */}
        <section className="space-y-3 lg:col-span-8">
          <div className="space-y-2.5 rounded-lg border border-slate-700/80 bg-[#1B2230] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Users className="h-4 w-4 text-[#C59B27]" />
                <span>Roster Aktif ({aliveRoster.length}/20)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'ALL' | Role)}
                  className="rounded border border-slate-700 bg-[#0B0F19] px-2 py-1 text-xs text-slate-200"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      Role: {r}
                    </option>
                  ))}
                </select>
                <select
                  value={String(rarityFilter)}
                  onChange={(e) =>
                    setRarityFilter(
                      e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as Rarity),
                    )
                  }
                  className="rounded border border-slate-700 bg-[#0B0F19] px-2 py-1 text-xs text-slate-200"
                >
                  {RARITIES.map((r) => (
                    <option key={String(r)} value={String(r)}>
                      {r === 'ALL' ? 'Rarity: ALL' : `${r}★`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3 Separated Tabs: Party 1, Party 2, Cadangan */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  setRosterTab('party1');
                }}
                className={`min-h-[38px] rounded border px-2 py-1.5 text-xs font-bold transition ${
                  rosterTab === 'party1'
                    ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                    : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                }`}
              >
                Party 1 ({party1Heroes.length}/4)
              </button>
              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  setRosterTab('party2');
                }}
                className={`min-h-[38px] rounded border px-2 py-1.5 text-xs font-bold transition ${
                  rosterTab === 'party2'
                    ? 'border-sky-400 bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/70'
                    : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                }`}
              >
                Party 2 ({party2Heroes.length}/4)
              </button>
              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  setRosterTab('bench');
                }}
                className={`min-h-[38px] rounded border px-2 py-1.5 text-xs font-bold transition ${
                  rosterTab === 'bench'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/70'
                    : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                }`}
              >
                Cadangan ({benchHeroes.length})
              </button>
            </div>
          </div>

          {filteredRoster.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 bg-[#1B2230]/50 p-8 text-center text-xs text-slate-400">
              {rosterTab === 'party1'
                ? 'Party 1 masih kosong. Buka tab Cadangan untuk menambahkan hero ke Party 1.'
                : rosterTab === 'party2'
                  ? 'Party 2 masih kosong. Buka tab Cadangan untuk menambahkan hero ke Party 2.'
                  : 'Tidak ada hero di Cadangan yang cocok dengan filter. Semua hero sudah masuk party atau lakukan Summon di Lobby.'}
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {filteredRoster.map((hero) => {
                const inParty1 = parties[1].includes(hero.id);
                const inParty2 = parties[2].includes(hero.id);
                const inAnyParty = inParty1 || inParty2;
                const isMain = mainHeroId === hero.id;
                const isFodder = fodderIds.includes(hero.id);
                const isEquipTarget = sideTab === 'equipment' && equipHero?.id === hero.id;
                const readyUpStar = hero.rarity < 4 && hero.level >= MAX_LEVEL[hero.rarity];
                const otherPartyId: PartyId = inParty1 ? 2 : 1;
                const otherPartyFull = parties[otherPartyId].length >= 4;

                return (
                  <HeroCard
                    key={hero.id}
                    hero={hero}
                    inParty={inAnyParty}
                    selected={isMain || isFodder || isEquipTarget}
                    badge={
                      isMain
                        ? 'UTAMA'
                        : isFodder
                          ? 'TUMBAL'
                          : isEquipTarget
                            ? 'EQUIP'
                            : readyUpStar
                              ? '⭐ SIAP UP STAR'
                              : undefined
                    }
                    action={
                      inAnyParty ? (
                        <div className="space-y-1.5 text-[11px]">
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveFromParty(hero.id)}
                              className="min-h-[34px] rounded border border-rose-500/60 bg-rose-500/15 font-semibold text-rose-200 transition hover:bg-rose-500/25"
                            >
                              Keluarkan
                            </button>
                            <button
                              type="button"
                              disabled={otherPartyFull}
                              onClick={() => handleAssignParty(hero.id, otherPartyId)}
                              className="min-h-[34px] rounded border border-sky-400/60 bg-sky-500/15 font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              Pindah → P{otherPartyId}
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => handleSelectEquipHero(hero.id)}
                              className={`min-h-[32px] rounded border font-semibold transition ${
                                isEquipTarget
                                  ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                                  : 'border-slate-600 bg-[#0B0F19] text-sky-300 hover:border-sky-400'
                              }`}
                            >
                              Equip
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectMain(hero.id)}
                              className={`min-h-[32px] rounded border font-semibold transition ${
                                isMain
                                  ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                                  : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-[#C59B27]'
                              }`}
                            >
                              {isMain ? 'Utama✓' : 'Utama'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-[11px]">
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              disabled={parties[1].length >= 4}
                              onClick={() => handleAssignParty(hero.id, 1)}
                              className="min-h-[34px] rounded border border-[#C59B27]/70 bg-[#C59B27]/15 font-semibold text-amber-200 transition hover:bg-[#C59B27]/25 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              + Party 1
                            </button>
                            <button
                              type="button"
                              disabled={parties[2].length >= 4}
                              onClick={() => handleAssignParty(hero.id, 2)}
                              className="min-h-[34px] rounded border border-sky-400/70 bg-sky-500/15 font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              + Party 2
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              onClick={() => handleSelectEquipHero(hero.id)}
                              className={`min-h-[32px] rounded border font-semibold transition ${
                                isEquipTarget
                                  ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                                  : 'border-slate-600 bg-[#0B0F19] text-sky-300 hover:border-sky-400'
                              }`}
                            >
                              Equip
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectMain(hero.id)}
                              className={`min-h-[32px] rounded border font-semibold transition ${
                                isMain
                                  ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                                  : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-[#C59B27]'
                              }`}
                            >
                              {isMain ? 'Utama✓' : 'Utama'}
                            </button>
                            <button
                              type="button"
                              disabled={isMain || (!isFodder && fodderIds.length >= 3)}
                              onClick={() => handleToggleFodder(hero.id)}
                              className={`min-h-[32px] rounded border font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                                isFodder
                                  ? 'border-[#A61C3C] bg-[#A61C3C] text-white'
                                  : 'border-slate-600 bg-[#0B0F19] text-rose-300 hover:border-[#A61C3C]'
                              }`}
                            >
                              {isFodder ? 'Tumbal✓' : 'Tumbal'}
                            </button>
                          </div>
                        </div>
                      )
                    }
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Right Panel: Synthesis Chamber & Equipment/Inventory */}
        <aside ref={sidePanelRef} className="lg:col-span-4">
          <div className="sticky top-16 space-y-3 rounded-lg border border-slate-700/80 bg-[#1B2230] p-3.5 sm:p-4">
            {/* Panel Switcher */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  setSideTab('synthesis');
                }}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded border text-xs font-bold transition ${
                  sideTab === 'synthesis'
                    ? 'border-[#A61C3C] bg-[#A61C3C] text-white'
                    : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                Synthesis
              </button>
              <button
                type="button"
                onClick={() => {
                  soundManager.play('click');
                  setSideTab('equipment');
                }}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded border text-xs font-bold transition ${
                  sideTab === 'equipment'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50'
                    : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                }`}
              >
                <Backpack className="h-3.5 w-3.5" />
                Equipment ({inventory.length})
              </button>
            </div>

            {sideTab === 'synthesis' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-rose-200">
                    <Flame className="h-4 w-4 text-[#A61C3C]" />
                    Synthesis Chamber
                  </h2>
                  <span className="text-[11px] text-slate-400">+0 Hari</span>
                </div>

                <div className="rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                  <div className="text-[11px] text-slate-400">Hero Utama</div>
                  {mainHero ? (
                    <div className="mt-1.5 space-y-2">
                      <div className="flex items-center gap-3">
                        <HeroPortrait hero={mainHero} size="lg" morale={mainHero.morale} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="min-w-0 flex-1 truncate font-bold text-slate-100"
                              title={mainHero.name}
                            >
                              {mainHero.name}
                            </span>
                            <span className={`shrink-0 font-bold ${rarityColor(mainHero.rarity)}`}>
                              {rarityStars(mainHero.rarity)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            <span className="rounded border border-slate-700/80 bg-[#1B2230] px-1.5 py-0.5 text-[10px] text-slate-300">
                              {ARCHETYPE_BY_ID[mainHero.archetypeId]?.name ?? mainHero.archetypeId}
                            </span>
                            <span>
                              Lv.{mainHero.level}/{MAX_LEVEL[mainHero.rarity]}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Bonus Sintesis: {mainHero.synthBonusCount}/{MAX_SYNTH_BONUS_COUNT} (+
                            {mainHero.synthBonusHp} HP, +{mainHero.synthBonusAtk} ATK)
                          </div>
                        </div>
                      </div>

                      {/* Up Star (Promote) Indicator Banner */}
                      {mainHero.rarity < 4 ? (
                        isMainAtMaxLevel ? (
                          <div className="rounded border border-amber-400/70 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200">
                            ⭐ SIAP UP STAR! Pilih 2 tumbal {mainHero.rarity}★ untuk Promote ke{' '}
                            {mainHero.rarity + 1}★
                          </div>
                        ) : (
                          <div className="rounded border border-slate-700 bg-[#1B2230] px-2.5 py-1.5 text-[11px] text-slate-300">
                            Up Star: Capai Lv.{MAX_LEVEL[mainHero.rarity]} + tumbalkan 2 hero{' '}
                            {mainHero.rarity}★ untuk Promote ke {mainHero.rarity + 1}★
                          </div>
                        )
                      ) : (
                        <div className="rounded border border-fuchsia-500/40 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-300">
                          ★ Bintang Maksimal (4★ • Max Lv.25)
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1 text-slate-500">Pilih 1 Hero Utama dari roster.</div>
                  )}
                </div>

                <div className="rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Hero Tumbal ({fodders.length}/3)</span>
                    {fodders.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFodderIds([])}
                        className="text-rose-400 hover:underline"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                  {fodders.length === 0 ? (
                    <div className="mt-1 text-slate-500">
                      Pilih 1–3 hero cadangan (bukan di Active Party).
                    </div>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {fodders.map((f) => (
                        <li
                          key={f.id}
                          className="flex items-center justify-between gap-2 text-rose-200"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <HeroPortrait hero={f} size="xs" morale={f.morale} />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium" title={f.name}>
                                {f.name}
                              </div>
                              <div className="truncate text-[10px] text-slate-400">
                                {ARCHETYPE_BY_ID[f.archetypeId]?.name ?? f.archetypeId} • Lv.
                                {f.level}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            {rarityStars(f.rarity)} • +{synthesisTransferExp(f)} EXP
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {mainHero && fodders.length > 0 && (
                  <div className="space-y-1.5 rounded border border-[#C59B27]/40 bg-[#0B0F19] p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Biaya Gold</span>
                      <span
                        className={
                          resources.gold >= goldCost
                            ? 'font-bold text-[#C59B27]'
                            : 'font-bold text-rose-400'
                        }
                      >
                        {goldCost} Gold
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Transfer EXP</span>
                      <span className="font-bold text-[#22C55E]">+{expPreview} EXP</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Bonus Stat Permanen</span>
                      <span className="font-semibold text-sky-300">
                        +{bonusPreview.hp} HP / +{bonusPreview.atk} ATK
                      </span>
                    </div>
                    {willPromote && nextRarity && (
                      <div className="mt-1 space-y-0.5 rounded border border-amber-400/60 bg-amber-500/20 px-2.5 py-1.5 text-amber-200">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-300">
                          <Sparkles className="h-3.5 w-3.5" />
                          PROMOTE: {mainHero.rarity}★ → {nextRarity}★!
                        </div>
                        <div className="text-[11px]">
                          Max Level: Lv.{MAX_LEVEL[mainHero.rarity]} → Lv.{MAX_LEVEL[nextRarity]}
                        </div>
                      </div>
                    )}
                    <div className="pt-1 text-[11px] text-rose-300">
                      Penalti Morale: -{5 * fodders.length} seluruh roster (Penakut -
                      {8 * fodders.length}; Loyal &amp; Egois kebal).
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!canSynthesize}
                  onClick={() => setConfirmOpen(true)}
                  className={`min-h-[44px] w-full rounded px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    willPromote && nextRarity
                      ? 'bg-gradient-to-r from-amber-500 to-[#C59B27] text-[#0B0F19] hover:from-amber-400 hover:to-[#d8ad31]'
                      : 'bg-[#A61C3C] text-white hover:bg-[#be2246]'
                  }`}
                >
                  {willPromote && nextRarity
                    ? `⭐ PROMOTE KE ${nextRarity}★ (${goldCost} Gold)`
                    : `Eksekusi Synthesis (${goldCost} Gold)`}
                </button>
              </div>
            ) : (
              /* EQUIPMENT & INVENTORY PANEL */
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-sky-200">
                    <Backpack className="h-4 w-4 text-sky-400" />
                    Equipment &amp; Inventory
                  </h2>
                  <span className="text-[11px] text-slate-400">2 Slot / Hero</span>
                </div>

                {/* Selected Hero & 2 Equipment Slots */}
                <div className="rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                  {equipHero ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <HeroPortrait hero={equipHero} size="sm" morale={equipHero.morale} />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-100">
                              {equipHero.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {equipHero.role} • Lv.{equipHero.level} •{' '}
                              <span className={rarityColor(equipHero.rarity)}>
                                {rarityStars(equipHero.rarity)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <select
                          aria-label="Pilih Hero untuk Equipment"
                          value={equipHero.id}
                          onChange={(e) => setEquipHeroId(e.target.value)}
                          className="max-w-[125px] rounded border border-slate-700 bg-[#1B2230] px-1.5 py-1 text-[11px] text-slate-200"
                        >
                          {aliveRoster.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* 2 Slots: Weapon & Armor */}
                      {(['WEAPON', 'ARMOR'] as const).map((slot) => {
                        const item =
                          slot === 'WEAPON'
                            ? equipHero.equipment?.weapon
                            : equipHero.equipment?.armor;
                        return (
                          <div
                            key={slot}
                            className={`rounded border p-2 ${
                              item
                                ? equipmentTierColor(item.tier)
                                : 'border-dashed border-slate-700 bg-[#1B2230]/50 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5 font-bold">
                                {slot === 'WEAPON' ? (
                                  <Sword className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <Shield className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {item
                                    ? item.name
                                    : slot === 'WEAPON'
                                      ? 'Slot Weapon (Kosong)'
                                      : 'Slot Armor (Kosong)'}
                                </span>
                              </div>
                              {item && (
                                <button
                                  type="button"
                                  onClick={() => handleUnequip(slot)}
                                  className="shrink-0 rounded border border-slate-600 bg-[#0B0F19] px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-rose-400 hover:text-rose-200"
                                >
                                  Lepas
                                </button>
                              )}
                            </div>
                            {item && (
                              <div className="mt-1 space-y-0.5 text-[10px] opacity-90">
                                <div>
                                  {EQUIPMENT_TIER_LABEL[item.tier]} • {formatEquipmentStats(item)}
                                </div>
                                {item.effect !== 'NONE' && (
                                  <div className="text-amber-200">
                                    {EQUIPMENT_EFFECT_META[item.effect].label}:{' '}
                                    {EQUIPMENT_EFFECT_META[item.effect].description}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-slate-500">Belum ada hero aktif.</div>
                  )}
                </div>

                {/* Inventory List */}
                <div className="rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-200">
                      Inventory ({inventory.length})
                    </span>
                    <div className="flex gap-1 text-[10px]">
                      {(['ALL', 'WEAPON', 'ARMOR'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setSlotFilter(f)}
                          className={`rounded border px-2 py-0.5 font-semibold ${
                            slotFilter === f
                              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                              : 'border-slate-700 bg-[#1B2230] text-slate-400'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredInventory.length === 0 ? (
                    <div className="rounded border border-dashed border-slate-800 py-5 text-center text-[11px] text-slate-500">
                      Inventory kosong. Berburu Equipment di tab{' '}
                      <span className="text-amber-300">Reruntuhan Luar</span> di Lobby!
                    </div>
                  ) : (
                    <div className="max-h-[340px] space-y-2 overflow-y-auto pr-0.5">
                      {filteredInventory.map((item) => (
                        <div
                          key={item.id}
                          className={`rounded border p-2 ${equipmentTierColor(item.tier)}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 font-bold">
                                {item.slot === 'WEAPON' ? (
                                  <Sword className="h-3 w-3 shrink-0" />
                                ) : (
                                  <Shield className="h-3 w-3 shrink-0" />
                                )}
                                <span className="truncate">{item.name}</span>
                              </div>
                              <div className="text-[10px] opacity-85">
                                {EQUIPMENT_TIER_LABEL[item.tier]} • {formatEquipmentStats(item)}
                              </div>
                              {item.effect !== 'NONE' && (
                                <div className="mt-0.5 text-[10px] text-amber-200">
                                  {EQUIPMENT_EFFECT_META[item.effect].label} —{' '}
                                  {EQUIPMENT_EFFECT_META[item.effect].description}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                            <button
                              type="button"
                              disabled={!equipHero}
                              onClick={() => handleEquip(item.id)}
                              className="min-h-[32px] rounded bg-sky-500/25 px-2 py-1 font-bold text-sky-100 hover:bg-sky-500/40 disabled:opacity-40"
                            >
                              Pasang
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSalvage(item.id)}
                              className="flex min-h-[32px] items-center justify-center gap-1 rounded border border-[#C59B27]/50 bg-[#0B0F19]/80 px-2 py-1 font-semibold text-[#C59B27] hover:bg-[#C59B27]/15"
                            >
                              <Coins className="h-3 w-3" />
                              Jual (+{item.sellGold}G)
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title={
          willPromote && nextRarity
            ? `Konfirmasi Promote ke ${nextRarity}★`
            : 'Konfirmasi Pengorbanan Synthesis'
        }
        description={
          mainHero
            ? `Korbankan ${fodders.length} hero tumbal untuk memperkuat ${mainHero.name}?`
            : ''
        }
        consequences={[
          `Tumbal hilang PERMANEN: ${fodders.map((f) => `${f.name} (${rarityStars(f.rarity)})`).join(', ')}`,
          `Biaya: ${goldCost} Gold | Transfer: +${expPreview} EXP`,
          `Seluruh roster aktif terkena -${5 * fodders.length} Morale (Penakut -${8 * fodders.length}).`,
          ...(willPromote && mainHero && nextRarity
            ? [
                `PROMOTE AKTIF: ${mainHero.name} naik ke ${nextRarity}★ (Max Lv.${MAX_LEVEL[nextRarity]})!`,
              ]
            : []),
        ]}
        confirmLabel={willPromote && nextRarity ? `⭐ Promote ke ${nextRarity}★` : 'Korbankan'}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSynthesis}
      />

      <ConfirmModal
        open={Boolean(pendingRejection)}
        title="Penolakan Anggota Baru"
        description={
          pendingRejection
            ? `⚠️ ${pendingRejection.rejectorName} menolak kehadiran ${pendingRejection.newcomerName} di Party ${pendingRejection.targetPartyId}!`
            : ''
        }
        consequences={
          pendingRejection
            ? [
                `Batalkan: ${pendingRejection.newcomerName} tetap di Cadangan tanpa penalti.`,
                `Paksa Masuk (Otoritas Master): ${pendingRejection.newcomerName} masuk ke Party ${pendingRejection.targetPartyId} dengan Friksi (3 Battle): -15% ATK & -15% DEF.`,
                `Veteran Penolak (${pendingRejection.rejectorName}): terkena Friksi (3 Battle): -10% ATK & langsung -10 Morale.`,
                `Selesaikan 3 battle bersama party untuk menghapus Friksi dan mendapat +15 Morale (Mulai Saling Percaya).`,
              ]
            : []
        }
        confirmLabel="Paksa Masuk (Otoritas Master)"
        cancelLabel="Batalkan"
        singleStep
        onCancel={() => {
          soundManager.play('click');
          setPendingRejection(null);
        }}
        onConfirm={handleForceAssignParty}
      />
    </div>
  );
}
