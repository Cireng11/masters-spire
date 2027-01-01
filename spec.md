# PROJECT "MASTER'S SPIRE" — AGENT ENGINEERING SPEC (v1.5)

> **Single Source of Truth for AI Coding Agents (Antigravity).**
> Follow all formulas, data schemas, and scope boundaries strictly. Do NOT invent mechanics outside MVP scope.

---

## 1. Project Overview & Tech Stack

- **Genre:** Dark-Fantasy Tower Management & Semi-Auto Battler (Web UI / Text-Based, inspired by *Pick Me Up*).
- **Platform:** 100% Client-Side Web App (Desktop `1280px+` & Mobile `360px–430px` portrait, deploy to Vercel / itch.io).
- **Stack:** `React 19` + `Vite` + `TypeScript` + `Tailwind CSS` + `Zustand` (`persist` middleware) + `Lucide-React` + `Howler.js` + `Zod` + `Vitest`.
- **Architecture Rule:** Everything inside `src/engine/` MUST be **pure TypeScript (0% React/DOM dependencies)** so it can be unit-tested in Vitest and simulated via `npx tsx scripts/autoBalance.ts`.

### STRICT OUT OF SCOPE (DO NOT IMPLEMENT IN MVP v0.1)
- ❌ Animated sprites / moving character graphics (use static UI cards + CSS shake/flash).
- ❌ Equipment, Blacksmith, or Inventory systems (Backlog v1.1).
- ❌ Hardcore Mode deadline/full-reset logic or daily food/upkeep costs (Backlog v1.1 — ONLY keep `mode: 'NORMAL' | 'HARDCORE'` in `GameState`, locked to `'NORMAL'`).
- ❌ Forbidden Summon / Rift Altar / procedural trait generator (Backlog v1.1 — ONLY use `TraitDefinition` with `modifiers: TraitModifier[]` and keep optional `proceduralTraits` map in `GameState`).
- ❌ Backend server, authentication, or online leaderboard (Backlog v2.0).
- ❌ Long story cutscenes / visual novel scenes (Backlog v1.2).

---

## 2. Folder Structure

```text
masters-spire/
├── src/
│   ├── data/
│   │   ├── archetypes.ts      # 15 Hero Archetypes (Base Stats Lv.1)
│   │   ├── traits.ts          # 6 MVP Traits using TraitDefinition (modifiers[])
│   │   ├── floors.ts          # 10 Tower Floors & enemy wave definitions
│   │   └── dialogues.ts       # Reactive dialogue JSON templates by Trigger + Trait
│   ├── engine/                # PURE TypeScript (ZERO React imports)
│   │   ├── stats.ts           # computeHeroStats, expToNextLevel, floorExpPerHero, enemyScaling
│   │   ├── combatEngine.ts    # Action gauge, damage, aggro, CP regen, Master commands, boss AI
│   │   ├── gachaEngine.ts     # RNG rarity, pity, slot guards, Trait conflict filter, Emergency Recruit
│   │   ├── synthesis.ts       # EXP transfer, stat bonus cap, ratio Star Promotion, morale penalty
│   │   └── dialogueEngine.ts  # Template string resolver ({hero}, {ally}, {enemy}, {floor})
│   ├── store/
│   │   └── useGameStore.ts    # Zustand store + localStorage persist (includes activeCombatState)
│   ├── components/            # HeroCard, CombatLogDrawer, CommandDock, ConfirmModal
│   ├── screens/               # Lobby, RosterSynthesis, CombatArena, FallenHall
│   └── utils/                 # SaveCodec (Base64 + Zod validation), SoundManager (Howler)
└── scripts/
    └── autoBalance.ts         # 1000x run CLI simulation script for Floor 1–10 balancing
```

---

## 3. Canonical TypeScript Schemas (`v1.5.0`)

