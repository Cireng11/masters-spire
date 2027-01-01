import type { ExpeditionEventId } from '../types';
import type { ExpeditionZone } from './expeditions';

export const ENCOUNTER_PROBABILITIES = {
  COMBAT: 0.38,
  NORMAL_EVENTS: 0.54, // 6 events * 0.09
  HIDDEN_BOSS: 0.03,
  HIDDEN_MIMIC: 0.03,
  HIDDEN_NPC: 0.02,
} as const;

export const NORMAL_EXPEDITION_EVENT_IDS: ExpeditionEventId[] = [
  'LOCKED_CHEST',
  'SHADOW_MERCHANT',
  'ABANDONED_CAMP',
  'BLOOD_ALTAR',
  'FALLEN_ADVENTURER',
  'TOXIC_COLLAPSE',
];

export interface ExpeditionEventOptionMeta {
  label: string;
  detail: string;
}

export interface ExpeditionEventDefinition {
  eventId: ExpeditionEventId;
  isAnomaly: boolean;
  badge: string;
  title: string;
  description: string;
  portraitSlug?: string;
  getOptions: (zone: ExpeditionZone) => {
    A: ExpeditionEventOptionMeta;
    B: ExpeditionEventOptionMeta;
  };
}

export const EXPEDITION_EVENT_DEFINITIONS: Record<
  ExpeditionEventId,
  ExpeditionEventDefinition
