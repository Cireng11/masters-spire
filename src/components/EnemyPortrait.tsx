import { useEffect, useState } from 'react';
import { Crown, Skull } from 'lucide-react';
import { getEnemyPortraitSrc } from '../utils/enemyPortrait';

export type EnemyPortraitSize = 'xs' | 'sm' | 'md' | 'lg';

export interface EnemyPortraitProps {
  name: string;
  isBoss?: boolean;
  isDead?: boolean;
  size?: EnemyPortraitSize;
  className?: string;
}

const SIZE_CLASSES: Record<EnemyPortraitSize, string> = {
  xs: 'h-7 w-7',
  sm: 'h-9 w-9',
  md: 'h-12 w-12',
  lg: 'h-16 w-16',
};

const BOSS_SIZE_CLASSES: Record<EnemyPortraitSize, string> = {
  xs: 'h-8 w-8',
  sm: 'h-10 w-10',
  md: 'h-14 w-14',
  lg: 'h-16 w-16',
};

export function EnemyPortrait({
  name,
  isBoss = false,
  isDead = false,
  size = 'md',
  className = '',
}: EnemyPortraitProps) {
  const src = getEnemyPortraitSrc(name);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const boxClass = isBoss ? BOSS_SIZE_CLASSES[size] : SIZE_CLASSES[size];
  const borderClass = isBoss
    ? 'border-[#C59B27] ring-1 ring-[#A61C3C]/80 shadow-[0_0_10px_rgba(166,28,60,0.45)]'
    : 'border-rose-500/45';
  const deadClass = isDead ? 'grayscale opacity-50' : '';

  return (
    <div
      className={`relative aspect-square shrink-0 overflow-hidden rounded-lg border bg-[#0B0F19] ${boxClass} ${borderClass} ${deadClass} ${className}`.trim()}
    >
      {!imgError ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full aspect-square object-cover rounded-lg shrink-0"
        />
      ) : (
        <div
          aria-label={isBoss ? `${name} (Boss)` : name}
          className={`flex h-full w-full items-center justify-center ${
            isBoss
              ? 'bg-gradient-to-br from-[#A61C3C]/70 via-[#24111D] to-[#C59B27]/35 text-[#F5D061]'
              : 'bg-rose-950/65 text-rose-300'
          }`}
        >
          {isBoss ? (
            <Crown className="h-[48%] w-[48%]" />
          ) : (
            <Skull className="h-[46%] w-[46%]" />
          )}
        </div>
      )}
    </div>
  );
}