```ts
export type Role = 'TANK' | 'WARRIOR' | 'RANGER' | 'MAGE' | 'HEALER';
export type Rarity = 1 | 2 | 3 | 4;

// Mutually exclusive trait pairs enforced in gachaEngine.ts (also forbid duplicate trait1 === trait2)
export const TRAIT_CONFLICTS: [string, string][] = [
  ['Penakut', 'Nekat'],
  ['Loyal', 'Egois'],
  ['Loyal', 'Penakut'],
];

export interface TraitModifier {
  trigger: 'PASSIVE' | 'ON_LOW_HP' | 'ON_ALLY_DIED' | 'ON_KILL' | 'ON_FATAL_HIT' | 'ON_SYNTHESIS';
  stat?: 'ATK' | 'DEF' | 'EXP' | 'MORALE_LOSS';
  mult?: number;           // e.g. Nekat: [{PASSIVE, ATK, 1.20}, {PASSIVE, DEF, 0.85}]
  special?: string;        // e.g. 'IGNORE_SYNTH_PENALTY', 'SURVIVE_1HP_25PCT', 'DISOBEY_15PCT_LOW_MORALE'
}

export interface TraitDefinition {
  id: string;
  name: string;
  modifiers: TraitModifier[];
  isProcedural?: boolean;  // Future-proof Backlog v1.1
}

export interface Hero {
  id: string;
  archetypeId: string;
  name: string;
  rarity: Rarity;
  role: Role;
  level: number;
  exp: number;             // Current level bar EXP
  currentHp: number;       // MaxHP/ATK/DEF/SPD always derived from computeHeroStats()
  synthBonusCount: number; // Max 10
  synthBonusHp: number;
  synthBonusAtk: number;
  morale: number;          // 0–100 (default on recruit: 75)
  traits: string[];        // 1–2 Trait IDs (no duplicates, no TRAIT_CONFLICTS)
  isAnomaly?: boolean;     // Future-proof Backlog v1.1
  status: 'ALIVE' | 'DEAD' | 'SYNTHESIZED';
  killCount: number;
  deathInfo?: { floor: number; killedBy: string; day: number };
}

export interface ActiveCombatState {
  // Persisted to localStorage on floor entry AND after EVERY action (prevents F5 reset)
  floor: number;
  isFirstClear: boolean;
  allyActionCount: number;            // Basis for CP regen (8), CD (4), & buff duration (8)
  cp: number;                         // 0–3
  commandCooldownActionsLeft: number; // Does NOT block Perintah Mundur (0 CP)
  focusTargetEnemyId: string | null;
  focusActionsLeft: number;           // Auto-reset to 0 if focusTargetEnemyId dies early
  defendActionsLeft: number;
  units: CombatUnitSnapshot[];        // gauge, hp, poison/stun timers, tabahUsed flag
  logs: CombatLogEntry[];             // Keep last 30 entries
}

export interface GameState {
  version: string;                    // '1.5.0'
  mode: 'NORMAL' | 'HARDCORE';        // Locked to 'NORMAL' in MVP
  dayCount: number;                   // Run Efficiency Score (starts at 1)
  resources: { gold: number; gems: number; pityCounter: number };
  highestFloorCleared: number;        // 0–10 (determines First Clear vs Re-run)
  dormFreeVoucher: boolean;           // Set true on First Clear Floor 5
  activeRoster: Hero[];               // Max 20 alive heroes
  partyIds: string[];                 // Max 4 hero IDs
  fallenRoster: Hero[];               // Hall of the Fallen archive
  activeCombatState: ActiveCombatState | null;
  proceduralTraits?: Record<string, TraitDefinition>; // Backlog v1.1 save-safe map
  settings: { combatSpeed: 1 | 2; soundEnabled: boolean };
}

export const INITIAL_GAME_STATE: GameState = {
  version: '1.5.0',
  mode: 'NORMAL',
  dayCount: 1,
  resources: { gold: 150, gems: 450, pityCounter: 0 }, // Enough for 1x 5x Summon
  highestFloorCleared: 0,
  dormFreeVoucher: false,
  activeRoster: [],
  partyIds: [],
  fallenRoster: [],
  activeCombatState: null,
  proceduralTraits: {},
  settings: { combatSpeed: 1, soundEnabled: true },
};
```

---

## 4. Core Progression, Stat Growth & Synthesis Formulas

