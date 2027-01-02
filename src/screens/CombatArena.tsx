import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Flag,
  HeartPulse,
  Pause,
  Play,
  ScrollText,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CombatLogDrawer, logColorClass } from '../components/CombatLogDrawer';
import { ConfirmModal } from '../components/ConfirmModal';
import { EnemyPortrait } from '../components/EnemyPortrait';
import { moraleZone, rarityColor, rarityStars } from '../components/HeroCard';
import { HeroPortrait } from '../components/HeroPortrait';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { getAwakeningPassive } from '../data/awakenings';
import {
  EQUIPMENT_EFFECT_META,
  EQUIPMENT_TIER_LABEL,
  formatEquipmentStats,
} from '../data/equipment';
import { EXPEDITION_BY_ID } from '../data/expeditions';
import { FLOOR_BY_NUMBER } from '../data/floors';
import { getGuardDefBonusPct } from '../engine/combatEngine';
import { resolveDialogue, type ResolvedDialogue } from '../engine/dialogueEngine';
import { computeRunRank, floorExpPerHero } from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import type { CombatUnitSnapshot, Hero, Role } from '../types';
import { getCombatTickDelayMs } from '../utils/preferences';
import { soundManager } from '../utils/soundManager';

type TargetMode = null | 'FOCUS' | 'POTION';
type UnitFx = 'hit' | 'crit' | 'heal' | 'awakening';

interface FloatingIndicator {
  id: number;
  text: string;
  tone: 'hit' | 'crit' | 'heal' | 'stun' | 'awakening';
}

interface CombatArenaProps {
  onFloor10Victory?: () => void;
}

function roleShort(role: string): string {
  return role[0] ?? '?';
}

function unitFxClass(fx?: UnitFx): string {
  if (fx === 'awakening') return 'animate-awakening-flash';
  if (fx === 'crit') return 'animate-crit-pop';
  if (fx === 'hit') return 'animate-hit-shake';
  if (fx === 'heal') return 'animate-heal-pulse';
  return '';
}

function indicatorToneClass(tone: FloatingIndicator['tone']): string {
  switch (tone) {
    case 'awakening':
      return 'text-amber-200 drop-shadow-[0_1px_8px_rgba(251,191,36,0.95)] text-xs lg:text-sm';
    case 'crit':
      return 'text-amber-300 drop-shadow-[0_1px_4px_rgba(251,191,36,0.85)] text-xs lg:text-sm';
    case 'hit':
      return 'text-rose-400 drop-shadow-[0_1px_3px_rgba(166,28,60,0.85)] text-xs';
    case 'heal':
      return 'text-emerald-400 drop-shadow-[0_1px_3px_rgba(34,197,94,0.8)] text-xs';
    case 'stun':
      return 'text-amber-200 drop-shadow-[0_1px_3px_rgba(197,155,39,0.85)] text-[11px]';
  }
}

function computeActionQueue(units: CombatUnitSnapshot[]): CombatUnitSnapshot[] {
  return units
    .filter((u) => u.alive)
    .map((u) => ({
      unit: u,
      ticks: Math.max(0, (100 - u.gauge) / Math.max(1, u.spd)),
    }))
    .sort((a, b) => {
      if (Math.abs(a.ticks - b.ticks) > 0.001) return a.ticks - b.ticks;
      if (a.unit.spd !== b.unit.spd) return b.unit.spd - a.unit.spd;
      if (a.unit.side !== b.unit.side) return a.unit.side === 'ALLY' ? -1 : 1;
      return a.unit.slotIndex - b.unit.slotIndex;
    })
    .slice(0, 5)
    .map((x) => x.unit);
}

