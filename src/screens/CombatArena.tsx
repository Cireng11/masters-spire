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
import { moraleZone, rarityColor, rarityStars } from '../components/HeroCard';
import { HeroPortrait } from '../components/HeroPortrait';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { FLOOR_BY_NUMBER } from '../data/floors';
import { resolveDialogue, type ResolvedDialogue } from '../engine/dialogueEngine';
import { floorExpPerHero } from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import type { CombatUnitSnapshot, Hero, Role } from '../types';
import { soundManager } from '../utils/soundManager';

type TargetMode = null | 'FOCUS' | 'POTION';

function roleShort(role: string): string {
  return role[0] ?? '?';
}

function efficiencyRank(dayCount: number): string {
  if (dayCount <= 25) return 'S';
  if (dayCount <= 35) return 'A';
  if (dayCount <= 50) return 'B';
  return 'C';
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

export function CombatArena() {
  const combat = useGameStore((s) => s.activeCombatState);
  const dayCount = useGameStore((s) => s.dayCount);
  const activeRoster = useGameStore((s) => s.activeRoster);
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
  const [fxMap, setFxMap] = useState<Record<string, 'hit' | 'heal'>>({});
  const [dialogue, setDialogue] = useState<ResolvedDialogue | null>(null);

  const prevHpRef = useRef<Record<string, { hp: number; alive: boolean }>>({});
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
    prevHpRef.current = Object.fromEntries(
      combat.units.map((u) => [u.id, { hp: u.currentHp, alive: u.alive }]),
    );
    prevStatusRef.current = combat.status ?? 'ONGOING';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat?.floor]);

  // Detect HP drops/heals/deaths for CSS shake/flash, SFX, and reactive dialogue
  useEffect(() => {
    if (!combat) return;
    const prev = prevHpRef.current;
    const nextFx: Record<string, 'hit' | 'heal'> = {};
    let hadHit = false;
    let hadHeal = false;
    let deadAllyName: string | null = null;
    let lowHpAlly: CombatUnitSnapshot | null = null;

    for (const u of combat.units) {
      const old = prev[u.id];
      if (old) {
        if (u.currentHp < old.hp) {
          nextFx[u.id] = 'hit';
          hadHit = true;
          if (u.side === 'ALLY' && old.alive && !u.alive) {
            deadAllyName = u.name;
          } else if (u.side === 'ALLY' && u.alive && u.currentHp / u.maxHp < 0.3) {
            lowHpAlly = u;
          }
        } else if (u.currentHp > old.hp) {
          nextFx[u.id] = 'heal';
          hadHeal = true;
        }
      }
      prev[u.id] = { hp: u.currentHp, alive: u.alive };
    }

    if (deadAllyName) {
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

    if (hadHit && !deadAllyName) soundManager.play('attack');
    else if (hadHeal) soundManager.play('heal');

    if (Object.keys(nextFx).length > 0) {
      setFxMap(nextFx);
      const timer = window.setTimeout(() => setFxMap({}), 420);
      return () => window.clearTimeout(timer);
    }
  }, [combat]);

  // Victory sound & dialogue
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
    const delayMs = settings.combatSpeed === 2 ? 420 : 850;
    const id = window.setInterval(() => {
      stepCombatAction();
    }, delayMs);
    return () => window.clearInterval(id);
  }, [combat, isOngoing, paused, targetMode, retreatOpen, settings.combatSpeed, stepCombatAction]);

  if (!combat) return null;

  const floorDef = FLOOR_BY_NUMBER[combat.floor];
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
  const rewardGold = isVictory
    ? combat.isFirstClear
      ? floorDef.firstClearGold
      : Math.floor(floorDef.firstClearGold * 0.3)
    : 0;
  const rewardGems = isVictory && combat.isFirstClear ? floorDef.firstClearGems : 0;
  const rewardExp = isVictory ? floorExpPerHero(combat.floor, combat.isFirstClear) : 0;
  const fallenAllies = allies.filter((u) => !u.alive);

  const canFocus = isOngoing && combat.cp >= 1 && cdLeft === 0 && aliveEnemies.length > 0;
  const canDefend = isOngoing && combat.cp >= 1 && cdLeft === 0;
  const canPotion = isOngoing && combat.cp >= 2 && cdLeft === 0 && aliveAllies.length > 0;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0B0F19] text-slate-100">
      {/* TOP BAR */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#1B2230] px-3 py-2 lg:px-5">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold tracking-wide text-slate-100 lg:text-sm">
            <span className="text-[#C59B27]">
              F{String(combat.floor).padStart(2, '0')}
            </span>{' '}
            {floorDef?.area ?? `Lantai ${combat.floor}`}{' '}
            <span className="text-slate-400">• D{dayCount}</span>
          </div>
          <div className="hidden text-[11px] text-slate-400 lg:block">
            ALLY ACTIONS: {combat.allyActionCount} •{' '}
            {combat.isFirstClear ? 'FIRST CLEAR' : 'RE-RUN'}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSpeed}
            className="min-h-[34px] rounded border border-slate-600 bg-[#0B0F19] px-2.5 text-xs font-bold text-[#C59B27] hover:border-[#C59B27]"
          >
            {settings.combatSpeed}x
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
            <span>Enemy Wave (F{combat.floor})</span>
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
              const selectable = targetMode === 'FOCUS' && enemy.alive;
              const fx = fxMap[enemy.id];

              return (
                <button
                  key={enemy.id}
                  type="button"
                  disabled={!selectable}
                  onClick={() => selectable && runCommand({ type: 'FOCUS', targetId: enemy.id })}
                  className={`rounded border p-2 text-left transition ${
                    isBoss ? 'col-span-2 lg:col-span-1' : ''
                  } ${
                    !enemy.alive
                      ? 'border-slate-800 bg-[#0B0F19]/60 opacity-45'
                      : selectable
                        ? 'cursor-pointer border-[#C59B27] bg-[#C59B27]/15 ring-1 ring-[#C59B27]'
                        : isFocused
                          ? 'border-[#C59B27] bg-[#0B0F19]'
                          : 'border-slate-700/80 bg-[#0B0F19]'
                  } ${fx === 'hit' ? 'animate-hit' : fx === 'heal' ? 'animate-heal' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="truncate font-bold text-slate-100">
                      {enemy.name} {isBoss ? '[BOSS]' : ''}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-300">
                      {enemy.alive ? `${enemy.currentHp}/${enemy.maxHp}` : 'DEAD'}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-[#A61C3C] transition-all"
                      style={{ width: `${enemy.alive ? pct : 0}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>
                      {isFocused
                        ? '🎯 TARGET FOKUS'
                        : enemy.enemyMechanic
                          ? enemy.enemyMechanic.replaceAll('_', ' ')
                          : enemy.role}
                    </span>
                    {enemy.slowActionsLeft > 0 && (
                      <span className="text-sky-400">SLOW ({enemy.slowActionsLeft})</span>
                    )}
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
              <span className="text-[#22C55E]">DEF +40%: {combat.defendActionsLeft} Aksi</span>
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

              return (
                <button
                  key={ally.id}
                  type="button"
                  disabled={!selectable}
                  onClick={() => selectable && runCommand({ type: 'POTION', targetId: ally.id })}
                  className={`rounded border p-2 text-left transition ${
                    !ally.alive
                      ? 'border-[#A61C3C]/50 bg-[#0B0F19]/60 opacity-50'
                      : selectable
                        ? 'cursor-pointer border-[#22C55E] bg-[#22C55E]/15 ring-1 ring-[#22C55E]'
                        : 'border-slate-700/80 bg-[#0B0F19]'
                  } ${fx === 'hit' ? 'animate-hit' : fx === 'heal' ? 'animate-heal' : ''}`}
                >
                  <div className="flex items-center gap-1.5 lg:gap-2">
                    <HeroPortrait
                      hero={portraitHero}
                      size="xs"
                      isDead={!ally.alive}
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
            className="flex min-h-[44px] flex-col items-center justify-center rounded border border-indigo-400/60 bg-indigo-500/15 px-2 py-1 text-xs font-bold text-indigo-200 transition hover:bg-indigo-500/25 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <span className="flex items-center gap-1">
              <Shield className="h-3.5 w-3.5" /> BERTAHAN (1 CP)
            </span>
            <span className="text-[10px] font-normal opacity-80">DEF +40% • 8 Aksi</span>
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
              <HeartPulse className="h-3.5 w-3.5" /> POTION (2 CP)
            </span>
            <span className="text-[10px] font-normal opacity-80">Heal +35% Max HP</span>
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
            className={`w-full max-w-md rounded-lg border bg-[#1B2230] p-5 shadow-2xl ${
              isVictory ? 'border-[#22C55E]' : 'border-[#A61C3C]'
            }`}
          >
            <h2
              className={`text-lg font-extrabold ${
                isVictory ? 'text-[#22C55E]' : 'text-[#A61C3C]'
              }`}
            >
              {combat.status === 'VICTORY'
                ? `LANTAI ${combat.floor} TAKLUK!`
                : combat.status === 'RETREATED'
                  ? 'EKSPEDISI MUNDUR'
                  : 'PARTY TUMBANG'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {floorDef?.area} • Total {combat.allyActionCount} Aksi Sekutu
            </p>

            {isVictory && (
              <div className="mt-3 space-y-1.5 rounded border border-slate-700 bg-[#0B0F19] p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Gold</span>
                  <span className="font-bold text-[#C59B27]">+{rewardGold} G</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gems</span>
                  <span className="font-bold text-sky-400">+{rewardGems} Gem</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">EXP per Hero Selamat</span>
                  <span className="font-bold text-[#22C55E]">+{rewardExp} EXP</span>
                </div>
                {combat.isFirstClear && combat.floor === 5 && (
                  <div className="rounded bg-[#22C55E]/15 px-2 py-1 font-bold text-[#22C55E]">
                    Bonus Boss F5: Mendapat 1× Dorm Free Voucher!
                  </div>
                )}
                {combat.floor === 10 && (
                  <div className="rounded bg-[#C59B27]/20 px-2 py-1 font-bold text-[#C59B27]">
                    MENARA SELESAI! Rank Efisiensi (Hari {dayCount}):{' '}
                    {efficiencyRank(dayCount)}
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

            <button
              type="button"
              onClick={() => {
                soundManager.play('click');
                resolveCombat();
              }}
              className="mt-4 min-h-[44px] w-full rounded bg-[#C59B27] px-4 py-2.5 text-sm font-bold text-[#0B0F19] hover:bg-[#d8ad31]"
            >
              Kembali ke Lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
