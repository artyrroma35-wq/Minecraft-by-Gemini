import { memo } from 'react';
import { BlockId } from '../../game/blocks';
import { inspectTargetBlock } from '../../game/blockInspector';
import { getEfficiencySpeedMultiplier } from '../../game/enchanting';
import { type HudSnapshot } from '../../engine/MinecraftEngine';
import { ItemIcon } from '../ItemIcon';

interface HudTopOverlaysProps {
  hud: HudSnapshot;
  lowHealthUrgency: number;
  blockInspectorVisible: boolean;
  coordsVisible: boolean;
}

/**
 * Full-screen atmospheric/combat vignettes plus top-center boss bar, raid banner,
 * target mob bar, and WAILA/Jade block inspector — styled in strict Minecraft Java 1.21.2 pixel aesthetics.
 */
export const HudTopOverlays = memo(function HudTopOverlays({
  hud,
  lowHealthUrgency,
  blockInspectorVisible,
  coordsVisible,
}: HudTopOverlaysProps) {
  const activeSlot = hud.inventory[hud.selectedSlot];
  const targetBlockInfo =
    blockInspectorVisible && hud.appState === 'playing' && hud.targetBlockId !== null
      ? inspectTargetBlock(
          hud.targetBlockId,
          activeSlot?.id ?? null,
          hud.mode === 'creative',
          getEfficiencySpeedMultiplier(activeSlot),
        )
      : null;

  return (
    <>
      {/* Spyglass Brass Telescope Vignette Overlay */}
      {hud.spyglassZooming && hud.appState === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none z-20 flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, transparent 34%, rgba(56, 38, 18, 0.85) 37.5%, rgba(16, 12, 8, 0.98) 41%, #050507 100%)',
          }}
          data-testid="spyglass-overlay"
        >
          <div
            className="rounded-full pointer-events-none"
            style={{
              width: 'min(74vh, 74vw)',
              height: 'min(74vh, 74vw)',
              border: '6px solid #a17034',
              boxShadow: 'inset 0 0 24px rgba(10, 18, 28, 0.55), 0 0 0 3px #422b10',
            }}
          />
          <span
            className="fixed bottom-24 left-1/2 -translate-x-1/2 px-2.5 py-0.5 font-pixel text-[11px] text-[#ffdf6b] mc-text-shadow"
            style={{ backgroundColor: 'rgba(18, 18, 18, 0.85)', border: '2px solid #000000' }}
          >
            Подзорная труба 4× · Отпустите ПКМ / Z
          </span>
        </div>
      )}

      {hud.underwater && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundColor: hud.conduitActive ? 'rgba(14, 116, 144, 0.22)' : 'rgba(20, 72, 138, 0.36)',
          }}
        />
      )}

      {hud.inLava && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundColor: 'rgba(234, 88, 12, 0.24)',
            boxShadow: 'inset 0 0 120px rgba(255, 92, 14, 0.78)',
          }}
        />
      )}

      {hud.portalOverlay > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundColor: `rgba(126, 34, 206, ${Math.min(0.62, hud.portalOverlay * 0.62)})`,
            boxShadow: `inset 0 0 140px rgba(192, 132, 252, ${Math.min(0.9, hud.portalOverlay)})`,
          }}
        />
      )}

      {hud.darknessPulse > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, rgba(2, 18, 26, ${hud.darknessPulse * 0.22}) 24%, rgba(2, 10, 16, ${Math.min(0.92, hud.darknessPulse * 0.88)}) 100%)`,
          }}
          data-testid="warden-darkness-overlay"
        />
      )}

      {hud.totemFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none z-20 flex items-center justify-center"
          style={{
            backgroundColor: `rgba(250, 204, 21, ${Math.min(0.32, hud.totemFlash * 0.28)})`,
            boxShadow: `inset 0 0 160px rgba(74, 222, 128, ${Math.min(0.7, hud.totemFlash * 0.65)})`,
            opacity: Math.min(1, hud.totemFlash),
          }}
          data-testid="totem-resurrect-overlay"
        >
          <div
            className="flex flex-col items-center gap-2"
            style={{
              transform: `scale(${0.75 + (1 - Math.min(1, hud.totemFlash)) * 0.7})`,
            }}
          >
            <ItemIcon id={BlockId.TotemOfUndying} size={96} showCount={false} />
            <span className="font-pixel text-sm sm:text-base text-[#fef08a] mc-text-shadow">
              Тотем бессмертия спас вас!
            </span>
          </div>
        </div>
      )}

      {hud.damageFlash > 0.01 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(210, 28, 28, ${Math.min(0.85, hud.damageFlash)})`,
          }}
        />
      )}

      {lowHealthUrgency > 0.01 && hud.appState === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none mc-low-hp-pulse"
          style={{
            boxShadow: `inset 0 0 130px rgba(185, 28, 28, ${0.28 + lowHealthUrgency * 0.42})`,
          }}
          data-testid="low-hp-vignette"
        />
      )}

      {/* Top-Center Classic Java 1.21.2 Notched Boss Bar */}
      {hud.activeBoss && hud.appState === 'playing' && (() => {
        const isWither = hud.activeBoss.name.includes('Иссушитель') || hud.activeBoss.name.includes('Wither');
        const isDragon = hud.activeBoss.name.includes('Дракон') || hud.activeBoss.name === 'Ender Dragon';
        const isWarden = hud.activeBoss.name.includes('Хранитель (Warden)') || hud.activeBoss.name.includes('Warden');
        const isGuardian = hud.activeBoss.name.includes('Страж') || hud.activeBoss.name.includes('Guardian');
        const witherArmored = isWither && Boolean(hud.activeBoss.armored);
        const titleColor = isWither
          ? witherArmored
            ? 'text-[#93c5fd]'
            : 'text-[#e0b8ff]'
          : isDragon
            ? 'text-[#f0a8f5]'
            : isWarden
              ? 'text-[#a8ccd0]'
              : isGuardian
                ? 'text-[#b5cfe3]'
                : 'text-[#f5b4b4]';
        const barFill = isWither
          ? witherArmored
            ? '#3b82f6'
            : '#a826cc'
          : isDragon
            ? '#c42bc4'
            : isWarden
              ? '#3b828c'
              : isGuardian
                ? '#3d79b8'
                : '#b82525';
        const pct = Math.max(0, Math.min(100, (hud.activeBoss.hp / hud.activeBoss.maxHp) * 100));

        return (
          <div
            className="fixed top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 w-[270px] sm:w-[380px] pointer-events-none"
            data-testid="boss-health-bar"
          >
            <div className="flex items-center justify-between w-full px-0.5 gap-2">
              <span className={`font-pixel text-xs mc-text-shadow tracking-wide truncate ${titleColor}`}>
                {hud.activeBoss.name}
              </span>
              <span className="font-mono-num text-[11px] text-white mc-text-shadow tabular-nums whitespace-nowrap">
                {Math.ceil(hud.activeBoss.hp)} / {hud.activeBoss.maxHp}
              </span>
            </div>
            <div
              className="relative w-full h-[10px] bg-[#1b121b]"
              style={{
                border: witherArmored ? '2px solid #60a5fa' : '2px solid #000000',
                boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.12)',
              }}
            >
              <div
                className="h-full transition-[width] duration-100"
                style={{ width: `${pct}%`, backgroundColor: barFill }}
              />
              {/* Authentic Java 10-notch boss bar segments */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to right, transparent 0, transparent calc(10% - 1px), rgba(0,0,0,0.65) calc(10% - 1px), rgba(0,0,0,0.65) 10%)',
                }}
              />
            </div>
            {witherArmored && (
              <div
                className="px-2 py-0.5 font-pixel text-[10px] text-[#bfdbfe] mc-text-shadow"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)', border: '2px solid #3b82f6' }}
                data-testid="wither-armor-phase-label"
              >
                ФАЗА II · БРОНЯ ОТ СТРЕЛ (-65% УРОНА СНАРЯДОВ)
              </div>
            )}
          </div>
        );
      })()}

      {/* Top-Center Pillager Raid Progress Banner */}
      {hud.raid.active && hud.appState === 'playing' && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 w-[260px] sm:w-[340px] pointer-events-none ${
            hud.activeBoss ? 'top-14' : 'top-3'
          }`}
          data-testid="raid-banner"
        >
          <div className="flex items-center justify-between w-full px-0.5">
            <span className="font-pixel text-[11px] text-[#f5b4b4] mc-text-shadow">
              Рейд разбойников · Волна {hud.raid.wave}/{hud.raid.maxWaves}
            </span>
            <span className="font-mono-num text-[11px] text-[#ffdf6b] mc-text-shadow">
              Осталось: {hud.raid.remainingInWave}
            </span>
          </div>
          <div
            className="relative w-full h-[10px] bg-[#1a1010]"
            style={{ border: '2px solid #000000' }}
          >
            <div
              className="h-full bg-[#b82525]"
              style={{
                width: `${Math.max(5, Math.min(100, (hud.raid.remainingInWave / Math.max(1, hud.raid.totalInWave)) * 100))}%`,
              }}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(to right, transparent 0, transparent calc(10% - 1px), rgba(0,0,0,0.65) calc(10% - 1px), rgba(0,0,0,0.65) 10%)',
              }}
            />
          </div>
        </div>
      )}

      {/* Top-Center Live Target Mob Inspector Bar */}
      {hud.targetMob && !hud.activeBoss && hud.appState === 'playing' && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 w-[210px] sm:w-[248px] px-2.5 py-1.5 pointer-events-none ${
            hud.raid.active ? 'top-14' : 'top-3'
          }`}
          style={{
            backgroundColor: '#1e1e1e',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #555555, inset -2px -2px 0 #111111',
          }}
          data-testid="target-mob-bar"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <span
              className={`font-pixel text-[11px] mc-text-shadow truncate ${
                hud.targetMob.hostile
                  ? 'text-[#f09898]'
                  : hud.targetMob.tamed
                    ? 'text-[#ffdf6b]'
                    : 'text-[#f0f0f0]'
              }`}
            >
              {hud.targetMob.name}
              {hud.targetMob.isBaby ? ' (дет.)' : ''}
              {hud.targetMob.tamed ? ' ★' : ''}
            </span>
            <span className="font-mono-num text-[10px] text-white mc-text-shadow whitespace-nowrap">
              {hud.targetMob.hp}/{hud.targetMob.maxHp} HP
            </span>
          </div>
          <div className="w-full h-2 bg-[#141414] border border-black p-px">
            <div
              className="h-full transition-[width] duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.targetMob.hp / Math.max(1, hud.targetMob.maxHp)) * 100))}%`,
                backgroundColor: hud.targetMob.hostile
                  ? '#b83232'
                  : hud.targetMob.tamed
                    ? '#c9982c'
                    : '#5a9649',
              }}
            />
          </div>
        </div>
      )}

      {/* Top-Center WAILA / Jade Target Block Inspector (classic stone bevel, zero blur) */}
      {targetBlockInfo && !hud.targetMob && !hud.activeBoss && hud.appState === 'playing' && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 flex items-center gap-2 px-2.5 py-1.5 pointer-events-none ${
            hud.raid.active ? 'top-14' : 'top-3'
          }`}
          style={{
            backgroundColor: '#1e1e1e',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #555555, inset -2px -2px 0 #111111',
          }}
          data-testid="target-block-inspector"
        >
          <div
            className="w-7 h-7 shrink-0 flex items-center justify-center bg-[#3b3b3b]"
            style={{ border: '1px solid #000000', boxShadow: 'inset 1px 1px 0 #1c1c1c' }}
          >
            <ItemIcon id={targetBlockInfo.blockId} size={24} showCount={false} />
          </div>
          <div className="flex flex-col leading-tight min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-pixel text-[11px] text-white mc-text-shadow truncate max-w-[160px] sm:max-w-[210px]">
                {targetBlockInfo.name}
              </span>
              {coordsVisible && hud.targetBlockPos && (
                <span className="hidden sm:inline font-mono-num text-[10px] text-[#a0a0a0]">
                  {hud.targetBlockPos.x}, {hud.targetBlockPos.y}, {hud.targetBlockPos.z}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono-num">
              <span
                className={
                  targetBlockInfo.unbreakable
                    ? 'text-[#f07070]'
                    : targetBlockInfo.optimalHeld
                      ? 'text-[#7ec850]'
                      : 'text-[#e6c24a]'
                }
              >
                {targetBlockInfo.unbreakable
                  ? '✕ Неразрушим'
                  : `${targetBlockInfo.optimalHeld ? '✓ ' : ''}${targetBlockInfo.preferredToolLabel}`}
              </span>
              {!targetBlockInfo.unbreakable && (
                <>
                  <span className="text-white/40" aria-hidden="true">·</span>
                  <span className="text-[#d4d4d4]">{targetBlockInfo.breakLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
});
