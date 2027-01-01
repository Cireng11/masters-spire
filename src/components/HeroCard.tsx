import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { MAX_LEVEL, computeHeroStats, expToNextLevel } from '../engine/stats';
import type { Hero } from '../types';
import { HeroPortrait } from './HeroPortrait';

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
  onClick?: () => void;
  action?: React.ReactNode;
}

export function HeroCard({ hero, inParty, selected, badge, onClick, action }: HeroCardProps) {
  const arch = ARCHETYPE_BY_ID[hero.archetypeId];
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
          : inParty
            ? 'border-[#22C55E]/70'
            : 'border-slate-700/80'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <HeroPortrait hero={hero} size="md" />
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
            {(inParty || badge) && (
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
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

      {action && <div className="mt-2.5">{action}</div>}
    </div>
  );
}