export function CombatArena({ onFloor10Victory }: CombatArenaProps = {}) {
  const combat = useGameStore((s) => s.activeCombatState);
  const dayCount = useGameStore((s) => s.dayCount);
  const activeRoster = useGameStore((s) => s.activeRoster);
  const fallenRosterCount = useGameStore((s) => s.fallenRoster.length);
  const potions = useGameStore((s) => s.potions);
  const settings = useGameStore((s) => s.settings);
  const stepCombatAction = useGameStore((s) => s.stepCombatAction);
  const executeMasterCommand = useGameStore((s) => s.executeMasterCommand);
  const resolveCombat = useGameStore((s) => s.resolveCombat);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const [paused, setPaused] = useState(false);
  const [targetMode, setTargetMode] = useState<TargetMode>(null);
  const [retreatOpen, setRetreatOpen] = useState(false);
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [fxMap, setFxMap] = useState<Record<string, UnitFx>>({});
  const [indicators, setIndicators] = useState<Record<string, FloatingIndicator[]>>({});
  const [dialogue, setDialogue] = useState<ResolvedDialogue | null>(null);

  const prevUnitsRef = useRef<
    Record<string, { hp: number; alive: boolean; stun: number; awakened: boolean }>
  >({});
  const lastLogIdRef = useRef<string | null>(null);
  const indicatorSeqRef = useRef(0);
  const indicatorTimersRef = useRef<number[]>([]);
  const prevStatusRef = useRef<string | undefined>(undefined);
  const logEndRef = useRef<HTMLDivElement>(null);

  const heroById = useMemo(
    () => Object.fromEntries(activeRoster.map((h) => [h.id, h])) as Record<string, Hero>,
    [activeRoster],
  );

  const isOngoing = combat ? (combat.status ?? 'ONGOING') === 'ONGOING' : false;
  const allies = useMemo(
    () => (combat ? combat.units.filter((u) => u.side === 'ALLY') : []),
    [combat],
  );
  const enemies = useMemo(
    () => (combat ? combat.units.filter((u) => u.side === 'ENEMY') : []),
    [combat],
  );
  const actionQueue = useMemo(() => (combat ? computeActionQueue(combat.units) : []), [combat]);

  // Initial floor-entry dialogue
  useEffect(() => {
    if (!combat) return;
    const firstAlly = combat.units.find((u) => u.side === 'ALLY' && u.alive);
    const firstEnemy = combat.units.find((u) => u.side === 'ENEMY');
    if (firstAlly) {
      setDialogue(
        resolveDialogue('ON_ENTER_FLOOR', firstAlly.name, firstAlly.traits, {
          hero: firstAlly.name,
          enemy: firstEnemy?.name ?? 'Musuh',
          floor: combat.floor,
        }),
      );
    }
    prevUnitsRef.current = Object.fromEntries(
      combat.units.map((u) => [
        u.id,
        {
          hp: u.currentHp,
          alive: u.alive,
          stun: u.stunActionsLeft,
          awakened: Boolean(u.isAwakened),
        },
      ]),
    );
    lastLogIdRef.current = combat.logs[combat.logs.length - 1]?.id ?? null;
    prevStatusRef.current = combat.status ?? 'ONGOING';
    setIndicators({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat?.floor]);

  // Cleanup indicator timeouts on unmount
  useEffect(() => {
    return () => {
      for (const timerId of indicatorTimersRef.current) {
        window.clearTimeout(timerId);
      }
      indicatorTimersRef.current = [];
    };
  }, []);

  // Detect HP drops/heals/crits/stuns/deaths for CSS juice, floating indicators, SFX, and reactive dialogue
  useEffect(() => {
    if (!combat) return;
    const prev = prevUnitsRef.current;

    // Slice newly added logs since previous snapshot
    let newLogs = combat.logs;
    if (lastLogIdRef.current) {
      const idx = combat.logs.findIndex((l) => l.id === lastLogIdRef.current);
      newLogs = idx >= 0 ? combat.logs.slice(idx + 1) : combat.logs.slice(-4);
    } else {
      newLogs = [];
    }
    lastLogIdRef.current = combat.logs[combat.logs.length - 1]?.id ?? null;

    const critTargetNames = new Set<string>();
    const critAttackerNames = new Set<string>();
    const stunUnitNames = new Set<string>();

    for (const log of newLogs) {
      const critMatch = log.text.match(/^(.+?) menyerang (.+?) sebesar \d+ DMG \(CRIT!\)\.$/);
      if (critMatch) {
        critAttackerNames.add(critMatch[1]);
        critTargetNames.add(critMatch[2]);
      }
      const stunMatch = log.text.match(/^(.+?) terkena Stun/);
      if (stunMatch) {
        stunUnitNames.add(stunMatch[1]);
      }
    }

    const nextFx: Record<string, UnitFx> = {};
    const addedIndicators: Record<string, FloatingIndicator[]> = {};
    const pushIndicator = (unitId: string, text: string, tone: FloatingIndicator['tone']) => {
      indicatorSeqRef.current += 1;
      const item: FloatingIndicator = { id: indicatorSeqRef.current, text, tone };
      addedIndicators[unitId] = [...(addedIndicators[unitId] ?? []), item];
    };

    let hadHit = false;
    let hadCrit = false;
    let hadHeal = false;
    let hadAwakening = false;
    let deadAllyName: string | null = null;
    let lowHpAlly: CombatUnitSnapshot | null = null;

    for (const u of combat.units) {
      const old = prev[u.id];
      if (old) {
        if (!old.awakened && u.isAwakened) {
          nextFx[u.id] = 'awakening';
          pushIndicator(u.id, '⚡ AWAKENED!', 'awakening');
          hadAwakening = true;
        } else if (u.currentHp < old.hp) {
          const dmg = old.hp - u.currentHp;
          const isCrit = critTargetNames.has(u.name);
          nextFx[u.id] = isCrit ? 'crit' : 'hit';
          pushIndicator(u.id, isCrit ? `CRIT -${dmg}` : `-${dmg}`, isCrit ? 'crit' : 'hit');
          if (isCrit) hadCrit = true;
          else hadHit = true;

          if (u.side === 'ALLY' && old.alive && !u.alive) {
            deadAllyName = u.name;
          } else if (u.side === 'ALLY' && u.alive && u.currentHp / u.maxHp < 0.3) {
            lowHpAlly = u;
          }
        } else if (u.currentHp > old.hp) {
          const healAmt = u.currentHp - old.hp;
          nextFx[u.id] = 'heal';
          pushIndicator(u.id, `+${healAmt}`, 'heal');
          hadHeal = true;
        }

        if ((u.stunActionsLeft > 0 && old.stun === 0) || stunUnitNames.has(u.name)) {
          pushIndicator(u.id, 'STUN', 'stun');
        }
      }
      if (critAttackerNames.has(u.name) && !nextFx[u.id]) {
        nextFx[u.id] = 'crit';
      }
      prev[u.id] = {
        hp: u.currentHp,
        alive: u.alive,
        stun: u.stunActionsLeft,
        awakened: Boolean(u.isAwakened),
      };
    }

    if (hadAwakening) {
      soundManager.play('gachaEpic');
    } else if (deadAllyName) {
      soundManager.play('death');
      const survivor = combat.units.find((u) => u.side === 'ALLY' && u.alive);
      const killer = combat.units.find((u) => u.side === 'ENEMY' && u.alive);
      if (survivor) {
        setDialogue(
          resolveDialogue('ON_ALLY_DIED', survivor.name, survivor.traits, {
            hero: survivor.name,
            ally: deadAllyName,
            enemy: killer?.name ?? 'Musuh',
            floor: combat.floor,
          }),
        );
      }
    } else if (lowHpAlly) {
      const enemy = combat.units.find((u) => u.side === 'ENEMY' && u.alive);
      setDialogue(
        resolveDialogue('ON_LOW_HP', lowHpAlly.name, lowHpAlly.traits, {
          hero: lowHpAlly.name,
          enemy: enemy?.name ?? 'Musuh',
          floor: combat.floor,
        }),
      );
    }

    if (!deadAllyName) {
      if (hadCrit) soundManager.play('crit');
      else if (hadHit) soundManager.play('hit');
      else if (hadHeal) soundManager.play('heal');
    }

    const addedEntries = Object.entries(addedIndicators);
    if (addedEntries.length > 0) {
      const createdIds = new Set(addedEntries.flatMap(([, list]) => list.map((i) => i.id)));
      setIndicators((curr) => {
        const next = { ...curr };
        for (const [unitId, list] of addedEntries) {
          next[unitId] = [...(next[unitId] ?? []), ...list].slice(-2);
        }
        return next;
      });
      const removeTimer = window.setTimeout(() => {
        setIndicators((curr) => {
          const next: Record<string, FloatingIndicator[]> = {};
          for (const [unitId, list] of Object.entries(curr)) {
            const filtered = list.filter((item) => !createdIds.has(item.id));
            if (filtered.length > 0) next[unitId] = filtered;
          }
          return next;
        });
        indicatorTimersRef.current = indicatorTimersRef.current.filter((id) => id !== removeTimer);
      }, 740);
      indicatorTimersRef.current.push(removeTimer);
    }

    if (Object.keys(nextFx).length > 0) {
      setFxMap(nextFx);
      const timer = window.setTimeout(() => setFxMap({}), 360);
      return () => window.clearTimeout(timer);
    }
  }, [combat]);

  // Victory / Defeat sound & dialogue
  useEffect(() => {
    if (!combat) return;
    const status = combat.status ?? 'ONGOING';
    if (prevStatusRef.current !== status) {
      prevStatusRef.current = status;
      if (status === 'VICTORY') {
        soundManager.play('victory');
        const survivor = combat.units.find((u) => u.side === 'ALLY' && u.alive);
        if (survivor) {
          setDialogue(
            resolveDialogue('ON_VICTORY', survivor.name, survivor.traits, {
              hero: survivor.name,
              floor: combat.floor,
            }),
          );
        }
      } else if (status === 'DEFEAT') {
        soundManager.play('defeat');
      }
    }
  }, [combat]);

  // Auto-scroll desktop combat log
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [combat?.logs.length]);

  // Semi-auto combat loop
  useEffect(() => {
    if (!combat || !isOngoing || paused || targetMode !== null || retreatOpen) return;
    const delayMs = getCombatTickDelayMs(settings.combatSpeed);
    const id = window.setInterval(() => {
      stepCombatAction();
    }, delayMs);
    return () => window.clearInterval(id);
  }, [combat, isOngoing, paused, targetMode, retreatOpen, settings.combatSpeed, stepCombatAction]);

  if (!combat) return null;

  const floorDef = FLOOR_BY_NUMBER[combat.floor];
  const expeditionZone = combat.expeditionZoneId
    ? EXPEDITION_BY_ID[combat.expeditionZoneId]
    : undefined;
  const aliveAllies = allies.filter((u) => u.alive);
  const aliveEnemies = enemies.filter((u) => u.alive);
  const cdLeft = combat.commandCooldownActionsLeft;
  const regenProgress = combat.allyActionCount % 8;

  const runCommand = (
    cmd:
      | { type: 'FOCUS'; targetId: string }
      | { type: 'DEFEND' }
      | { type: 'POTION'; targetId: string }
      | { type: 'RETREAT' },
  ) => {
    const res = executeMasterCommand(cmd);
    if (!res.ok) {
      setCmdError(res.reason);
      return;
    }
    setCmdError(null);
    setTargetMode(null);
    soundManager.play(cmd.type === 'POTION' ? 'heal' : 'command');
  };

  const handleFocusClick = () => {
    if (targetMode === 'FOCUS') {
      setTargetMode(null);
      return;
    }
    if (aliveEnemies.length === 1) {
      runCommand({ type: 'FOCUS', targetId: aliveEnemies[0].id });
      return;
    }
    setTargetMode('FOCUS');
  };

  const handlePotionClick = () => {
    if (targetMode === 'POTION') {
      setTargetMode(null);
      return;
    }
    if (aliveAllies.length === 1) {
      runCommand({ type: 'POTION', targetId: aliveAllies[0].id });
      return;
    }
    setTargetMode('POTION');
  };

  const toggleSpeed = () => {
    soundManager.play('click');
    updateSettings({ combatSpeed: settings.combatSpeed === 1 ? 2 : 1 });
  };

  const toggleMute = () => {
    updateSettings({ soundEnabled: !settings.soundEnabled });
  };

  // End-of-combat reward preview
  const isVictory = combat.status === 'VICTORY';
  const isEscaped = combat.status === 'ESCAPED';
  const rewardGold =
    combat.outcome?.goldGained ??
    (isVictory
      ? expeditionZone
        ? expeditionZone.goldReward
        : combat.isFirstClear
          ? floorDef.firstClearGold
          : Math.floor(floorDef.firstClearGold * 0.3)
      : 0);
  const rewardGems =
    combat.outcome?.gemsGained ??
    (!expeditionZone && isVictory && combat.isFirstClear ? floorDef.firstClearGems : 0);
  const rewardExp =
    combat.outcome?.expPerHero ??
    (isVictory
      ? expeditionZone
        ? expeditionZone.expPerHero
        : floorExpPerHero(combat.floor, combat.isFirstClear)
      : 0);
  const rewardPotions = combat.outcome?.potionsGained ?? 0;
  const fallenAllies = allies.filter((u) => !u.alive);
  const droppedEquipment = combat.outcome?.droppedEquipment ?? null;
  const equipmentFates = combat.outcome?.equipmentFates ?? [];
  const savedEquipmentFates = equipmentFates.filter((f) => f.status === 'SAVED');
  const lostEquipmentFates = equipmentFates.filter((f) => f.status === 'LOST');

  const canFocus = isOngoing && combat.cp >= 1 && cdLeft === 0 && aliveEnemies.length > 0;
  const canDefend = isOngoing && combat.cp >= 1 && cdLeft === 0;
  const canPotion =
    isOngoing && combat.cp >= 2 && cdLeft === 0 && aliveAllies.length > 0 && potions > 0;
  const chargingBoss = aliveEnemies.find((e) => e.isCharging);
  const highlightDefend = Boolean(isOngoing && chargingBoss && combat.defendActionsLeft === 0);
  const guardStacks = combat.guardFatigueStacks ?? 0;
  const nextGuardBonusPct = getGuardDefBonusPct(guardStacks);
  const guardButtonLabel =
    guardStacks === 0
      ? `Bertahan (+${nextGuardBonusPct}%)`
      : guardStacks === 1
        ? `Bertahan (+${nextGuardBonusPct}% • Lelah I)`
        : guardStacks === 2
          ? `Bertahan (+${nextGuardBonusPct}% • Lelah II)`
          : `Bertahan (+${nextGuardBonusPct}% • Kelelahan)`;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0B0F19] text-slate-100">
      {/* TOP BAR */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#1B2230] px-3 py-2 lg:px-5">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold tracking-wide text-slate-100 lg:text-sm">
            {expeditionZone ? (
              <>
                <span className="text-amber-400">{expeditionZone.code}</span>{' '}
                {expeditionZone.name}
              </>
            ) : (
              <>
                <span className="text-[#C59B27]">
                  F{String(combat.floor).padStart(2, '0')}
                </span>{' '}
                {floorDef?.area ?? `Lantai ${combat.floor}`}
              </>
            )}{' '}
            <span className="text-slate-400">• D{dayCount}</span>
          </div>
          <div className="hidden text-[11px] text-slate-400 lg:block">
            ALLY ACTIONS: {combat.allyActionCount} •{' '}
            {expeditionZone
              ? 'RERUNTUHAN LUAR'
              : combat.isFirstClear
                ? 'FIRST CLEAR'
                : 'RE-RUN'}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSpeed}
            aria-label={`Kecepatan Combat ${settings.combatSpeed}×`}
            title={
              settings.combatSpeed === 2
                ? 'Speed 2× Aktif (Klik untuk 1×)'
                : 'Speed 1× Normal (Klik untuk 2×)'
            }
            className={`min-h-[34px] min-w-[38px] rounded border px-2.5 text-xs font-extrabold transition ${
              settings.combatSpeed === 2
                ? 'border-[#C59B27] bg-[#C59B27]/20 text-[#C59B27] shadow-[0_0_10px_rgba(197,155,39,0.25)]'
                : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-[#C59B27] hover:text-[#C59B27]'
            }`}
          >
            {settings.combatSpeed}×
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              setPaused((p) => !p);
            }}
            className={`flex min-h-[34px] items-center gap-1 rounded border px-2.5 text-xs font-bold ${
              paused
                ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-slate-400'
            }`}
            aria-label={paused ? 'Lanjutkan' : 'Pause'}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{paused ? 'RESUME' : 'PAUSE'}</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-slate-400"
            aria-label={settings.soundEnabled ? 'Mute audio' : 'Unmute audio'}
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-4 w-4 text-[#22C55E]" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setLogDrawerOpen(true)}
            className="flex min-h-[34px] items-center gap-1 rounded border border-[#C59B27]/60 bg-[#0B0F19] px-2 text-xs font-bold text-[#C59B27] lg:hidden"
          >
            <ScrollText className="h-3.5 w-3.5" />
            LOG
          </button>
        </div>
      </header>

      {/* ACTION QUEUE */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#0B0F19] px-3 py-1.5 lg:px-5">
        <span className="hidden shrink-0 text-[11px] font-bold uppercase text-slate-400 lg:inline">
          Action Queue:
        </span>
        {actionQueue.map((u, i) => (
          <span
            key={u.id}
            title={u.name}
            className={`max-w-[140px] shrink-0 truncate rounded px-2 py-0.5 text-[11px] font-semibold sm:max-w-[190px] ${
              u.side === 'ALLY'
                ? 'border border-sky-500/40 bg-sky-500/15 text-sky-200'
                : u.role === 'BOSS'
                  ? 'border border-[#A61C3C] bg-[#A61C3C]/30 text-rose-200'
                  : 'border border-rose-500/40 bg-rose-500/15 text-rose-200'
            }`}
          >
            {i + 1}. {u.name}
          </span>
        ))}
      </div>

      {/* BOSS TELEGRAPH WARNING BANNER */}
      {isOngoing && chargingBoss && (
        <div className="flex shrink-0 animate-pulse items-center justify-center gap-2 border-y border-rose-500/80 bg-[#A61C3C]/35 px-3 py-1.5 text-center text-xs font-extrabold tracking-wide text-rose-100 shadow-[0_0_16px_rgba(166,28,60,0.45)] lg:px-5">
          <span>
            ⚠️ {chargingBoss.name} sedang mengumpulkan serangan mematikan! Aktifkan Formasi Bertahan!
          </span>
        </div>
      )}

      {/* TARGETING MODE BANNER */}
      {(targetMode || cmdError) && (
        <div
          className={`flex shrink-0 items-center justify-between px-3 py-1.5 text-xs font-semibold lg:px-5 ${
            cmdError
              ? 'bg-[#A61C3C]/25 text-rose-200'
              : 'bg-[#C59B27]/20 text-[#C59B27]'
          }`}
        >
          <span>
            {cmdError ??
              (targetMode === 'FOCUS'
                ? 'Pilih 1 MUSUH hidup untuk Fokus Serang (1 CP)...'
                : 'Pilih 1 HERO hidup untuk Lempar Potion (+35% Max HP, 2 CP)...')}
          </span>
          <button
            type="button"
            onClick={() => {
              setTargetMode(null);
              setCmdError(null);
            }}
            className="ml-2 underline"
          >
            Batal
          </button>
        </div>
      )}

      {/* MAIN ARENA: Desktop 3 Columns | Mobile Zero-Scroll Stacked */}
      <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2.5 lg:grid lg:grid-cols-12 lg:gap-4 lg:p-4">
        {/* ENEMY WAVE (Top on Mobile, Right Col on Desktop) */}
        <section className="order-1 flex shrink-0 flex-col rounded-lg border border-slate-800 bg-[#1B2230]/70 p-2 lg:order-3 lg:col-span-4 lg:min-h-0 lg:overflow-y-auto lg:p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase text-rose-300">
            <span>
              Enemy Wave ({expeditionZone ? expeditionZone.code : `F${combat.floor}`})
            </span>
            {combat.focusActionsLeft > 0 && (
              <span className="text-[#C59B27]">FOKUS: {combat.focusActionsLeft} Aksi</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1 lg:gap-2">
            {enemies.map((enemy) => {
              const pct = Math.max(0, Math.round((enemy.currentHp / enemy.maxHp) * 100));
              const isFocused =
                combat.focusActionsLeft > 0 && combat.focusTargetEnemyId === enemy.id;
              const isBoss = enemy.role === 'BOSS';
              const isCharging = enemy.alive && Boolean(enemy.isCharging);
              const exposedLeft = enemy.alive ? (enemy.exposedActionsLeft ?? 0) : 0;
              const fleeLimit = enemy.alive ? enemy.fleeAfterAllyActions : undefined;
              const fleeActionsLeft =
                typeof fleeLimit === 'number'
                  ? Math.max(0, fleeLimit - combat.allyActionCount)
                  : null;
              const selectable = targetMode === 'FOCUS' && enemy.alive;
              const fx = fxMap[enemy.id];
              const unitIndicators = indicators[enemy.id];

              return (
                <button
                  key={enemy.id}
                  type="button"
                  disabled={!selectable}
                  onClick={() => selectable && runCommand({ type: 'FOCUS', targetId: enemy.id })}
                  className={`relative min-w-0 rounded border p-1.5 text-left transition lg:p-2 ${
                    isBoss || fleeActionsLeft !== null ? 'col-span-2 lg:col-span-1' : ''
                  } ${
                    !enemy.alive
                      ? 'border-slate-800 bg-[#0B0F19]/60 opacity-45'
                      : selectable
                        ? 'cursor-pointer border-[#C59B27] bg-[#C59B27]/15 ring-1 ring-[#C59B27]'
                        : isCharging
                          ? 'border-rose-500 bg-[#A61C3C]/20 ring-1 ring-rose-500/80'
                          : isFocused
                            ? 'border-[#C59B27] bg-[#C59B27]/10 ring-1 ring-[#C59B27]/80'
                            : isBoss
                              ? 'border-[#A61C3C]/70 bg-[#0B0F19]'
                              : 'border-slate-700/80 bg-[#0B0F19]'
                  } ${unitFxClass(fx)}`}
                >
                  {unitIndicators && unitIndicators.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 top-1 z-20">
                      {unitIndicators.map((ind, idx) => (
                        <span
                          key={ind.id}
                          style={{ top: `${idx * -14}px` }}
                          className={`animate-float-indicator absolute left-1/2 whitespace-nowrap font-extrabold tracking-tight ${indicatorToneClass(ind.tone)}`}
                        >
                          {ind.text}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 lg:gap-2.5">
                    <EnemyPortrait
                      name={enemy.name}
                      isBoss={isBoss}
                      isDead={!enemy.alive}
                      size={isBoss ? 'sm' : 'xs'}
                      className={isBoss ? 'lg:h-16 lg:w-16' : 'lg:h-12 lg:w-12'}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span
                          className="truncate font-bold text-slate-100"
                          title={isBoss ? `${enemy.name} [BOSS]` : enemy.name}
                        >
                          {enemy.name} {isBoss ? '[BOSS]' : ''}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-slate-300 lg:text-[11px]">
                          {enemy.alive ? `${enemy.currentHp}/${enemy.maxHp}` : 'DEAD'}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-[#A61C3C] transition-all"
                          style={{ width: `${enemy.alive ? pct : 0}%` }}
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400">
                        <span
                          className={`truncate ${isFocused ? 'font-bold text-[#C59B27]' : ''}`}
                        >
                          {isFocused
                            ? '🎯 TARGET FOKUS'
                            : enemy.enemyMechanic
                              ? enemy.enemyMechanic.replaceAll('_', ' ')
                              : enemy.role}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {fleeActionsLeft !== null && (
                            <span className="animate-pulse rounded border border-amber-300 bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-amber-200">
                              ⏳ Kabur dalam {fleeActionsLeft} aksi!
                            </span>
                          )}
                          {isCharging && (
                            <span className="animate-pulse rounded bg-[#A61C3C] px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-white">
                              CHARGING
                            </span>
                          )}
                          {exposedLeft > 0 && (
                            <span className="rounded border border-[#C59B27] bg-[#C59B27]/25 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-[#C59B27]">
                              EXPOSED +15% ({exposedLeft})
                            </span>
                          )}
                          {enemy.slowActionsLeft > 0 && (
                            <span className="text-sky-400">
                              SLOW ({enemy.slowActionsLeft})
                            </span>
                          )}
                          {(enemy.defBreakActionsLeft ?? 0) > 0 && (
                            <span className="rounded border border-fuchsia-400/70 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-fuchsia-200">
                              DEF -20% ({enemy.defBreakActionsLeft})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ACTIVE PARTY (Middle 2x2 Grid on Mobile, Left Col on Desktop) */}
        <section className="order-2 flex min-h-0 flex-1 flex-col rounded-lg border border-slate-800 bg-[#1B2230]/70 p-2 lg:order-1 lg:col-span-4 lg:overflow-y-auto lg:p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase text-slate-200">
            <span>
              Active Party ({aliveAllies.length}/{allies.length})
            </span>
            {combat.defendActionsLeft > 0 && (
              <span className="text-[#22C55E]">
                DEF +{combat.activeDefendBonusPct ?? 40}%: {combat.defendActionsLeft} Aksi
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1 lg:gap-2">
            {allies.map((ally) => {
              const pct = Math.max(0, Math.round((ally.currentHp / ally.maxHp) * 100));
              const zone = moraleZone(ally.morale);
              const heroMeta = heroById[ally.id];
              const portraitHero = heroMeta ?? {
                archetypeId: ally.archetypeId,
                role: ally.role as Role,
                rarity: ARCHETYPE_BY_ID[ally.archetypeId]?.baseRarity ?? 1,
                name: ally.name,
              };
              const selectable = targetMode === 'POTION' && ally.alive;
              const fx = fxMap[ally.id];
              const unitIndicators = indicators[ally.id];
              const awakeningPassive = ally.isAwakened
                ? getAwakeningPassive(ally.awakeningPassiveId)
                : null;

              return (
                <button
                  key={ally.id}
                  type="button"
                  disabled={!selectable}
                  onClick={() => selectable && runCommand({ type: 'POTION', targetId: ally.id })}
                  className={`relative rounded border p-2 text-left transition ${
                    !ally.alive
                      ? 'border-[#A61C3C]/50 bg-[#0B0F19]/60 opacity-50'
                      : selectable
                        ? 'cursor-pointer border-[#22C55E] bg-[#22C55E]/15 ring-1 ring-[#22C55E]'
                        : ally.isAwakened
                          ? 'border-amber-400/80 bg-[#0B0F19] ring-1 ring-fuchsia-500/50 shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                          : 'border-slate-700/80 bg-[#0B0F19]'
                  } ${unitFxClass(fx)}`}
                >
                  {unitIndicators && unitIndicators.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 top-1 z-20">
                      {unitIndicators.map((ind, idx) => (
                        <span
                          key={ind.id}
                          style={{ top: `${idx * -14}px` }}
                          className={`animate-float-indicator absolute left-1/2 whitespace-nowrap font-extrabold tracking-tight ${indicatorToneClass(ind.tone)}`}
                        >
                          {ind.text}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 lg:gap-2">
                    <HeroPortrait
                      hero={portraitHero}
                      size="xs"
                      isDead={!ally.alive}
                      morale={ally.morale}
                      className="lg:h-9 lg:w-9"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <span className="truncate font-bold text-slate-100" title={ally.name}>
                            {ally.name}
                          </span>
                          {heroMeta && (
                            <span className={`shrink-0 text-[10px] ${rarityColor(heroMeta.rarity)}`}>
                              {rarityStars(heroMeta.rarity)}
                            </span>
                          )}
                          {ally.isAwakened && (
                            <span
                              className="shrink-0 rounded border border-amber-300/80 bg-gradient-to-r from-amber-500/25 via-fuchsia-500/25 to-amber-500/25 px-1 py-0.5 text-[9px] font-extrabold text-amber-200"
                              title={
                                awakeningPassive
                                  ? `AWAKENED — ${awakeningPassive.name}: ${awakeningPassive.description}`
                                  : 'AWAKENED'
                              }
                            >
                              ✦ AWAKENED
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                          <span className="lg:hidden">[{roleShort(ally.role)}]</span>
                          <span className="hidden lg:inline">[{ally.role}]</span>
                        </span>
                      </div>
                      <div className="truncate text-[10px] text-slate-400">
                        {ARCHETYPE_BY_ID[ally.archetypeId]?.name ?? ally.archetypeId}
                      </div>
                    </div>
                  </div>

                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all ${
                        !ally.alive
                          ? 'bg-slate-600'
                          : pct <= 30
                            ? 'bg-[#A61C3C]'
                            : pct <= 60
                              ? 'bg-[#C59B27]'
                              : 'bg-[#22C55E]'
                      }`}
                      style={{ width: `${ally.alive ? pct : 0}%` }}
                    />
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[10px]">
                    <span className="font-mono text-slate-300">
                      {ally.alive ? `${ally.currentHp}/${ally.maxHp}` : 'DEAD'}
                    </span>
                    <span className={zone.color}>
                      M{ally.morale}
                      <span className="hidden lg:inline"> ({zone.label})</span>
                    </span>
                  </div>

                  <div className="mt-1 hidden flex-wrap gap-1 lg:flex">
                    {ally.traits.map((t) => (
                      <span
                        key={t}
                        className="rounded bg-[#1B2230] px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {t}
                      </span>
                    ))}
                    {ally.stunActionsLeft > 0 && (
                      <span className="rounded bg-[#C59B27]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#C59B27]">
                        STUN
                      </span>
                    )}
                    {ally.poisonActionsLeft > 0 && (
                      <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                        POISON ({ally.poisonActionsLeft})
                      </span>
                    )}
                    {(ally.bloodlustStacks ?? 0) > 0 && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                        🩸 +{(ally.bloodlustStacks ?? 0) * 15}% ATK
                      </span>
                    )}
                    {(ally.ironRetributionStacks ?? 0) > 0 && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                        🛡️ +{(ally.ironRetributionStacks ?? 0) * 5}% DEF
                      </span>
                    )}
                    {(ally.chronoBuffActionsLeft ?? 0) > 0 && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        ⏱️ CHRONO ({ally.chronoBuffActionsLeft})
                      </span>
                    )}
                    {awakeningPassive && (
                      <span
                        className="rounded border border-fuchsia-400/50 bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                        title={awakeningPassive.description}
                      >
                        ✦ {awakeningPassive.name}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* DESKTOP CENTER: LIVE COMBAT LOG + REACTIVE DIALOGUE */}
        <section className="hidden lg:order-2 lg:col-span-4 lg:flex lg:min-h-0 lg:flex-col lg:gap-2">
          <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-800 bg-[#1B2230]/70 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase text-[#C59B27]">
              <span>Live Combat Log (Auto-Saved)</span>
              <span className="text-slate-400">{combat.logs.length} entri</span>
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto rounded border border-slate-800 bg-[#0B0F19] p-2.5 font-mono text-xs">
              {combat.logs.map((entry) => (
                <div key={entry.id} className={logColorClass(entry.type)}>
                  <span className="mr-1.5 text-slate-500">[A{entry.turn}]</span>
                  <span>{entry.text}</span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>

          <div className="shrink-0 rounded-lg border border-[#C59B27]/50 bg-[#1B2230] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[#C59B27]">
              {dialogue
                ? `${dialogue.speaker} [${dialogue.trait}] • ${dialogue.trigger}`
                : 'Dialog Reaktif'}
            </div>
            <p className="mt-1 text-xs italic text-amber-100">
              {dialogue?.text ?? '"Tetap fokus pada perintah Master..."'}
            </p>
          </div>
        </section>

        {/* MOBILE 1-LINE REACTIVE DIALOGUE BANNER (Tap to open Log Drawer) */}
        <button
          type="button"
          onClick={() => setLogDrawerOpen(true)}
          className="order-3 shrink-0 rounded-lg border border-[#C59B27]/50 bg-[#1B2230] px-3 py-1.5 text-left lg:hidden"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[#C59B27]">
            <span className="min-w-0 truncate">
              {dialogue ? `${dialogue.speaker} [${dialogue.trait}]` : 'Dialog Reaktif'}
            </span>
            <span className="shrink-0 text-slate-400">Tap untuk [LOG] ↑</span>
          </div>
          <div className="truncate text-[11px] italic text-amber-100">
            {dialogue?.text ?? 'Ketuk untuk membuka riwayat Combat Log...'}
          </div>
        </button>
      </main>

      {/* MASTER INTERVENTION PANEL (Bottom Dock) */}
      <footer className="shrink-0 border-t border-slate-800 bg-[#1B2230] px-2.5 py-2 lg:px-5 lg:py-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#C59B27]">
              CP:{' '}
              {Array.from({ length: 3 }, (_, idx) => (
                <span
                  key={idx}
                  className={idx < combat.cp ? 'text-[#C59B27]' : 'text-slate-600'}
                >
                  ●
                </span>
              ))}{' '}
              ({combat.cp}/3)
            </span>
            <span className="text-slate-400">
              CD: {cdLeft === 0 ? 'Ready' : `${cdLeft} Aksi`}
            </span>
          </div>
          <span className="text-slate-400">Regen: {regenProgress}/8 Aksi</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4 lg:gap-2.5">
          <button
            type="button"
            disabled={!canFocus}
            onClick={handleFocusClick}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded border px-2 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
              targetMode === 'FOCUS'
                ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                : 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
            }`}
          >
            <span className="flex items-center gap-1">
              <Crosshair className="h-3.5 w-3.5" /> FOKUS SERANG (1 CP)
            </span>
            <span className="text-[10px] font-normal opacity-80">1 Target • 8 Aksi</span>
          </button>

          <button
            type="button"
            disabled={!canDefend}
            onClick={() => runCommand({ type: 'DEFEND' })}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded border px-2 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
              highlightDefend
                ? 'animate-pulse border-amber-400 bg-amber-500/25 text-amber-200 ring-2 ring-amber-400/80 shadow-[0_0_14px_rgba(251,191,36,0.45)] hover:bg-amber-500/35'
                : 'border-indigo-400/60 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
            }`}
          >
            <span className="flex items-center gap-1">
              <Shield className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{guardButtonLabel}</span>
            </span>
            <span className="text-[10px] font-normal opacity-80">
              {highlightDefend ? '1 CP • COUNTER BOSS (Tanpa Lelah)!' : '1 CP • 8 Aksi'}
            </span>
          </button>

          <button
            type="button"
            disabled={!canPotion}
            onClick={handlePotionClick}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded border px-2 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
              targetMode === 'POTION'
                ? 'border-[#22C55E] bg-[#22C55E] text-[#0B0F19]'
                : 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E] hover:bg-[#22C55E]/25'
            }`}
          >
            <span className="flex items-center gap-1">
              <HeartPulse className="h-3.5 w-3.5" /> Potion ({potions})
            </span>
            <span className="text-[10px] font-normal opacity-80">
              {potions <= 0 ? 'Stok Habis' : '2 CP • Heal +35% Max HP'}
            </span>
          </button>

          <button
            type="button"
            disabled={!isOngoing}
            onClick={() => setRetreatOpen(true)}
            className="flex min-h-[44px] flex-col items-center justify-center rounded border border-[#A61C3C] bg-[#A61C3C]/25 px-2 py-1 text-xs font-bold text-rose-200 transition hover:bg-[#A61C3C]/40 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <span className="flex items-center gap-1">
              <Flag className="h-3.5 w-3.5" /> MUNDUR (0 CP)
            </span>
            <span className="text-[10px] font-normal opacity-80">Kebal CD • 25% Ambush</span>
          </button>
        </div>
      </footer>

      {/* MOBILE BOTTOM SHEET LOG DRAWER */}
      <CombatLogDrawer
        open={logDrawerOpen}
        logs={combat.logs}
        onClose={() => setLogDrawerOpen(false)}
      />

      {/* MANDATORY 2-TAP CONFIRM MODAL FOR RETREAT */}
      <ConfirmModal
        open={retreatOpen}
        title="Konfirmasi Perintah Mundur"
        description="Akhiri ekspedisi Lantai ini lebih awal untuk menyelamatkan sisa party?"
        consequences={[
          '0 Reward (tidak mendapat Gold, Gem, maupun EXP).',
          'Risiko 25% Ambush: 1 hero hidup acak terkena -45% Max HP (jika HP <= 0 → PERMADEATH).',
          'Seluruh penyintas terkena penalti -15 Morale.',
        ]}
        confirmLabel="Perintahkan Mundur"
        onCancel={() => setRetreatOpen(false)}
        onConfirm={() => {
          setRetreatOpen(false);
          runCommand({ type: 'RETREAT' });
        }}
      />

      {/* COMBAT RESULT OVERLAY */}
      {!isOngoing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div
            className={`max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg border bg-[#1B2230] p-5 shadow-2xl ${
              isVictory
                ? combat.isHiddenBoss || combat.isGildedMimic
                  ? 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.3)]'
                  : 'border-[#22C55E]'
                : isEscaped
                  ? 'border-amber-500/80'
                  : 'border-[#A61C3C]'
            }`}
          >
            <h2
              className={`text-lg font-extrabold ${
                isVictory
                  ? combat.isHiddenBoss || combat.isGildedMimic
                    ? 'text-amber-300'
                    : 'text-[#22C55E]'
                  : isEscaped
                    ? 'text-amber-300'
                    : 'text-[#A61C3C]'
              }`}
            >
              {combat.status === 'VICTORY'
                ? combat.isHiddenBoss
                  ? '👑 RIFT SOVEREIGN TAKLUK!'
                  : combat.isGildedMimic
                    ? '💰 GILDED MIMIC DIKALAHKAN!'
                    : expeditionZone
                      ? `${expeditionZone.name.toUpperCase()} BERSIH!`
                      : `LANTAI ${combat.floor} TAKLUK!`
                : combat.status === 'ESCAPED'
                  ? '💰 GILDED MIMIC MELARIKAN DIRI!'
                  : combat.status === 'RETREATED'
                    ? 'EKSPEDISI MUNDUR'
                    : 'PARTY TUMBANG'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {expeditionZone ? `Reruntuhan Luar • ${expeditionZone.code}` : floorDef?.area} • Total{' '}
              {combat.allyActionCount} Aksi Sekutu
            </p>

            {isEscaped && (
              <div className="mt-3 space-y-1.5 rounded border border-amber-500/40 bg-[#0B0F19] p-3 text-xs">
                <p className="text-slate-300">
                  Gilded Mimic berhasil kabur setelah 10 aksi sekutu tanpa meninggalkan loot. Party
                  selamat dan memperoleh sedikit EXP.
                </p>
                {rewardExp > 0 && (
                  <div className="flex justify-between pt-1">
                    <span className="text-slate-400">EXP per Hero Selamat</span>
                    <span className="font-bold text-[#22C55E]">+{rewardExp} EXP</span>
                  </div>
                )}
              </div>
            )}

            {isVictory && (
              <div className="mt-3 space-y-1.5 rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Gold</span>
                  <span className="font-bold text-[#C59B27]">+{rewardGold} G</span>
                </div>
                {(!expeditionZone || rewardGems > 0) && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Gems</span>
                    <span className="font-bold text-sky-400">+{rewardGems} Gem</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">EXP per Hero Selamat</span>
                  <span className="font-bold text-[#22C55E]">+{rewardExp} EXP</span>
                </div>
                {rewardPotions > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Potion Suplai</span>
                    <span className="font-bold text-emerald-300">+{rewardPotions} Potion</span>
                  </div>
                )}
                {!expeditionZone && combat.isFirstClear && combat.floor === 5 && (
                  <div className="rounded bg-[#22C55E]/15 px-2 py-1 font-bold text-[#22C55E]">
                    Bonus Boss F5: Mendapat 1× Dorm Free Voucher!
                  </div>
                )}
                {!expeditionZone && combat.floor === 10 && (
                  <div className="rounded bg-[#C59B27]/20 px-2 py-1 font-bold text-[#C59B27]">
                    MENARA SELESAI! Rank Master (Hari {dayCount},{' '}
                    {fallenRosterCount + fallenAllies.length} Gugur):{' '}
                    {computeRunRank(dayCount, fallenRosterCount + fallenAllies.length)}
                  </div>
                )}
              </div>
            )}

            {expeditionZone && isVictory && (
              <div className="mt-3">
                {droppedEquipment ? (
                  <div
                    className={`rounded border p-3 text-xs ${
                      droppedEquipment.tier === 4
                        ? 'border-amber-300 bg-gradient-to-br from-amber-500/25 via-yellow-500/15 to-amber-600/20 shadow-[0_0_18px_rgba(251,191,36,0.35)]'
                        : 'border-amber-400/70 bg-amber-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-300">
                        {droppedEquipment.tier === 4
                          ? '👑 TIER 4 RELIC DITEMUKAN!'
                          : 'LOOT EQUIPMENT DITEMUKAN!'}
                      </span>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {EQUIPMENT_TIER_LABEL[droppedEquipment.tier]}
                      </span>
                    </div>
                    <div className="mt-1.5 font-bold text-slate-100">
                      [{droppedEquipment.slot}] {droppedEquipment.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-sky-300">
                      {formatEquipmentStats(droppedEquipment)}
                    </div>
                    {droppedEquipment.effect !== 'NONE' && (
                      <div className="mt-1 text-[11px] text-amber-200">
                        Pasif: {EQUIPMENT_EFFECT_META[droppedEquipment.effect].label} —{' '}
                        {EQUIPMENT_EFFECT_META[droppedEquipment.effect].description}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs text-slate-400">
                    Tidak ada equipment yang ditemukan — hanya membawa EXP &amp; Gold.
                  </div>
                )}
              </div>
            )}

            {fallenAllies.length > 0 && (
              <div className="mt-3 rounded border border-[#A61C3C]/60 bg-[#A61C3C]/15 p-3 text-xs">
                <div className="font-bold text-rose-300">
                  Hero Gugur Permanen ({fallenAllies.length}):
                </div>
                <ul className="mt-1.5 space-y-1.5 text-rose-200">
                  {fallenAllies.map((u) => {
                    const heroMeta = heroById[u.id];
                    const portraitHero = heroMeta ?? {
                      archetypeId: u.archetypeId,
                      role: u.role as Role,
                      rarity: ARCHETYPE_BY_ID[u.archetypeId]?.baseRarity ?? 1,
                      name: u.name,
                    };
                    return (
                      <li key={u.id} className="flex items-center gap-2 break-words">
                        <HeroPortrait hero={portraitHero} size="xs" isDead />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">{u.name}</span>{' '}
                          <span className="text-rose-300/80">
                            ({ARCHETYPE_BY_ID[u.archetypeId]?.name ?? u.archetypeId})
                          </span>{' '}
                          → dipindah ke Hall of the Fallen
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {equipmentFates.length > 0 && (
              <div className="mt-3 space-y-2 rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                <div className="font-bold text-slate-200">
                  Nasib Equipment Hero Gugur (Risiko 30% Hilang):
                </div>
                {savedEquipmentFates.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#22C55E]">
                      Diselamatkan → Kembali ke Inventory ({savedEquipmentFates.length}):
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-emerald-200">
                      {savedEquipmentFates.map((f) => (
                        <li key={f.item.id}>
                          • [{f.item.slot}] {f.item.name} (milik {f.heroName})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {lostEquipmentFates.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-rose-400">
                      Hancur / Hilang Permanen ({lostEquipmentFates.length}):
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-rose-300">
                      {lostEquipmentFates.map((f) => (
                        <li key={f.item.id}>
                          • [{f.item.slot}] {f.item.name} (milik {f.heroName})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                soundManager.play('click');
                const res = resolveCombat();
                if (
                  res.ok &&
                  !res.summary.expeditionZoneId &&
                  res.summary.status === 'VICTORY' &&
                  res.summary.floor === 10 &&
                  res.summary.isFirstClear
                ) {
                  onFloor10Victory?.();
                }
              }}
              className="mt-4 min-h-[44px] w-full rounded bg-[#C59B27] px-4 py-2.5 text-sm font-bold text-[#0B0F19] hover:bg-[#d8ad31]"
            >
              {!expeditionZone && isVictory && combat.floor === 10 && combat.isFirstClear
                ? 'Buka Ascension Chronicle'
                : 'Kembali ke Lobby'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
