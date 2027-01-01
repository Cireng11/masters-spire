import { useMemo, useState } from 'react';
import {
  BedDouble,
  Compass,
  Download,
  Dumbbell,
  Flame,
  FlaskConical,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Upload,
  Users,
} from 'lucide-react';
import { HeroCard, rarityColor, rarityStars } from '../components/HeroCard';
import { ConfirmModal } from '../components/ConfirmModal';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { EXPEDITION_ZONES } from '../data/expeditions';
import { FLOORS } from '../data/floors';
import {
  MAX_LEVEL,
  canUseDorm,
  computeHeroStats,
  floorExpPerHero,
  getDormCost,
  isHeroOnStrike,
} from '../engine/stats';
import { POTION_SHOP_COST, useGameStore } from '../store/useGameStore';
import type { Hero, PartyId } from '../types';
import { soundManager } from '../utils/soundManager';

function computePartyPower(heroes: Hero[]): number {
  return heroes.reduce((total, hero) => {
    const arch = ARCHETYPE_BY_ID[hero.archetypeId];
    if (!arch) return total;
    const stats = computeHeroStats(hero, arch);
    return total + Math.round(stats.maxHp * 0.25 + stats.atk * 3 + stats.def * 2 + stats.spd * 4);
  }, 0);
}

interface LobbyProps {
  onNavigate: (tab: 'lobby' | 'roster' | 'fallen') => void;
  onOpenVictory?: () => void;
}