```ts
export const STAR_MULT: Record<Rarity, number> = { 1: 1.00, 2: 1.25, 3: 1.55, 4: 1.90 };
export const MAX_LEVEL: Record<Rarity, number> = { 1: 10, 2: 15, 3: 20, 4: 25 };

// 1. EXP needed to advance from `lv` to `lv + 1`
export const expToNextLevel = (lv: number): number => Math.floor(100 * Math.pow(lv, 1.35));

// 2. Dungeon Floor EXP reward (given IN FULL to EACH surviving hero, NOT split by 4)
export const floorExpPerHero = (floor: number, isFirstClear: boolean): number => {
  const base = Math.floor(90 * Math.pow(floor, 1.45));
  return isFirstClear ? base : Math.floor(base * 0.50);
};

// 3. Hero Computed Stats (Anti-Double-Scaling via ratio STAR_MULT[rarity] / STAR_MULT[baseRarity])
export function computeHeroStats(hero: Hero, arch: Archetype) {
  const promoteRatio = STAR_MULT[hero.rarity] / STAR_MULT[arch.baseRarity];
  const lvOffset = hero.level - 1;
  return {
    maxHp: Math.round(arch.baseHp * promoteRatio * (1 + 0.12 * lvOffset)) + hero.synthBonusHp,
    atk:   Math.round(arch.baseAtk * promoteRatio * (1 + 0.10 * lvOffset)) + hero.synthBonusAtk,
    def:   Math.round(arch.baseDef * promoteRatio * (1 + 0.10 * lvOffset)),
    spd:   arch.baseSpd + Math.floor(lvOffset / 3) + (hero.rarity === 4 ? 1 : 0),
  };
}

// 4. Synthesis EXP Transfer (Base Sacrifice EXP guarantees Lv.1 fodder is never 0 EXP)
export function totalCumulativeExp(level: number, currentExp: number): number {
  let total = currentExp;
  for (let lv = 1; lv < level; lv++) total += expToNextLevel(lv);
  return total;
}
export const synthesisTransferExp = (tumbal: Hero): number =>
  (50 * tumbal.rarity) + Math.floor(0.60 * totalCumulativeExp(tumbal.level, tumbal.exp));
```

---

## 5. Heroes, Traits & Morale Rules

### 5.1 Rarity Drop Rates & Trait Slots
- **1★ Common:** 70% drop | Max Lv 10 | 1 Trait
- **2★ Rare:** 25% drop | Max Lv 15 | 1–2 Traits
- **3★ Epic:** 5% drop | Max Lv 20 | 2 Traits
- **4★ Mythic (Promote Only):** 0% drop | Max Lv 25 | 2 Traits + `+1 SPD`
- **Pity:** Guaranteed `2★+` every 10 pulls.

### 5.2 15 Hero Archetypes (`src/data/archetypes.ts`, Base Stats at Base Rarity Lv.1)

| # | Archetype | Role | Base | HP | ATK | DEF | SPD | Passive |
| :-: | :--- | :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| 1 | Militia Guard | TANK | 1★ | 120 | 12 | 12 | 8 | +10% Aggro Weight (60 → 66) |
| 2 | Iron Vanguard | TANK | 2★ | 165 | 16 | 18 | 9 | Reduce incoming DMG by 20% |
| 3 | Aegis Paladin | TANK | 3★ | 215 | 22 | 24 | 10 | Every 3 own actions: self-heal 12% Max HP |
| 4 | Footman | WARRIOR | 1★ | 95 | 18 | 8 | 11 | Balanced attack, no penalty |
| 5 | Rusty Berserker | WARRIOR | 1★ | 90 | 22 | 5 | 12 | +15% ATK when HP < 50% |
| 6 | Mercenary Blade | WARRIOR | 2★ | 125 | 26 | 11 | 13 | +10% Crit Chance |
| 7 | Crimson Knight | WARRIOR | 3★ | 160 | 35 | 15 | 14 | Lifesteal 15% of DMG dealt |
| 8 | Slinger | RANGER | 1★ | 68 | 20 | 5 | 14 | High early SPD |
| 9 | Novice Pyromancer | MAGE | 1★ | 65 | 23 | 4 | 13 | Ignore 15% target DEF |
| 10 | Shadow Archer | RANGER | 2★ | 85 | 31 | 7 | 17 | +20% DMG to enemies with HP < 40% |
| 11 | Frost Weaver | MAGE | 2★ | 82 | 29 | 6 | 15 | 25% chance to reduce target SPD 20% (2 target actions) |
| 12 | Arcane Sovereign | MAGE | 3★ | 105 | 44 | 9 | 16 | Hits 2 random enemies (75% ATK each) |
| 13 | Field Medic | HEALER | 1★ | 78 | 11 | 6 | 11 | Heal = 1.6x ATK |
| 14 | Cleric of Dawn | HEALER | 2★ | 102 | 16 | 9 | 12 | Heal = 1.8x ATK + restore +3 target Morale |
| 15 | Saintess of Ash | HEALER | 3★ | 130 | 22 | 12 | 14 | Heal 2 lowest-%HP allies simultaneously (1.5x ATK) |

