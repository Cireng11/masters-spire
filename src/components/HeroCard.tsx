import { Shield, Sparkles, Sword } from 'lucide-react';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { getAwakeningPassive } from '../data/awakenings';
import { getUnique3StarPassive } from '../data/passives';
import { getPartyChemistryInfo } from '../engine/partyChemistry';
import { MAX_LEVEL, computeHeroStats, expToNextLevel, isHeroOnStrike } from '../engine/stats';
import { useGameStore } from '../store/useGameStore';
import type { EquipmentTier, Hero } from '../types';
import { HeroPortrait } from './HeroPortrait';

export function equipmentTierColor(tier: EquipmentTier): string {
  if (tier === 4) {
    return 'border-amber-300 bg-gradient-to-r from-amber-500/25 via-yellow-500/20 to-amber-500/25 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.35)]';
  }
  if (tier === 3) return 'border-amber-400/60 bg-amber-500/15 text-amber-200';
  if (tier === 2) return 'border-sky-400/60 bg-sky-500/15 text-sky-200';
  return 'border-slate-600 bg-[#0B0F19] text-slate-300';
}

export function moraleZone(morale: number): { label: string; color: string } {
  if (morale >= 80) return { label: 'Terinspirasi', color: 'text-[#22C55E]' };
  if (morale >= 40) return { label: 'Stabil', color: 'text-slate-300' };
  if (morale >= 15) return { label: 'Goyah', color: 'text-[#C59B27]' };
  return { label: 'Panik', color: 'text-[#F87171]' };
}

export function rarityStars(rarity: number): string {
  return '★'.repeat(rarity);
}

export function rarityColor(rarity: number): string {
  if (rarity >= 4) return 'text-fuchsia-400';
  if (rarity === 3) return 'text-[#C59B27]';
  if (rarity === 2) return 'text-sky-400';
  return 'text-slate-300';
}

interface HeroCardProps {
  hero: Hero;
  inParty?: boolean;
  selected?: boolean;
  badge?: string;
  currentDay?: number;
  onClick?: () => void;
  action?: React.ReactNode;
}

