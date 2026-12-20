import { memo } from 'react';
import { BlockId } from '../../game/blocks';
import { tItemName } from '../../game/i18n';

export const STAT_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function getRuSlotName(slot: { id: BlockId; customName?: string } | null | undefined): string {
  if (!slot) return '';
  if (slot.customName && slot.customName.trim().length > 0) return slot.customName.trim();
  return tItemName(slot.id);
}

/**
 * Crisp 9×9 pixel-art Minecraft Java Edition 1.21.2 heart icon.
 */
export const HeartIcon = memo(function HeartIcon({ state }: { state: 'full' | 'half' | 'empty' }) {
  return (
    <svg
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      className="w-[13px] h-[13px] sm:w-[17px] sm:h-[17px] shrink-0"
      aria-hidden="true"
    >
      {/* Black outer outline */}
      <path d="M2 0h2v1h1V0h2v1h1v1h1v3H8v1H7v1H6v1H5v1H4V8H3V7H2V6H1V5H0V2h1V1h1V0z" fill="#000000" />
      {/* Empty inner heart */}
      <path d="M2 1h2v1h1V1h2v1h1v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2h1V1z" fill="#2d1d1d" />
      {state === 'full' && (
        <>
          <path d="M2 1h2v1h1V1h2v1h1v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2h1V1z" fill="#ff1313" />
          <path d="M1 4h1v1h1v1h1v1h1v1H4V7H3V6H2V5H1V4zm6 0h1v1H7v1H6v1H5V6h1V5h1V4z" fill="#bb1313" />
          <rect x="2" y="2" width="1" height="1" fill="#ff9e9e" />
          <rect x="1" y="2" width="1" height="1" fill="#e52222" />
        </>
      )}
      {state === 'half' && (
        <>
          <path d="M2 1h2v1h1v5H4V6H3V5H2V4H1V2h1V1z" fill="#ff1313" />
          <path d="M4 6h1v2H4V6zM1 4h1v1h1v1h1v1H3V6H2V5H1V4z" fill="#bb1313" />
          <rect x="2" y="2" width="1" height="1" fill="#ff9e9e" />
        </>
      )}
    </svg>
  );
});

/**
 * Crisp 9×9 pixel-art Minecraft Java Edition 1.21.2 hunger drumstick icon.
 */
export const HungerIcon = memo(function HungerIcon({ state }: { state: 'full' | 'half' | 'empty' }) {
  return (
    <svg
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      className="w-[13px] h-[13px] sm:w-[17px] sm:h-[17px] shrink-0"
      aria-hidden="true"
    >
      {/* Black outline */}
      <path d="M4 0h3v1h1v1h1v2H8v1H7v1H6v1H4v1H3v1H1V8H0V6h1V5h1V4h1V2h1V0z" fill="#000000" />
      {/* Empty shank cavity */}
      <path d="M4 1h3v1h1v2H7v1H6v1H4V5H3V2h1V1z" fill="#3a2c22" />
      {state !== 'empty' && (
        <>
          <path
            d={
              state === 'full'
                ? 'M4 1h3v1h1v2H7v1H6v1H4V5H3V2h1V1z'
                : 'M4 1h2v4H4V4H3V2h1V1z'
            }
            fill="#b86b35"
          />
          <rect x="5" y="2" width="1" height="1" fill="#e5a66e" />
          <path
            d={state === 'full' ? 'M4 5h2v1H4V5zm2-1h1v1H6V4z' : 'M4 4h1v1H4V4z'}
            fill="#7a421e"
          />
          <rect x="1" y="6" width="2" height="2" fill="#e8e1cc" />
          <rect x="2" y="5" width="1" height="1" fill="#c9bfa6" />
        </>
      )}
    </svg>
  );
});

/**
 * Crisp 9×9 pixel-art Minecraft Java Edition 1.21.2 oxygen bubble icon.
 */
export const BubbleIcon = memo(function BubbleIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      className="w-[13px] h-[13px] sm:w-[16px] sm:h-[16px] shrink-0"
      aria-hidden="true"
    >
      {filled ? (
        <>
          <path d="M2 0h5v1h1v1h1v5H8v1H7v1H2V8H1V7H0V2h1V1h1V0z" fill="#0d2f4d" />
          <path d="M2 1h5v1h1v5H7v1H2V7H1V2h1V1z" fill="#2c7ec9" />
          <path d="M2 2h4v1H2V2zm0 1h1v3H2V3z" fill="#5ab2f5" />
          <rect x="2" y="2" width="2" height="1" fill="#d9f1ff" />
          <rect x="2" y="3" width="1" height="1" fill="#d9f1ff" />
        </>
      ) : (
        <path
          d="M2 0h2v1H2V0zm3 0h2v1H5V0zM1 1h1v1H1V1zm6 0h1v1H7V1zM0 2h1v2H0V2zm8 0h1v2H8V2zM0 5h1v2H0V5zm8 0h1v2H8V5zM1 7h1v1H1V7zm6 0h1v1H7V7zM2 8h2v1H2V8zm3 0h2v1H5V8z"
          fill="#4da6e8"
          opacity="0.7"
        />
      )}
    </svg>
  );
});

/**
 * Crisp 9×9 pixel-art Minecraft Java Edition 1.21.2 armor chestplate icon.
 */
export const ArmorIcon = memo(function ArmorIcon({
  state,
  reinforced,
}: {
  state: 'full' | 'half' | 'empty';
  reinforced: boolean;
}) {
  const fillMain = reinforced ? '#6fd4cb' : '#c6c6c6';
  const fillHi = reinforced ? '#d9fffb' : '#ffffff';
  const fillShade = reinforced ? '#2e8079' : '#6e6e6e';

  return (
    <svg
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      className="w-[13px] h-[13px] sm:w-[17px] sm:h-[17px] shrink-0"
      aria-hidden="true"
    >
      <path d="M0 0h3v1h3V0h3v4H8v4H7v1H2V8H1V4H0V0z" fill="#000000" />
      <path d="M1 1h1v1h5V1h1v2H7v5H2V3H1V1z" fill="#3a3a3a" />
      {state === 'full' && (
        <>
          <path d="M1 1h1v1h5V1h1v2H7v5H2V3H1V1z" fill={fillMain} />
          <rect x="2" y="2" width="2" height="1" fill={fillHi} />
          <rect x="1" y="1" width="1" height="2" fill={fillHi} />
          <path d="M6 3h1v5H6V3zM2 7h5v1H2V7z" fill={fillShade} />
        </>
      )}
      {state === 'half' && (
        <>
          <path d="M4 2h3V1h1v2H7v5H4V2z" fill={fillMain} />
          <rect x="7" y="1" width="1" height="2" fill={fillHi} />
          <path d="M6 3h1v5H6V3zM4 7h3v1H4V7z" fill={fillShade} />
        </>
      )}
    </svg>
  );
});