### 5.3 6 MVP Traits (`src/data/traits.ts`)
- **Penakut:** `ON_LOW_HP (<40%)`: ATK ×0.85; all Morale losses ×1.5 (Synthesis `-8`, Ally died `-38`).
- **Nekat:** `PASSIVE`: ATK ×1.20 AND DEF ×0.85.
- **Loyal:** `ON_ALLY_DIED`: Morale loss ×0.5 (`-13`); `ON_SYNTHESIS`: Morale loss `0`; never disobeys.
- **Egois:** `ON_SYNTHESIS`: Morale loss `0`; 15% chance to ignore Fokus Serang / Bertahan when Morale `< 40`.
- **Jenius:** `PASSIVE`: +25% EXP from Combat and Training Ground.
- **Tabah:** `ON_FATAL_HIT`: 1x per expedition, 25% chance to survive at 1 HP.

### 5.4 Morale Zones (`0–100`, default `75`)
- **80–100 (Terinspirasi):** ATK +10%, Crit Chance +5%.
- **40–79 (Stabil):** No modifier.
- **15–39 (Goyah):** ATK -10%, DEF -10%.
- **0–14 (Panik):** ATK -20%, 20% chance to skip action.
- **Triggers:** Win floor `+10`, Dorm `+20`, Synthesis `-5/tumbal` (`-8` Penakut, `0` Loyal/Egois), Retreat `-15`, Ally died `-25` (`-38` Penakut, `-13` Loyal).

---

## 6. Lobby Facilities, Economy & `dayCount`

| Facility | Cost & Day | Rules & Edge Cases |
| :--- | :--- | :--- |
| **Summon Altar** | `100 Gem (1x)` / `450 Gem (5x)` \| `+0 Day` | Max 20 roster slots. Disable 1x if `freeSlots < 1`; disable 5x if `freeSlots < 5`. Pity 10x = min 2★. |
| **Emergency Recruit** | `Free` \| `+5 Days` | Auto-enabled ONLY when `activeRoster.length === 0 && gems < 100`. Grants **3x 1★ Lv.1 heroes** (`1 TANK + 1 WARRIOR + 1 random RANGER/MAGE/HEALER`). |
| **Training Ground** | `50 Gold × Hero.level` \| `+1 Day` | Instant `+40%` of `expToNextLevel(hero.level)` safely (no death risk). |
| **Synthesis Chamber** | `80 Gold × MainHero.rarity` \| `+0 Day` | Sacrifice 1–3 fodder (must not be in active party, 2-tap confirm). Transfers `synthesisTransferExp` + permanent `+2 HP & +1 ATK` per fodder star (max 10x). If main hero at `MAX_LEVEL` + 2 fodder of same star → Promote rarity (+1★). Triggers `-5 Morale/tumbal` across `activeRoster`. |
| **Dorm / Rest Quarters** | `50 Gold flat + (30 Gold × count(HP < MaxHP))` \| `+0 Day` | Restores 100% HP & `+20 Morale` to all `activeRoster`. Max 170 Gold when 4 party members injured. Disable button if all heroes are 100% HP & 100 Morale. Free 1x via `dormFreeVoucher` after Floor 5 First Clear. |

- **`dayCount` (Run Efficiency Score):** Expedition (First Clear or Re-run) `+1`, Training `+1`, Emergency Recruit `+5`, Dorm/Summon/Synthesis `+0`. Rank at Floor 10 clear: `S ≤ 25`, `A ≤ 35`, `B ≤ 50`, `C > 50`.

---

## 7. Combat Engine (`combatEngine.ts`) & 10 Tower Floors

