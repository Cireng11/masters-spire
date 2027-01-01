import { Skull, Trophy } from 'lucide-react';
import { rarityColor, rarityStars } from '../components/HeroCard';
import { HeroPortrait } from '../components/HeroPortrait';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { useGameStore } from '../store/useGameStore';

export function FallenHall() {
  const fallenRoster = useGameStore((s) => s.fallenRoster);
  const highestFloorCleared = useGameStore((s) => s.highestFloorCleared);
  const dayCount = useGameStore((s) => s.dayCount);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#A61C3C]/50 bg-[#1B2230] p-4">
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold text-rose-200 sm:text-lg">
            <Skull className="h-5 w-5 text-[#A61C3C]" />
            Hall of the Fallen
          </h1>
          <p className="text-xs text-slate-400">
            Arsip permanen hero yang gugur di dalam Menara. Tidak ada kebangkitan.
          </p>
        </div>
        <div className="flex gap-4 text-xs">
          <div className="rounded border border-slate-700 bg-[#0B0F19] px-3 py-2 text-center">
            <div className="text-slate-400">Total Gugur</div>
            <div className="text-base font-bold text-[#A61C3C]">{fallenRoster.length}</div>
          </div>
          <div className="rounded border border-slate-700 bg-[#0B0F19] px-3 py-2 text-center">
            <div className="text-slate-400">Lantai Tertinggi</div>
            <div className="text-base font-bold text-[#C59B27]">F{highestFloorCleared}</div>
          </div>
          <div className="rounded border border-slate-700 bg-[#0B0F19] px-3 py-2 text-center">
            <div className="text-slate-400">Hari</div>
            <div className="text-base font-bold text-slate-100">{dayCount}</div>
          </div>
        </div>
      </div>

      {fallenRoster.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#1B2230]/60 py-14 text-center">
          <Trophy className="mb-2 h-8 w-8 text-[#22C55E]" />
          <p className="text-sm font-semibold text-slate-200">Belum ada hero yang gugur.</p>
          <p className="mt-1 text-xs text-slate-400">
            Pertahankan strategi Master — setiap kesalahan di Menara bersifat permanen.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...fallenRoster].reverse().map((hero) => {
            const arch = ARCHETYPE_BY_ID[hero.archetypeId];
            return (
              <article
                key={hero.id}
                className="rounded-lg border border-[#A61C3C]/40 bg-[#1B2230] p-4"
              >
                <div className="flex items-start gap-2.5">
                  <HeroPortrait hero={hero} size="md" isDead />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="line-clamp-2 font-bold text-slate-100" title={hero.name}>
                            {hero.name}
                          </span>
                          <span className={`shrink-0 text-xs font-bold ${rarityColor(hero.rarity)}`}>
                            {rarityStars(hero.rarity)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="rounded border border-slate-700/80 bg-[#0B0F19] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {arch?.name ?? hero.archetypeId}
                          </span>
                          <span>
                            [{hero.role}] • Lv.{hero.level}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[#A61C3C]/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        DEAD
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1 rounded border border-slate-800 bg-[#0B0F19] p-2.5 text-xs text-slate-300">
                  <div>
                    <span className="text-slate-500">Gugur di:</span>{' '}
                    <span className="font-semibold text-rose-300">
                      {hero.deathInfo?.locationLabel ?? `Lantai ${hero.deathInfo?.floor ?? '?'}`}{' '}
                      (Hari {hero.deathInfo?.day ?? '?'})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Penyebab:</span>{' '}
                    <span>{hero.deathInfo?.killedBy ?? 'Tidak diketahui'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Kill Count:</span>{' '}
                    <span className="text-[#C59B27]">{hero.killCount}</span>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  {hero.traits.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-slate-700 bg-[#0B0F19] px-1.5 py-0.5 text-[10px] text-slate-400"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
