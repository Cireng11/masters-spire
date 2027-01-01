import { useEffect, useState } from 'react';
import { Crosshair, HeartPulse, Shield, Sparkles, Sword } from 'lucide-react';
import type { Gender, Rarity, Role } from '../types';

export type HeroPortraitSize = 'xs' | 'sm' | 'md' | 'lg';

export interface HeroPortraitTarget {
  archetypeId: string;
  gender?: Gender;
  role: Role;
  rarity?: Rarity;
  name?: string;
}

interface HeroPortraitProps {
  hero: HeroPortraitTarget;
  size?: HeroPortraitSize;
  isDead?: boolean;
  morale?: number;
  className?: string;
}

const SIZE_CLASSES: Record<HeroPortraitSize, { box: string; icon: string }> = {
  xs: { box: 'h-7 w-7', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-9 w-9', icon: 'h-4 w-4' },
  md: { box: 'h-12 w-12', icon: 'h-5 w-5' },
  lg: { box: 'h-16 w-16', icon: 'h-7 w-7' },
};

function rarityBorderClass(rarity?: Rarity): string {
  if (rarity === 4) return 'border-amber-400/80';
  if (rarity === 3) return 'border-purple-500/75';
  if (rarity === 2) return 'border-sky-500/70';
  return 'border-slate-600/80';
}

function roleBadgeTone(role: Role): string {
  switch (role) {
    case 'TANK':
      return 'bg-sky-950/70 text-sky-300';
    case 'WARRIOR':
      return 'bg-rose-950/70 text-rose-300';
    case 'RANGER':
      return 'bg-emerald-950/70 text-emerald-300';
    case 'MAGE':
      return 'bg-purple-950/70 text-purple-300';
    case 'HEALER':
      return 'bg-amber-950/70 text-amber-300';
  }
}

function RoleIcon({ role, className }: { role: Role; className: string }) {
  switch (role) {
    case 'TANK':
      return <Shield className={className} />;
    case 'WARRIOR':
      return <Sword className={className} />;
    case 'RANGER':
      return <Crosshair className={className} />;
    case 'MAGE':
      return <Sparkles className={className} />;
    case 'HEALER':
      return <HeartPulse className={className} />;
  }
}

export function getHeroPortraitSrc(archetypeId: string, gender?: Gender): string {
  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const genderSlug = (gender ?? 'M').toLowerCase();
  return `${baseUrl}assets/heroes/${archetypeId}_${genderSlug}.webp`;
}

function moralePortraitClass(morale?: number, isDead?: boolean): string {
  if (isDead || morale === undefined) return '';
  if (morale >= 80) return 'ring-1 ring-amber-400/70 shadow-[0_0_10px_rgba(251,191,36,0.35)]';
  if (morale >= 40) return '';
  if (morale >= 15) return 'saturate-75';
  return 'saturate-50 brightness-90 animate-panic-jitter';
}

export function HeroPortrait({
  hero,
  size = 'md',
  isDead = false,
  morale,
  className = '',
}: HeroPortraitProps) {
  const src = getHeroPortraitSrc(hero.archetypeId, hero.gender);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const dims = SIZE_CLASSES[size];
  const borderClass = rarityBorderClass(hero.rarity);
  const deadClass = isDead ? 'grayscale opacity-65' : '';
  const moraleClass = moralePortraitClass(morale, isDead);

  return (
    <div
      className={`relative aspect-square shrink-0 overflow-hidden rounded-lg border bg-[#0B0F19] ${dims.box} ${borderClass} ${deadClass} ${moraleClass} ${className}`.trim()}
    >
      {!imgError ? (
        <img
          src={src}
          alt={hero.name ?? hero.archetypeId}
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full aspect-square object-cover rounded-lg"
        />
      ) : (
        <div
          aria-label={hero.name ? `${hero.name} (${hero.role})` : hero.role}
          className={`flex h-full w-full items-center justify-center ${roleBadgeTone(hero.role)}`}
        >
          <RoleIcon role={hero.role} className={dims.icon} />
        </div>
      )}
    </div>
  );
}