### 7.1 Deterministic Action-Gauge Loop
- Every tick: `unit.gauge += unit.spd`. Highest `unit.gauge >= 100` acts, then `unit.gauge -= 100`.
- **Tie-breaker:** Higher `SPD` → Ally beats Enemy → lower party/enemy slot index.
- **Action Counter:** Normal Ally action increments `allyActionCount += 1`. Skipped action (Stun or Panik) still subtracts `gauge -= 100` but does **NOT** increment `allyActionCount`.

### 7.2 Damage & Targeting
- `effectiveAtk = attacker.atk * moraleAtkMod * traitAtkMod * skillMult`
- `effectiveDef = defender.def * moraleDefMod * (defendActionsLeft > 0 ? 1.40 : 1.0)`
- `rawDamage = Math.max(1, Math.floor(effectiveAtk - effectiveDef * 0.65))`
- `finalDamage = Math.round(rawDamage * randomFloat(0.92, 1.08) * (isCrit ? 1.5 : 1.0))` where base crit = `0.08 + bonusCritChance`.
- **Enemy Aggro Weights:** `TANK = 60` (`Militia Guard = 66`), `WARRIOR = 25`, `RANGER/MAGE = 10`, `HEALER = 10`.
- **Ally AI:** Tank hits frontline; Warrior hits highest-%HP/frontline; Ranger/Mage hits lowest absolute HP; Healer heals lowest-%HP living ally if any `< 75% HP`, else attacks weakest enemy.

### 7.3 Master Commands (3 CP Cap)
- Start each floor with `3 CP` (cap `3`). Regen `+1 CP` when `allyActionCount % 8 === 0` OR on enemy kill (`+1 CP`).
- Cooldown between commands = `4` ally actions (**EXCEPT Perintah Mundur which is immune to cooldown**).
- **Fokus Serang (`1 CP`):** All allies target chosen enemy for `8` ally actions. Auto-resets (`focusActionsLeft = 0`) if target dies early. **Healer exception:** Healer still prioritizes healing if any ally `< 75% HP`.
- **Formasi Bertahan (`1 CP`):** Party DEF `+40%` for `8` ally actions.
- **Lempar Potion (`2 CP`):** Instant heal `+35% Max HP` to 1 living hero.
- **Perintah Mundur (`0 CP`, immune to CD, 2-tap confirm):** Exit with 0 rewards. 25% chance 1 random living hero takes Ambush (`-45% Max HP`; if `HP <= 0` → **PERMADEATH**). Survivors take `-15 Morale`.
- **Permadeath Rule:** `currentHp <= 0` → immediate `DEAD`, cannot be healed/revived, permanently moved to `fallenRoster` on combat end.

### 7.4 10 Tower Floors & Enemy Scaling
- **Re-run Cap:** Re-running a cleared floor yields `30% Gold`, `0 Gem`, `50% EXP/hero`, and still increments `dayCount + 1`.
- **Baseline Enemy Scaling (`N = 1..10`):** `scale(N) = 1 + 0.24 * (N - 1)`
  - Minion Melee: `HP = 65*scale, ATK = 14*scale, DEF = 6*scale, SPD = 9 + Math.floor(N/2)`
  - Minion Ranged: `HP = 45*scale, ATK = 18*scale, DEF = 4*scale, SPD = 12 + Math.floor(N/2)`
  - Boss (F5/F10): `HP = 260*scale, ATK = 24*scale, DEF = 11*scale, SPD = 11 + Math.floor(N/3)`