export function HeroCard({
  hero,
  inParty,
  selected,
  badge,
  currentDay,
  onClick,
  action,
}: HeroCardProps) {
  const storeDay = useGameStore((s) => s.dayCount);
  const effectiveDay = currentDay ?? storeDay;
  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
  const uniquePassive = getUnique3StarPassive(hero.archetypeId);
  const awakeningPassive = hero.isAwakened ? getAwakeningPassive(hero.awakeningPassiveId) : null;
  const onStrike = isHeroOnStrike(hero, effectiveDay);
  const chemistry = getPartyChemistryInfo(hero.partyBondRuns);
  const frictionBattles = hero.frictionBattles ?? 0;
  const hasChemistryBadge = Boolean(inParty && chemistry.tier !== 'NONE');
  const chemistryBadgeStyle =
    chemistry.tier === 'SUMPAH_DARAH'
      ? 'border-rose-400/80 bg-gradient-to-r from-[#A61C3C]/40 to-amber-500/30 text-rose-100'
      : chemistry.tier === 'SEJIWA'
        ? 'border-sky-400/80 bg-sky-500/20 text-sky-200'
        : 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200';
  const chemistryTooltip =
    chemistry.tier === 'SUMPAH_DARAH'
      ? `Sumpah Darah (${chemistry.runs} battle): +15% ATK, +15% DEF, +10% SPD + Amarah Saudara (+20% ATK & Morale 100 jika rekan Sumpah Darah gugur).`
      : chemistry.tier === 'SEJIWA'
        ? `Sejiwa (${chemistry.runs} battle): +10% ATK, +10% DEF, +5% SPD saat bertarung dengan >= 2 hero hidup.`
        : `Kompak (${chemistry.runs} battle): +5% ATK, +5% DEF saat bertarung dengan >= 2 hero hidup.`;
  const frictionTooltip =
    hero.frictionRole === 'rejected'
      ? `Friksi (${frictionBattles} battle tersisa): -15% ATK & -15% DEF. Selesaikan ${frictionBattles} battle bersama party untuk menghapus Friksi (+15 Morale).`
      : `Friksi (${frictionBattles} battle tersisa): -10% ATK. Selesaikan ${frictionBattles} battle bersama party untuk menghapus Friksi (+15 Morale).`;
  const stats = arch
    ? computeHeroStats(hero, arch)
    : { maxHp: Math.max(1, hero.currentHp), atk: 0, def: 0, spd: 0 };
  const hpPct = Math.max(0, Math.min(100, Math.round((hero.currentHp / stats.maxHp) * 100)));
  const maxLv = MAX_LEVEL[hero.rarity];
  const needExp = hero.level < maxLv ? expToNextLevel(hero.level) : 0;
  const expPct = needExp > 0 ? Math.min(100, Math.round((hero.exp / needExp) * 100)) : 100;
  const zone = moraleZone(hero.morale);

  return (
    <div
      onClick={onClick}
      className={`rounded-lg border bg-[#1B2230] p-3 transition ${
        onClick ? 'cursor-pointer hover:border-slate-500' : ''
      } ${
        selected
          ? 'border-[#C59B27] ring-1 ring-[#C59B27]'
          : hero.isAwakened
            ? 'border-amber-400/80 ring-1 ring-fuchsia-500/50 shadow-[0_0_14px_rgba(245,158,11,0.18)]'
            : inParty
              ? 'border-[#22C55E]/70'
              : 'border-slate-700/80'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <HeroPortrait hero={hero} size="md" morale={hero.morale} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-bold text-slate-100" title={hero.name}>
                  {hero.name}
                </span>
                <span className={`shrink-0 text-xs font-bold ${rarityColor(hero.rarity)}`}>
                  {rarityStars(hero.rarity)}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="rounded border border-slate-700/80 bg-[#0B0F19] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  {arch?.name ?? hero.archetypeId}
                </span>
                <span>
                  [{hero.role}] • Lv.{hero.level}/{maxLv}
                </span>
              </div>
            </div>
            {(inParty || badge || hero.isAwakened || onStrike || hasChemistryBadge || frictionBattles > 0) && (
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                {hero.isAwakened && (
                  <span
                    className="rounded border border-amber-300/80 bg-gradient-to-r from-amber-500/25 via-fuchsia-500/25 to-amber-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200"
                    title={
                      awakeningPassive
                        ? `AWAKENED (+15% Max HP & ATK) — ${awakeningPassive.name}: ${awakeningPassive.description}`
                        : 'AWAKENED (+15% Max HP & ATK)'
                    }
                  >
                    ✦ AWAKENED
                  </span>
                )}
                {onStrike && (
                  <span
                    className="rounded border border-rose-500/80 bg-[#A61C3C]/30 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200"
                    title={`Hero ini sedang mogok hingga Hari ${hero.strikeUntilDay} dan tidak bisa berangkat ekspedisi.`}
                  >
                    MOGOK
                  </span>
                )}
                {frictionBattles > 0 && (
                  <span
                    className="rounded border border-orange-400/80 bg-orange-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-orange-200"
                    title={frictionTooltip}
                  >
                    FRIKSI ({frictionBattles})
                  </span>
                )}
                {hasChemistryBadge && (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${chemistryBadgeStyle}`}
                    title={chemistryTooltip}
                  >
                    {chemistry.label} ({chemistry.runs})
                  </span>
                )}
                {inParty && (
                  <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#22C55E]">
                    PARTY
                  </span>
                )}
                {badge && (
                  <span className="rounded bg-[#C59B27]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#C59B27]">
                    {badge}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">
            HP {hero.currentHp}/{stats.maxHp}
          </span>
          <span className={zone.color}>
            Morale {hero.morale} ({zone.label})
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0F19]">
          <div
            className={`h-full ${hpPct <= 30 ? 'bg-[#A61C3C]' : hpPct <= 60 ? 'bg-[#C59B27]' : 'bg-[#22C55E]'}`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-[#0B0F19]">
          <div className="h-full bg-sky-500/80" style={{ width: `${expPct}%` }} />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-300">
        <span>
          ATK {stats.atk} • DEF {stats.def} • SPD {stats.spd}
        </span>
        <div className="flex flex-wrap gap-1">
          {hero.traits.map((t) => (
            <span
              key={t}
              className="rounded border border-slate-700 bg-[#0B0F19] px-1.5 py-0.5 text-[10px] text-slate-300"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      {(uniquePassive || awakeningPassive) && (
        <div className="mt-2 space-y-1 text-[10px]">
          {uniquePassive && (
            <div
              className="rounded border border-[#C59B27]/45 bg-[#C59B27]/10 px-2 py-1 text-amber-200"
              title={`${uniquePassive.name}: ${uniquePassive.description}`}
            >
              <span className="font-extrabold text-[#C59B27]">★ {uniquePassive.name}:</span>{' '}
              <span className="text-slate-200">{uniquePassive.shortDesc}</span>
            </div>
          )}
          {awakeningPassive && (
            <div
              className="rounded border border-fuchsia-400/50 bg-gradient-to-r from-amber-500/15 via-fuchsia-500/15 to-amber-500/10 px-2 py-1 text-amber-100"
              title={`${awakeningPassive.name}: ${awakeningPassive.description}`}
            >
              <span className="inline-flex items-center gap-1 font-extrabold text-amber-300">
                <Sparkles className="h-2.5 w-2.5" />
                {awakeningPassive.name}:
              </span>{' '}
              <span className="text-slate-200">{awakeningPassive.shortDesc}</span>
            </div>
          )}
        </div>
      )}

      {(hero.equipment?.weapon || hero.equipment?.armor) && (
        <div className="mt-2 grid grid-cols-2 gap-1 text-[10px]">
          <div
            className={`flex min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
              hero.equipment?.weapon
                ? equipmentTierColor(hero.equipment.weapon.tier)
                : 'border-slate-800 bg-[#0B0F19]/60 text-slate-500'
            }`}
            title={hero.equipment?.weapon?.name ?? 'Slot Weapon kosong'}
          >
            <Sword className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">
              {hero.equipment?.weapon ? hero.equipment.weapon.name : 'Kosong'}
            </span>
          </div>
          <div
            className={`flex min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
              hero.equipment?.armor
                ? equipmentTierColor(hero.equipment.armor.tier)
                : 'border-slate-800 bg-[#0B0F19]/60 text-slate-500'
            }`}
            title={hero.equipment?.armor?.name ?? 'Slot Armor kosong'}
          >
            <Shield className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">
              {hero.equipment?.armor ? hero.equipment.armor.name : 'Kosong'}
            </span>
          </div>
        </div>
      )}

      {action && <div className="mt-2.5">{action}</div>}
    </div>
  );
}