> = {
  LOCKED_CHEST: {
    eventId: 'LOCKED_CHEST',
    isAnomaly: false,
    badge: 'EVENT RERUNTUHAN',
    title: 'Peti Besi Terkunci',
    description:
      'Di balik reruntuhan pilar, party menemukan peti besi berat dengan gembok berkarat. Terdengar klik mekanisme halus di dalamnya.',
    getOptions: (zone) => ({
      A: {
        label: 'Bongkar Paksa',
        detail: `50% Equipment Tier ${zone.dropTier} atau Gem + 1 Potion • 50% Jebakan (-25% Max HP 1–2 hero, -10 Morale)`,
      },
      B: {
        label: 'Tinggalkan',
        detail: 'Aman • Sedikit EXP & +5 Morale seluruh party',
      },
    }),
  },

  SHADOW_MERCHANT: {
    eventId: 'SHADOW_MERCHANT',
    isAnomaly: false,
    badge: 'EVENT RERUNTUHAN',
    title: 'Pedagang Bayangan',
    description:
      'Sosok berjubah lusuh menawarkan peti misteri di tengah kabut reruntuhan. Tatapannya tajam menimbang kantong emas Master.',
    getOptions: (zone) => ({
      A: {
        label: `Beli Peti Misteri (${zone.merchantCost} Gold)`,
        detail: `65% Equipment Tier ${zone.dropTier} • 35% Peti Palsu (Gold hilang, -5 Morale)`,
      },
      B: {
        label: 'Tukar Info',
        detail: 'Gratis • Sedikit Gold & EXP dari pemetaan rute aman',
      },
    }),
  },

  ABANDONED_CAMP: {
    eventId: 'ABANDONED_CAMP',
    isAnomaly: false,
    badge: 'EVENT RERUNTUHAN',
    title: 'Perkemahan Terbengkalai',
    description:
      'Bekas perkemahan ekspedisi lama masih menyisakan api unggun hangat dan ransel perbekalan yang belum tersentuh.',
    getOptions: () => ({
      A: {
        label: 'Istirahat Sejenak',
        detail: 'Pulihkan +30% Max HP & +10 Morale seluruh party',
      },
      B: {
        label: 'Geledah Perkemahan',
        detail: '50% Gem + Gold + 1–2 Potion • 50% Penyergapan Monster (Combat)',
      },
    }),
  },

  BLOOD_ALTAR: {
    eventId: 'BLOOD_ALTAR',
    isAnomaly: false,
    badge: 'EVENT RERUNTUHAN',
    title: 'Altar Darah Reruntuhan',
    description:
      'Sebuah altar batu berukir rune kuno berdenyut merah. Energi tempur meluap dari permukaannya, menuntut pengorbanan darah.',
    getOptions: () => ({
      A: {
        label: 'Persembahkan Darah',
        detail: 'Semua hero -20% Max HP (min 1 HP) → Pasti EXP besar + 45% peluang Gem',
      },
      B: {
        label: 'Lewati Altar',
        detail: 'Aman • +5 Morale seluruh party',
      },
    }),
  },

  FALLEN_ADVENTURER: {
    eventId: 'FALLEN_ADVENTURER',
    isAnomaly: false,
    badge: 'EVENT RERUNTUHAN',
    title: 'Jasad Petualang Gugur',
    description:
      'Party menemukan jasad seorang petualang terdahulu yang masih menggenggam perlengkapannya erat-erat di sudut lorong gelap.',
    getOptions: (zone) => ({
      A: {
        label: 'Geledah Perlengkapan',
        detail: `40% Equipment Tier ${zone.dropTier} • 30% Gold + EXP • 30% Penyergapan Monster`,
      },
      B: {
        label: 'Kuburkan dengan Layak',
        detail: 'Penghormatan • +12 Morale seluruh party + sedikit EXP',
      },
    }),
  },

  TOXIC_COLLAPSE: {
    eventId: 'TOXIC_COLLAPSE',
    isAnomaly: false,
    badge: 'BAHAYA RERUNTUHAN',
    title: 'Runtuhan & Kabut Beracun',
    description:
      'Langit-langit reruntuhan runtuh mendadak dan melepaskan kabut beracun! Party langsung terluka, namun celah baru menampakkan sarang monster berisi jarahan melimpah.',
    getOptions: () => ({
      A: {
        label: 'Paksa Masuk ke Sarang',
        detail: 'Masuk Combat dengan HP tersisa • Bonus +15% peluang drop Equipment & Gem!',
      },
      B: {
        label: 'Mundur ke Permukaan',
        detail: 'Pulang tangan kosong tanpa pertarungan tambahan',
      },
    }),
  },

  HIDDEN_RIFT_SOVEREIGN: {
    eventId: 'HIDDEN_RIFT_SOVEREIGN',
    isAnomaly: true,
    badge: '⚡ ANOMALI TERDETEKSI!',
    title: 'Rift Sovereign — Penguasa Celah',
    description:
      'Retakan dimensi terbuka lebar! Sesosok entitas bermahkota retakan ruang muncul dengan aura mematikan (1.35× skala zona + serangan Telegraph). Mengalahkannya menjamin 100% Tier 4 Relic Equipment!',
    portraitSlug: 'rift_sovereign',
    getOptions: () => ({
      A: {
        label: 'Tantang Rift Sovereign',
        detail:
          'Boss Fight (Permadeath aktif) • Menang: 100% Tier 4 Relic + 120–200 Gems + EXP besar!',
      },
      B: {
        label: 'Lari Menyelamatkan Diri',
        detail: 'Mundur aman tanpa luka • -5 Morale seluruh party',
      },
    }),
  },

  HIDDEN_WANDERING_FORGEMASTER: {
    eventId: 'HIDDEN_WANDERING_FORGEMASTER',
    isAnomaly: true,
    badge: '⚡ PERTEMUAN LEGENDARIS!',
    title: 'Wandering Forgemaster',
    description:
      'Di balik kabut keemasan, sang Penempa Pengelana menyalakan tungku kuno. Ia tersenyum dan menawarkan satu jasa legendaris gratis kepada party Master.',
    portraitSlug: 'wandering_forgemaster',
    getOptions: () => ({
      A: {
        label: 'Tempa Equipment Party ([Tempered])',
        detail:
          'Upgrade permanen +35% semua bonus stat pada 1 Equipment terbaik yang belum ditempa',
      },
      B: {
        label: 'Berkah Sang Penempa',
        detail: 'Pulihkan 100% HP & 100% Morale seluruh party + 100 Gems gratis',
      },
    }),
  },
};
