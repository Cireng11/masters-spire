import { useEffect, useState } from 'react';
import {
  Castle,
  Coins,
  Flame,
  FlaskConical,
  Gem,
  HelpCircle,
  Settings,
  Skull,
} from 'lucide-react';
import { AscensionModal } from './components/AscensionModal';
import { ExpeditionEventModal } from './components/ExpeditionEventModal';
import { GuideModal } from './components/GuideModal';
import { LobbyDramaModal } from './components/LobbyDramaModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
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
  const soundVolume = useGameStore((s) => s.settings.soundVolume ?? 100);

  const [showTitleScreen, setShowTitleScreen] = useState(true);
  const [tab, setTab] = useState<Tab>('lobby');
  const [ascensionModalOpen, setAscensionModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    soundManager.setMuted(!soundEnabled);
    soundManager.setVolume(soundVolume);
  }, [soundEnabled, soundVolume]);

  if (showTitleScreen) {
    return <TitleScreen onEnter={() => setShowTitleScreen(false)} />;
  }

  // Anti-F5 Combat Recovery: if combat is active in persisted state, render CombatArena directly.
  if (activeCombatState) {
    return (
      <CombatArena
        onFloor10Victory={() => {
          setTab('lobby');
          setAscensionModalOpen(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-[#0B0F19] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#1B2230]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 sm:px-5 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Castle className="h-4 w-4 shrink-0 text-[#C59B27] sm:h-5 sm:w-5" />
            <span className="truncate text-xs font-extrabold tracking-wide text-slate-100 sm:text-base">
              MASTER&apos;S SPIRE
            </span>
            <span className="shrink-0 rounded bg-[#0B0F19] px-1.5 py-0.5 text-[10px] font-bold text-[#C59B27] sm:px-2 sm:text-[11px]">
              HARI {dayCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold sm:gap-2 sm:text-xs">
            <span
              className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2 py-1 text-[#C59B27] sm:px-2.5"
              title="Gold"
            >
              <Coins className="h-3.5 w-3.5 shrink-0" />
              {resources.gold}
            </span>
            <span
              className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2 py-1 text-sky-400 sm:px-2.5"
              title="Gems"
            >
              <Gem className="h-3.5 w-3.5 shrink-0" />
              {resources.gems}
            </span>
            <span
              className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F19] px-2 py-1 text-[#22C55E] sm:px-2.5"
              title="Stok Potion Combat"
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              {potions}
            </span>
            <button
              type="button"
              onClick={() => {
                soundManager.play('click');
                setGuideOpen(true);
              }}
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded border border-[#C59B27]/60 bg-[#0B0F19] text-[#C59B27] transition hover:border-[#C59B27] hover:bg-[#C59B27]/15"
              aria-label="Buka Kitab Master"
              title="Kitab Master (Panduan Singkat)"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundManager.play('click');
                setSettingsOpen(true);
              }}
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded border border-slate-700 bg-[#0B0F19] text-slate-200 transition hover:border-slate-500 hover:text-white"
              aria-label="Buka Pengaturan"
              title="Pengaturan (Audio, Save & Reset)"
            >
              <Settings className="h-4 w-4" />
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
          <Lobby
            onNavigate={setTab}
            onOpenVictory={() => setAscensionModalOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
        {tab === 'roster' && <RosterSynthesis />}
        {tab === 'fallen' && <FallenHall />}
      </main>

      <AscensionModal
        open={ascensionModalOpen}
        onClose={() => setAscensionModalOpen(false)}
        onResetComplete={() => setTab('lobby')}
      />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onResetComplete={() => setTab('lobby')}
      />
      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <ExpeditionEventModal />
      <LobbyDramaModal />
    </div>
  );
}

export default App;
