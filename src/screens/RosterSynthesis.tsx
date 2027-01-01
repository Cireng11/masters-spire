import { useMemo, useState } from 'react';
import { Flame, Sparkles, Users } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { HeroCard, rarityColor, rarityStars } from '../components/HeroCard';
import { HeroPortrait } from '../components/HeroPortrait';
import { ARCHETYPE_BY_ID } from '../data/archetypes';
import { resolveDialogue } from '../engine/dialogueEngine';
import { MAX_LEVEL, synthesisTransferExp } from '../engine/stats';
import { MAX_SYNTH_BONUS_COUNT } from '../engine/synthesis';
import { useGameStore } from '../store/useGameStore';
import type { Hero, Rarity, Role } from '../types';
import { soundManager } from '../utils/soundManager';

const ROLES: Array<'ALL' | Role> = ['ALL', 'TANK', 'WARRIOR', 'RANGER', 'MAGE', 'HEALER'];
const RARITIES: Array<'ALL' | Rarity> = ['ALL', 1, 2, 3, 4];

export function RosterSynthesis() {
  const activeRoster = useGameStore((s) => s.activeRoster);
  const partyIds = useGameStore((s) => s.partyIds);
  const resources = useGameStore((s) => s.resources);
  const togglePartyMember = useGameStore((s) => s.togglePartyMember);
  const synthesize = useGameStore((s) => s.synthesize);

  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');
  const [mainHeroId, setMainHeroId] = useState<string>('');
  const [fodderIds, setFodderIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; dialogue?: string; isErr?: boolean } | null>(
    null,
  );

  const aliveRoster = useMemo(
    () => activeRoster.filter((h) => h.status === 'ALIVE'),
    [activeRoster],
  );

  const filteredRoster = useMemo(
    () =>
      aliveRoster.filter(
        (h) =>
          (roleFilter === 'ALL' || h.role === roleFilter) &&
          (rarityFilter === 'ALL' || h.rarity === rarityFilter),
      ),
    [aliveRoster, roleFilter, rarityFilter],
  );

  const mainHero = aliveRoster.find((h) => h.id === mainHeroId) ?? null;
  const fodders = fodderIds
    .map((id) => aliveRoster.find((h) => h.id === id))
    .filter((h): h is Hero => h !== undefined && h.id !== mainHeroId && !partyIds.includes(h.id));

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

  const willPromote = Boolean(
    mainHero &&
      mainHero.level >= MAX_LEVEL[mainHero.rarity] &&
      mainHero.rarity < 4 &&
      fodders.filter((f) => f.rarity === mainHero.rarity).length >= 2,
  );

  const canSynthesize = Boolean(
    mainHero && fodders.length >= 1 && fodders.length <= 3 && resources.gold >= goldCost,
  );

  const handleToggleParty = (heroId: string) => {
    const res = togglePartyMember(heroId);
    if (!res.ok) {
      setFeedback({ text: res.reason, isErr: true });
      return;
    }
    soundManager.play('click');
    if (fodderIds.includes(heroId)) {
      setFodderIds((prev) => prev.filter((id) => id !== heroId));
    }
  };

  const handleSelectMain = (heroId: string) => {
    soundManager.play('click');
    setMainHeroId((prev) => (prev === heroId ? '' : heroId));
    setFodderIds((prev) => prev.filter((id) => id !== heroId));
  };

  const handleToggleFodder = (heroId: string) => {
    if (heroId === mainHeroId || partyIds.includes(heroId)) return;
    soundManager.play('click');
    setFodderIds((prev) => {
      if (prev.includes(heroId)) return prev.filter((id) => id !== heroId);
      if (prev.length >= 3) return prev;
      return [...prev, heroId];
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
    soundManager.play(res.promoted ? 'victory' : 'command');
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
        {/* Roster Grid */}
        <section className="space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-[#1B2230] p-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Users className="h-4 w-4 text-[#C59B27]" />
              <span>
                Roster Aktif ({aliveRoster.length}/20) • Party ({partyIds.length}/4)
              </span>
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

          {filteredRoster.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 bg-[#1B2230]/50 p-8 text-center text-xs text-slate-400">
              Tidak ada hero yang cocok dengan filter. Lakukan Summon di Lobby terlebih dahulu.
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {filteredRoster.map((hero) => {
                const inParty = partyIds.includes(hero.id);
                const isMain = mainHeroId === hero.id;
                const isFodder = fodderIds.includes(hero.id);
                return (
                  <HeroCard
                    key={hero.id}
                    hero={hero}
                    inParty={inParty}
                    selected={isMain || isFodder}
                    badge={isMain ? 'UTAMA' : isFodder ? 'TUMBAL' : undefined}
                    action={
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleToggleParty(hero.id)}
                          className={`min-h-[34px] rounded border font-semibold transition ${
                            inParty
                              ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]'
                              : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {inParty ? 'Keluar' : '+ Party'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectMain(hero.id)}
                          className={`min-h-[34px] rounded border font-semibold transition ${
                            isMain
                              ? 'border-[#C59B27] bg-[#C59B27] text-[#0B0F19]'
                              : 'border-slate-600 bg-[#0B0F19] text-slate-200 hover:border-[#C59B27]'
                          }`}
                        >
                          {isMain ? 'Utama ✓' : 'Utama'}
                        </button>
                        <button
                          type="button"
                          disabled={inParty || isMain || (!isFodder && fodderIds.length >= 3)}
                          onClick={() => handleToggleFodder(hero.id)}
                          className={`min-h-[34px] rounded border font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                            isFodder
                              ? 'border-[#A61C3C] bg-[#A61C3C] text-white'
                              : 'border-slate-600 bg-[#0B0F19] text-rose-300 hover:border-[#A61C3C]'
                          }`}
                        >
                          {isFodder ? 'Tumbal ✓' : 'Tumbal'}
                        </button>
                      </div>
                    }
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Synthesis Chamber */}
        <aside className="lg:col-span-4">
          <div className="sticky top-16 space-y-3 rounded-lg border border-[#A61C3C]/60 bg-[#1B2230] p-4">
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
                <div className="mt-1.5 flex items-center gap-3">
                  <HeroPortrait hero={mainHero} size="lg" />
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
                    <li key={f.id} className="flex items-center justify-between gap-2 text-rose-200">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <HeroPortrait hero={f} size="xs" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium" title={f.name}>
                            {f.name}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {ARCHETYPE_BY_ID[f.archetypeId]?.name ?? f.archetypeId} • Lv.{f.level}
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
                      resources.gold >= goldCost ? 'font-bold text-[#C59B27]' : 'font-bold text-rose-400'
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
                {willPromote && (
                  <div className="mt-1 flex items-center gap-1.5 rounded bg-[#C59B27]/20 px-2 py-1 font-bold text-[#C59B27]">
                    <Sparkles className="h-3.5 w-3.5" />
                    PROMOTE: {mainHero.rarity}★ → {mainHero.rarity + 1}★!
                  </div>
                )}
                <div className="pt-1 text-[11px] text-rose-300">
                  Penalti Morale: -{5 * fodders.length} seluruh roster (Penakut -{8 * fodders.length}
                  ; Loyal &amp; Egois kebal).
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!canSynthesize}
              onClick={() => setConfirmOpen(true)}
              className="min-h-[44px] w-full rounded bg-[#A61C3C] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#be2246] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Eksekusi Synthesis ({goldCost} Gold)
            </button>
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Konfirmasi Pengorbanan Synthesis"
        description={
          mainHero
            ? `Korbankan ${fodders.length} hero tumbal untuk memperkuat ${mainHero.name}?`
            : ''
        }
        consequences={[
          `Tumbal hilang PERMANEN: ${fodders.map((f) => `${f.name} (${rarityStars(f.rarity)})`).join(', ')}`,
          `Biaya: ${goldCost} Gold | Transfer: +${expPreview} EXP`,
          `Seluruh roster aktif terkena -${5 * fodders.length} Morale (Penakut -${8 * fodders.length}).`,
          ...(willPromote && mainHero
            ? [`PROMOTE AKTIF: ${mainHero.name} naik ke ${mainHero.rarity + 1}★!`]
            : []),
        ]}
        confirmLabel="Korbankan"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSynthesis}
      />
    </div>
  );
}
