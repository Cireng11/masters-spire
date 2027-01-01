import { useEffect, useState } from 'react';
import { Castle, Coins, Flame, FlaskConical, Gem, Skull, Volume2, VolumeX } from 'lucide-react';
import { ExpeditionEventModal } from './components/ExpeditionEventModal';
import { LobbyDramaModal } from './components/LobbyDramaModal';
import { VictoryModal } from './components/VictoryModal';
import { CombatArena } from './screens/CombatArena';
import { FallenHall } from './screens/FallenHall';
import { Lobby } from './screens/Lobby';
import { RosterSynthesis } from './screens/RosterSynthesis';
import { useGameStore } from './store/useGameStore';
import { soundManager } from './utils/soundManager';

type Tab = 'lobby' | 'roster' | 'fallen';

export function App() {
  const activeCombatState = useGameStore((s) => s.activeCombatState);
  const dayCount = useGameStore((s) => s.dayCount);
  const resources = useGameStore((s) => s.resources);
  const potions = useGameStore((s) => s.potions);
  const fallenCount = useGameStore((s) => s.fallenRoster.length);
  const soundEnabled = useGameStore((s) => s.settings.soundEnabled);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const [tab, setTab] = useState<Tab>('lobby');
  const [victoryModalOpen, setVictoryModalOpen] = useState(false);

  useEffect(() => {
    soundManager.setMuted(!soundEnabled);
  }, [soundEnabled]);

  // Anti-F5 Combat Recovery: if combat is active in persisted state, render CombatArena directly.
  if (activeCombatState) {
    return (
      <CombatArena
        onFloor10Victory={() => {
          setTab('lobby');
          setVictoryModalOpen(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0F19] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#1B2230]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Castle className="h-5 w-5 text-[#C59B27]" />
            <span className="text-sm font-extrabold tracking-wide text-slate-100 sm:text-base">
              MASTER&apos;S SPIRE
            </span>
            <span className="rounded bg-[#0B0F19] px-2 py-0.5 text-[11px] font-bold text-[#C59B27]">
              HARI {dayCount}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2.5 py-1 text-[#C59B27]">
              <Coins className="h-3.5 w-3.5" />
              {resources.gold}
            </span>
            <span className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2.5 py-1 text-sky-400">
              <Gem className="h-3.5 w-3.5" />
              {resources.gems}
            </span>
            <span
              className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2.5 py-1 text-[#22C55E]"
              title="Stok Potion Combat"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {potions}
            </span>
            <button
              type="button"
              onClick={() => updateSettings({ soundEnabled: !soundEnabled })}
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded border border-slate-700 bg-[#0B0F19] text-slate-200 hover:border-slate-500"
              aria-label={soundEnabled ? 'Mute audio' : 'Unmute audio'}
              title={soundEnabled ? 'Audio Aktif (Klik untuk Mute)' : 'Audio Mute (Klik untuk Aktifkan)'}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#22C55E]" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" />
              )}
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 px-3 pb-2 sm:px-5">
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              setTab('lobby');
            }}
            className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded text-xs font-bold transition sm:flex-none sm:px-4 ${
              tab === 'lobby'
                ? 'bg-[#C59B27] text-[#0B0F19]'
                : 'bg-[#0B0F19] text-slate-300 hover:text-white'
            }`}
          >
            <Castle className="h-3.5 w-3.5" />
            Lobby
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              setTab('roster');
            }}
            className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded text-xs font-bold transition sm:flex-none sm:px-4 ${
              tab === 'roster'
                ? 'bg-[#C59B27] text-[#0B0F19]'
                : 'bg-[#0B0F19] text-slate-300 hover:text-white'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Roster &amp; Synthesis
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.play('click');
              setTab('fallen');
            }}
            className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded text-xs font-bold transition sm:flex-none sm:px-4 ${
              tab === 'fallen'
                ? 'bg-[#A61C3C] text-white'
                : 'bg-[#0B0F19] text-slate-300 hover:text-white'
            }`}
          >
            <Skull className="h-3.5 w-3.5" />
            Fallen ({fallenCount})
          </button>
        </nav>
      </header>

      <main>
        {tab === 'lobby' && (
          <Lobby onNavigate={setTab} onOpenVictory={() => setVictoryModalOpen(true)} />
        )}
        {tab === 'roster' && <RosterSynthesis />}
        {tab === 'fallen' && <FallenHall />}
      </main>

      <VictoryModal open={victoryModalOpen} onClose={() => setVictoryModalOpen(false)} />
      <ExpeditionEventModal />
      <LobbyDramaModal />
    </div>
  );
}

export default App;