| Floor | Area | Enemies | Rec Lv | First Clear (G / Gem / EXP per Hero) | Special Mechanic |
| :-: | :--- | :--- | :-: | :--- | :--- |
| F1 | Gerbang Batu Berlumut | 2x Slime, 1x Goblin Scout | 1–2 | 120 G / 100 Gem / 90 EXP | Natural tutorial |
| F2 | Koridor Tulang | 2x Skeleton Warrior, 1x Goblin Archer | 3–4 | 160 G / 100 Gem / 245 EXP | Introduces backline Archer |
| F3 | Sarang Kelelawar Besi | 3x Dire Bat, 1x Orc Brute | 5–6 | 210 G / 120 Gem / 442 EXP | High SPD; tests Tank Aggro |
| F4 | Ruang Kultus Gelap | 2x Cultist Mage, 2x Skeleton Guard | 7–8 | 270 G / 130 Gem / 671 EXP | High magic DMG; tests Healer |
| F5 | Menara Penjaga (MINI-BOSS) | 1x Iron Sentinel [BOSS], 2x Archer | 9–10 | 450 G / 250 Gem / 928 EXP | Every 3 boss actions: Crushing Slam (1.6x ATK + Stun 1 target action) |
| F6 | Rawa Racun Abadi | 2x Venom Stalker, 2x Mire Golem | 11–12 | 350 G / 150 Gem / 1,209 EXP | Poison: -5% Max HP at start of target action (2 actions) |
| F7 | Barak Ksatria Gugur | 3x Fallen Knight, 1x Dark Cleric | 13–14 | 420 G / 160 Gem / 1,512 EXP | Enemy Healer; tests Fokus Serang |
| F8 | Perpustakaan Terlarang | 2x Gargoyle, 2x Void Caster | 15–16 | 500 G / 180 Gem / 1,835 EXP | Void Caster hits 2 allies (70% ATK AoE) |
| F9 | Jembatan Darah | 2x Blood Berserker, 2x Executioner | 17–18 | 600 G / 200 Gem / 2,177 EXP | High burst DMG; tests Bertahan & Potion |
| F10 | Takhta Sang Warden (BOSS) | 1x Abyssal Warden [BOSS], 2x Shade | 19–20 | 1000 G / 500 Gem / 2,536 EXP | Phase 2 (<50% HP): ATK +25% & AoE Dark Pulse every 3 boss actions |

---

## 8. UI/UX & Reactive Dialogue Spec

- **Palette:** Background `#0B0F19` / `#1B2230` (Obsidian Dark), Danger/Permadeath `#A61C3C` (Crimson), Master/CP/3★ `#C59B27` (Muted Gold), Heal/Victory `#22C55E` (Emerald).
- **Desktop (`1280px+`):** 3-column Combat Arena (Left: 4 Party Cards | Center: Live Combat Log + Reactive Dialogue Box | Right: Enemy Wave) with Master Command Bar docked at bottom.
- **Mobile (`360px–430px`):** Zero-scroll `100dvh` single screen (Top: Action Queue & Enemies | Middle: 2×2 Party Grid + 1-line Dialogue Banner | Bottom: Thumb-zone 2×2 Command Dock, min `44px` buttons). Full Combat Log opens via Bottom Sheet Drawer `[LOG]`.
- **Safety Modals:** Mandatory 2-tap confirmation modal on **Perintah Mundur** and **Synthesis**.
- **Reactive Dialogues (`dialogueEngine.ts`):** Template strings (`{hero}`, `{ally}`, `{enemy}`, `{floor}`) triggered on `ON_ENTER_FLOOR`, `ON_LOW_HP (<30%)`, `ON_ALLY_DIED`, `ON_SYNTHESIS_SACRIFICE`, `ON_VICTORY`.

---

## 9. Sprint 1 Verification Checklist (Mandatory Vitest Unit Tests)

Before building React UI screens, implement `src/data/*`, `src/engine/stats.ts`, `src/engine/gachaEngine.ts`, and `src/engine/combatEngine.ts`, and verify all 5 assertions pass via `npx vitest run`:
1. **Anti-Double-Scaling Promote:** Promoting a 3★ hero to 4★ scales base stats by `1.90 / 1.55 ≈ 1.226x` (not raw `1.90x`).
2. **Deterministic CP Regen:** CP regenerates strictly on `allyActionCount % 8 === 0` and on enemy kill (capped at 3); skipped Stun/Panik turns do NOT increment `allyActionCount`.
3. **Strict Permadeath:** Any hero reaching `currentHp <= 0` immediately becomes `DEAD` and cannot be healed by Healer or Potion.
4. **Command Edge Cases:** `Perintah Mundur (0 CP)` executes even when `commandCooldownActionsLeft > 0`; `Fokus Serang` resets when target dies and does NOT stop Healer from healing allies `< 75% HP`.
5. **Gacha & Economy Guards:** 2-Trait rolls never duplicate or violate `TRAIT_CONFLICTS`; Emergency Recruit grants 3x 1★ heroes (`+5 Days`) only when `activeRoster.length === 0 && gems < 100`; Dorm costs `50 + 30 * injuredCount` and disables when all heroes are 100% HP & 100 Morale.