export function Lobby({ onNavigate, onOpenVictory }: LobbyProps) {
  const dayCount = useGameStore((s) => s.dayCount);
  const resources = useGameStore((s) => s.resources);
  const highestFloorCleared = useGameStore((s) => s.highestFloorCleared);
  const dormFreeVoucher = useGameStore((s) => s.dormFreeVoucher);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const parties = useGameStore((s) => s.parties);
  const activePartyId = useGameStore((s) => s.activePartyId);
  const potions = useGameStore((s) => s.potions);
  const setActivePartyId = useGameStore((s) => s.setActivePartyId);
  const summon = useGameStore((s) => s.summon);
  const emergencyRecruit = useGameStore((s) => s.emergencyRecruit);
  const trainHero = useGameStore((s) => s.trainHero);
  const restAtDorm = useGameStore((s) => s.restAtDorm);
  const buyPotion = useGameStore((s) => s.buyPotion);
  const startFloor = useGameStore((s) => s.startFloor);
  const startExpedition = useGameStore((s) => s.startExpedition);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const resetGame = useGameStore((s) => s.resetGame);

  const [expeditionTab, setExpeditionTab] = useState<'tower' | 'ruins'>('tower');
  const [selectedFloor, setSelectedFloor] = useState(() => Math.min(10, highestFloorCleared + 1));
  const [trainHeroId, setTrainHeroId] = useState('');
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [lastPulled, setLastPulled] = useState<Hero[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveText, setSaveText] = useState('');
  const [resetOpen, setResetOpen] = useState(false);

  const aliveRoster = useMemo(
    () => activeRoster.filter((h) => h.status === 'ALIVE'),
    [activeRoster],
  );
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
  const partyHeroes = activePartyId === 1 ? party1Heroes : party2Heroes;
  const party1Striking = useMemo(
    () => party1Heroes.filter((h) => isHeroOnStrike(h, dayCount)),
    [party1Heroes, dayCount],
  );
  const party2Striking = useMemo(
    () => party2Heroes.filter((h) => isHeroOnStrike(h, dayCount)),
    [party2Heroes, dayCount],
  );
  const activePartyStriking = activePartyId === 1 ? party1Striking : party2Striking;
  const otherPartyId: PartyId = activePartyId === 1 ? 2 : 1;
  const party1Power = useMemo(() => computePartyPower(party1Heroes), [party1Heroes]);
  const party2Power = useMemo(() => computePartyPower(party2Heroes), [party2Heroes]);
  const activePartyPower = activePartyId === 1 ? party1Power : party2Power;

  const trainableHeroes = aliveRoster.filter((h) => h.level < MAX_LEVEL[h.rarity]);
  const activeTrainId = trainableHeroes.some((h) => h.id === trainHeroId)
    ? trainHeroId
    : (trainableHeroes[0]?.id ?? '');
  const selectedTrainHero = trainableHeroes.find((h) => h.id === activeTrainId);
  const trainCost = selectedTrainHero ? 50 * selectedTrainHero.level : 0;

  const freeSlots = 20 - activeRoster.length;
  const showEmergency = activeRoster.length === 0 && resources.gems < 100;
  const dormUsable = canUseDorm(activeRoster);
  const dormCost = getDormCost(activeRoster, dormFreeVoucher);

  const floorDef = FLOORS.find((f) => f.floor === selectedFloor) ?? FLOORS[0];
  const isFirstClear = floorDef.floor > highestFloorCleared;
  const floorUnlocked = floorDef.floor <= highestFloorCleared + 1;
  const previewGold = isFirstClear
    ? floorDef.firstClearGold
    : Math.floor(floorDef.firstClearGold * 0.3);
  const previewGems = isFirstClear ? floorDef.firstClearGems : 0;
  const previewExp = floorExpPerHero(floorDef.floor, isFirstClear);

  const flash = (text: string, tone: 'ok' | 'err' = 'ok') => setNotice({ text, tone });

  const handleSummon = (count: 1 | 5) => {
    const res = summon(count);
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    const hasEpic = res.pulled.some((h) => h.rarity >= 3);
    soundManager.play(hasEpic ? 'gachaEpic' : 'gacha');
    setLastPulled(res.pulled);
    flash(`Berhasil merekrut ${res.pulled.length} hero baru!`);
  };

  const handleEmergency = () => {
    const res = emergencyRecruit();
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('gacha');
    setLastPulled(res.pulled);
    flash('Emergency Recruit aktif (+5 Hari): 3 Hero 1★ bergabung ke Party!');
  };

  const handleTrain = () => {
    if (!selectedTrainHero) return;
    const res = trainHero(selectedTrainHero.id);
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('heal');
    flash(
      `${selectedTrainHero.name} berlatih (+${res.expGained} EXP, -${res.goldCost} Gold, +1 Hari).`,
    );
  };

  const handleDorm = () => {
    const res = restAtDorm();
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('heal');
    flash(
      res.usedVoucher
        ? 'Dorm Voucher digunakan! Semua hero pulih 100% HP & +20 Morale.'
        : `Semua hero pulih 100% HP & +20 Morale (-${res.goldCost} Gold).`,
    );
  };

  const handleBuyPotion = () => {
    const res = buyPotion();
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('click');
    flash(`Membeli +1 Potion (-${res.goldCost} Gold). Total stok: ${res.potions} Potion.`);
  };

  const handleStartFloor = () => {
    const res = startFloor(floorDef.floor);
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('command');
  };

  const handleStartExpedition = (zoneId: string) => {
    const res = startExpedition(zoneId);
    if (!res.ok) {
      flash(res.reason, 'err');
      return;
    }
    soundManager.play('command');
  };

  const handleExport = () => {
    const encoded = exportSave();
    setSaveText(encoded);
    navigator.clipboard?.writeText(encoded).catch(() => {});
    flash('Save string diekspor (disalin jika clipboard diizinkan).');
  };

  const handleImport = () => {
    const res = importSave(saveText);
    if (!res.ok) {
      flash(res.error, 'err');
      return;
    }
    soundManager.play('victory');
    setSaveOpen(false);
    flash('Save berhasil dimuat!');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-5">
      {notice && (
        <div
          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs sm:text-sm ${
            notice.tone === 'ok'
              ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#22C55E]'
              : 'border-[#A61C3C] bg-[#A61C3C]/15 text-rose-300'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="ml-3 text-slate-400 hover:text-slate-100"
          >
            ✕
          </button>
        </div>
      )}

      {showEmergency && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-[#A61C3C] bg-[#A61C3C]/15 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#A61C3C]" />
            <div>
              <div className="font-bold text-rose-200">Darurat: 0 Hero & Gem &lt; 100</div>
              <p className="text-xs text-slate-300">
                Aktifkan Emergency Recruit untuk mendapat 3 Hero 1★ gratis (1 Tank, 1 Warrior, 1
                DPS/Healer) dengan penalti +5 Hari.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEmergency}
            className="min-h-[44px] shrink-0 rounded bg-[#A61C3C] px-4 py-2 text-sm font-bold text-white hover:bg-[#be2246]"
          >
            Emergency Recruit (+5 Hari)
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Expedition & Party */}
        <section className="space-y-4 lg:col-span-7">
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex w-full gap-1.5 sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play('click');
                    setExpeditionTab('tower');
                  }}
                  className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-xs font-bold transition sm:flex-none ${
                    expeditionTab === 'tower'
                      ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                      : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" />
                  Menara Utama
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play('click');
                    setExpeditionTab('ruins');
                  }}
                  className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-xs font-bold transition sm:flex-none ${
                    expeditionTab === 'ruins'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/60'
                      : 'border-slate-700 bg-[#0B0F19] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  Reruntuhan Luar (Grind &amp; Loot)
                </button>
              </div>
              <div className="flex items-center gap-2">
                {highestFloorCleared === 10 && onOpenVictory && (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.play('victory');
                      onOpenVictory();
                    }}
                    className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                  >
                    <Trophy className="h-3 w-3" />
                    Lihat Rekor Kemenangan
                  </button>
                )}
                <span className="text-xs text-slate-400">
                  Tertinggi: F{highestFloorCleared}/10
                </span>
              </div>
            </div>

            {/* Dual Party Selector for Tower & Outer Ruins */}
            <div className="mb-3 rounded-lg border border-slate-700/80 bg-[#0B0F19] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-slate-300">
                  <Users className="h-3.5 w-3.5 text-[#C59B27]" />
                  Pilih Party Ekspedisi
                </span>
                <span className="text-slate-400">
                  Aktif: <span className="font-bold text-[#C59B27]">Party {activePartyId}</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([1, 2] as PartyId[]).map((pid) => {
                  const members = pid === 1 ? party1Heroes : party2Heroes;
                  const strikingCount = (pid === 1 ? party1Striking : party2Striking).length;
                  const power = pid === 1 ? party1Power : party2Power;
                  const selected = activePartyId === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        soundManager.play('click');
                        setActivePartyId(pid);
                      }}
                      className={`flex min-h-[42px] flex-col items-start justify-center rounded border px-3 py-1.5 text-left transition ${
                        selected
                          ? 'border-[#C59B27] bg-[#C59B27]/15 text-amber-100 ring-1 ring-[#C59B27]/70'
                          : 'border-slate-700 bg-[#1B2230] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1 text-xs font-bold">
                        <span className="flex items-center gap-1.5">
                          Party {pid}
                          {strikingCount > 0 && (
                            <span className="rounded bg-[#A61C3C]/35 px-1 py-0.5 text-[9px] font-extrabold text-rose-200">
                              MOGOK
                            </span>
                          )}
                        </span>
                        <span
                          className={
                            members.length === 0 ? 'text-rose-400' : 'text-[#22C55E]'
                          }
                        >
                          {members.length}/4
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {members.length === 0 ? 'Kosong (tidak bisa berangkat)' : `PWR ${power}`}
                      </div>
                    </button>
                  );
                })}
              </div>
              {activePartyStriking.length > 0 && (
                <div className="mt-2 flex items-start gap-2 rounded border border-[#A61C3C]/80 bg-[#A61C3C]/20 px-2.5 py-2 text-[11px] text-rose-200">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>
                    <span className="font-bold">
                      {activePartyStriking.map((h) => h.name).join(', ')}
                    </span>{' '}
                    sedang <span className="font-extrabold">MOGOK</span> hari ini! Gunakan{' '}
                    <span className="font-bold">Party {otherPartyId}</span> atau ganti anggota di
                    Roster sebelum berangkat.
                  </span>
                </div>
              )}
            </div>

            {expeditionTab === 'tower' ? (
              <>
                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <span>TIER I — LOWER SPIRE (F1–F5)</span>
                      <span>Skala Dasar 1.00×</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {FLOORS.filter((f) => f.floor <= 5).map((f) => {
                        const unlocked = f.floor <= highestFloorCleared + 1;
                        const cleared = f.floor <= highestFloorCleared;
                        const active = f.floor === selectedFloor;
                        return (
                          <button
                            key={f.floor}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => setSelectedFloor(f.floor)}
                            className={`min-h-[40px] rounded border text-xs font-bold transition ${
                              active
                                ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                                : cleared
                                  ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#22C55E] hover:bg-[#22C55E]/20'
                                  : unlocked
                                    ? 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-slate-400'
                                    : 'cursor-not-allowed border-slate-800 bg-[#0B0F19]/50 text-slate-600'
                            }`}
                          >
                            F{f.floor}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#A61C3C]/50 bg-[#A61C3C]/10 p-2">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 rounded bg-[#A61C3C]/25 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-200">
                        <ShieldAlert className="h-3 w-3 text-rose-400" />
                        TIER II — DEEP SPIRE (Lonjakan Bahaya)
                      </span>
                      <span className="text-[10px] font-semibold text-rose-300/90">
                        Musuh 1.46× • Wajib Equipment
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {FLOORS.filter((f) => f.floor >= 6).map((f) => {
                        const unlocked = f.floor <= highestFloorCleared + 1;
                        const cleared = f.floor <= highestFloorCleared;
                        const active = f.floor === selectedFloor;
                        return (
                          <button
                            key={f.floor}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => setSelectedFloor(f.floor)}
                            className={`min-h-[40px] rounded border text-xs font-bold transition ${
                              active
                                ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                                : cleared
                                  ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#22C55E] hover:bg-[#22C55E]/20'
                                  : unlocked
                                    ? 'border-[#A61C3C]/70 bg-[#0B0F19] text-rose-100 hover:border-rose-400'
                                    : 'cursor-not-allowed border-slate-800/80 bg-[#0B0F19]/50 text-slate-600'
                            }`}
                          >
                            F{f.floor}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-slate-700/70 bg-[#0B0F19] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-100">
                        Lantai {floorDef.floor}: {floorDef.area}
                      </span>
                      {floorDef.floor >= 6 && (
                        <span className="rounded border border-[#A61C3C]/70 bg-[#A61C3C]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                          TIER II • 1.46×
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        Rek. Lv.{floorDef.recLevel[0]}–{floorDef.recLevel[1]}
                      </span>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        isFirstClear
                          ? 'bg-[#C59B27]/20 text-[#C59B27]'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {isFirstClear ? 'FIRST CLEAR (100%)' : 'RE-RUN (30% G / 0 Gem / 60% EXP)'}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    {floorDef.enemies.map((e) => (
                      <span
                        key={e.name}
                        className={`rounded border px-2 py-0.5 ${
                          e.enemyClass === 'BOSS'
                            ? 'border-[#A61C3C] bg-[#A61C3C]/15 font-semibold text-rose-300'
                            : 'border-slate-700 bg-[#1B2230] text-slate-300'
                        }`}
                      >
                        {e.count}× {e.name}
                      </span>
                    ))}
                  </div>

                  <p className="mt-2 text-xs text-slate-400">{floorDef.specialDesc}</p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5 text-xs">
                    <div className="flex flex-wrap gap-3 text-slate-300">
                      <span className="text-[#C59B27]">+{previewGold} Gold</span>
                      <span className="text-sky-400">+{previewGems} Gem</span>
                      <span className="text-[#22C55E]">+{previewExp} EXP/Hero</span>
                    </div>
                    <button
                      type="button"
                      disabled={!floorUnlocked || partyHeroes.length === 0}
                      onClick={handleStartFloor}
                      className="min-h-[44px] rounded bg-[#A61C3C] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#be2246] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Mulai Ekspedisi (+1 Hari)
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs">
                  <div className="font-bold text-amber-200">
                    38% Combat • 54% Event Random • 8% Anomali Langka
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-300">
                    Berburu Equipment, Gems &amp; EXP di luar Menara (+1 Hari). Permadeath &amp;
                    risiko 30% equipment hancur saat hero gugur tetap berlaku!
                  </p>
                </div>
                {EXPEDITION_ZONES.map((zone) => {
                  const unlocked = highestFloorCleared >= zone.unlockFloor;
                  const dropPct = Math.round(zone.dropChance * 100);
                  const gemPct = Math.round(zone.gemDropChance * 100);
                  const tierBadgeColor =
                    zone.dropTier === 3
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                      : zone.dropTier === 2
                        ? 'border-sky-400/60 bg-sky-500/15 text-sky-300'
                        : 'border-slate-500/60 bg-slate-700/40 text-slate-200';
                  return (
                    <div
                      key={zone.id}
                      className={`rounded-lg border p-3 ${
                        unlocked
                          ? 'border-slate-700/80 bg-[#0B0F19]'
                          : 'border-slate-800/80 bg-[#0B0F19]/50 opacity-65'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-extrabold text-[#C59B27]">
                              {zone.code}
                            </span>
                            <span className="font-bold text-slate-100">{zone.name}</span>
                            <span className="text-[11px] text-slate-400">
                              Rek. Lv.{zone.recLevel[0]}–{zone.recLevel[1]}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">{zone.description}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-bold ${tierBadgeColor}`}
                        >
                          {dropPct}% Drop Tier {zone.dropTier}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                        {zone.enemies.map((e) => (
                          <span
                            key={e.name}
                            className="rounded border border-slate-700 bg-[#1B2230] px-2 py-0.5 text-slate-300"
                          >
                            {e.count}× {e.name}
                          </span>
                        ))}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-xs">
                        <div className="flex flex-wrap gap-3">
                          <span className="text-[#C59B27]">+{zone.goldReward} Gold</span>
                          <span className="text-sky-400">{gemPct}% Gem</span>
                          <span className="text-[#22C55E]">+{zone.expPerHero} EXP/Hero</span>
                        </div>
                        {unlocked ? (
                          <button
                            type="button"
                            disabled={partyHeroes.length === 0}
                            onClick={() => handleStartExpedition(zone.id)}
                            className="min-h-[40px] rounded bg-[#A61C3C] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#be2246] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Berangkat (+1 Hari)
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400">
                            <Lock className="h-3 w-3" />
                            Terkunci (Clear F{zone.unlockFloor})
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                Party {activePartyId} ({partyHeroes.length}/4)
                {partyHeroes.length > 0 && (
                  <span className="ml-2 text-xs font-semibold text-[#C59B27]">
                    • PWR {activePartyPower}
                  </span>
                )}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('roster')}
                className="text-xs font-semibold text-[#C59B27] hover:underline"
              >
                Atur Party &amp; Synthesis →
              </button>
            </div>

            {partyHeroes.length === 0 ? (
              <div className="rounded border border-dashed border-slate-700 bg-[#0B0F19] p-4 text-center text-xs text-slate-400">
                Party {activePartyId} masih kosong. Pilih hero dari Cadangan di menu Roster atau
                ganti ke Party {activePartyId === 1 ? 2 : 1}.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {partyHeroes.map((hero) => (
                  <HeroCard key={hero.id} hero={hero} inParty />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: 4 Lobby Facilities */}
        <section className="space-y-4 lg:col-span-5">
          {/* 1. Summon Altar */}
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#C59B27]">
                <Sparkles className="h-4 w-4" />
                Summon Altar
              </h2>
              <span className="text-xs text-slate-400">
                Slot {activeRoster.length}/20 • Pity {resources.pityCounter}/10
              </span>
            </div>
            <p className="text-xs text-slate-400">
              1★ 70% • 2★ 25% • 3★ 5% (Pity 10x jamin minimal 2★).
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={freeSlots < 1 || resources.gems < 100}
                onClick={() => handleSummon(1)}
                className="min-h-[44px] rounded border border-[#C59B27]/60 bg-[#0B0F19] px-3 py-2 text-xs font-bold text-[#C59B27] hover:bg-[#C59B27]/15 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Summon 1× (100 Gem)
              </button>
              <button
                type="button"
                disabled={freeSlots < 5 || resources.gems < 450}
                onClick={() => handleSummon(5)}
                className="min-h-[44px] rounded bg-[#C59B27] px-3 py-2 text-xs font-bold text-[#0B0F19] hover:bg-[#d8ad31] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Summon 5× (450 Gem)
              </button>
            </div>

            {lastPulled.length > 0 && (
              <div className="mt-3 rounded border border-slate-700/70 bg-[#0B0F19] p-2.5">
                <div className="mb-1.5 text-[11px] font-semibold text-slate-400">
                  Hasil Summon Terakhir:
                </div>
                <div className="space-y-1">
                  {lastPulled.map((h) => (
                    <div key={h.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate" title={h.name}>
                        <span className="font-semibold text-slate-100">{h.name}</span>{' '}
                        <span className="text-slate-400">
                          ({ARCHETYPE_BY_ID[h.archetypeId]?.name ?? h.role})
                        </span>
                      </span>
                      <span className={`shrink-0 font-bold ${rarityColor(h.rarity)}`}>
                        {rarityStars(h.rarity)} [{h.traits.join(', ')}]
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Training Ground */}
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-200">
                <Dumbbell className="h-4 w-4 text-sky-400" />
                Training Ground
              </h2>
              <span className="text-xs text-slate-400">+40% EXP • +1 Hari</span>
            </div>
            {trainableHeroes.length === 0 ? (
              <p className="text-xs text-slate-400">Tidak ada hero yang bisa dilatih saat ini.</p>
            ) : (
              <div className="space-y-2">
                <select
                  value={activeTrainId}
                  onChange={(e) => setTrainHeroId(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-[#0B0F19] px-3 py-2 text-xs text-slate-100"
                >
                  {trainableHeroes.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.role} Lv.{h.level}/{MAX_LEVEL[h.rarity]}) — {50 * h.level} Gold
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedTrainHero || resources.gold < trainCost}
                  onClick={handleTrain}
                  className="min-h-[44px] w-full rounded border border-sky-500/60 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Latih ({trainCost} Gold • +1 Hari)
                </button>
              </div>
            )}
          </div>

          {/* 3. Dorm / Rest Quarters */}
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#22C55E]">
                <BedDouble className="h-4 w-4" />
                Dorm / Rest Quarters
              </h2>
              {dormFreeVoucher && (
                <span className="rounded bg-[#22C55E]/20 px-2 py-0.5 text-[10px] font-bold text-[#22C55E]">
                  FREE VOUCHER
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Pulihkan 100% HP & +20 Morale seluruh roster aktif (+0 Hari).
            </p>
            <button
              type="button"
              disabled={!dormUsable || resources.gold < dormCost}
              onClick={handleDorm}
              className="mt-3 min-h-[44px] w-full rounded bg-[#22C55E] px-3 py-2 text-xs font-bold text-[#0B0F19] hover:bg-[#34d36e] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {dormUsable
                ? dormFreeVoucher
                  ? 'Istirahat Gratis (Gunakan Voucher)'
                  : `Istirahat Semua Hero (${dormCost} Gold)`
                : 'Semua Hero Sudah 100% HP & Morale'}
            </button>
          </div>

          {/* 3.5. Toko Suplai (Potion) */}
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-300">
                <FlaskConical className="h-4 w-4 text-[#22C55E]" />
                Toko Suplai
              </h2>
              <span className="rounded bg-[#0B0F19] px-2 py-0.5 text-xs font-bold text-[#22C55E]">
                Stok: {potions} Potion
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Potion dikonsumsi saat menggunakan perintah Heal (+35% Max HP) di dalam Combat (+0
              Hari).
            </p>
            <button
              type="button"
              disabled={resources.gold < POTION_SHOP_COST}
              onClick={handleBuyPotion}
              className="mt-3 min-h-[44px] w-full rounded border border-[#22C55E]/70 bg-[#22C55E]/15 px-3 py-2 text-xs font-bold text-[#22C55E] transition hover:bg-[#22C55E]/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Beli Potion ({POTION_SHOP_COST} Gold) → +1 Potion
            </button>
          </div>

          {/* 4. Synthesis Chamber shortcut + Save Tools */}
          <div className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-4">
            <button
              type="button"
              onClick={() => onNavigate('roster')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded border border-[#A61C3C]/70 bg-[#A61C3C]/15 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-[#A61C3C]/25"
            >
              <Flame className="h-4 w-4 text-[#A61C3C]" />
              Buka Synthesis Chamber & Roster
            </button>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-700/60 pt-3">
              <button
                type="button"
                onClick={() => setSaveOpen((v) => !v)}
                className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export / Import Save
              </button>
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Run
              </button>
            </div>

            {saveOpen && (
              <div className="mt-3 space-y-2 rounded border border-slate-700 bg-[#0B0F19] p-2.5">
                <textarea
                  rows={3}
                  value={saveText}
                  onChange={(e) => setSaveText(e.target.value)}
                  placeholder="Tempel Base64 save string di sini untuk Import, atau klik Export..."
                  className="w-full rounded border border-slate-700 bg-[#1B2230] p-2 font-mono text-[11px] text-slate-200"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex items-center justify-center gap-1 rounded border border-slate-600 bg-[#1B2230] py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Export
                  </button>
                  <button
                    type="button"
                    onClick={handleImport}
                    className="flex items-center justify-center gap-1 rounded bg-[#C59B27] py-1.5 text-xs font-bold text-[#0B0F19] hover:bg-[#d8ad31]"
                  >
                    <Upload className="h-3.5 w-3.5" /> Import
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfirmModal
        open={resetOpen}
        title="Reset Seluruh Progres?"
        description="Semua hero, resource, dan riwayat Hall of the Fallen akan dihapus dan dimulai ulang dari Hari 1."
        consequences={['Aksi ini tidak dapat dibatalkan kecuali Anda memiliki backup Save String.']}
        confirmLabel="Reset Run"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          resetGame();
          setResetOpen(false);
          setLastPulled([]);
          flash('Game direset ke Hari 1.');
        }}
      />
    </div>
  );
}
