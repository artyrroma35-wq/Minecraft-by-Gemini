import { memo } from 'react';
import { BlockId } from '../../game/blocks';
import { HOTBAR_SIZE } from '../../game/crafting';
import { type HudSnapshot } from '../../engine/MinecraftEngine';
import { ItemIcon } from '../ItemIcon';
import { ArmorIcon, BubbleIcon, getRuSlotName, HeartIcon, HungerIcon, STAT_INDICES } from './HudIcons';

const HOTBAR_INDICES = Array.from({ length: HOTBAR_SIZE }, (_, i) => i);

const XP_LEVEL_OUTLINE_SHADOW =
  '-1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000, 0 2px 0 #000000';

interface HudHotbarProps {
  hud: HudSnapshot;
  lowHealthUrgency: number;
  onSelectSlot: (idx: number) => void;
  onSwapOffhand: () => void;
}

/**
 * Classic Minecraft Java Edition 1.21.2 bottom-center HUD:
 * contextual vehicle/block hint, item name, armor/oxygen/hearts/hunger bars,
 * 18-notch XP bar with outlined #80ff20 level, separate offhand [F] slot,
 * and stone/deepslate-beveled 9-slot hotbar with crisp white-silver selector border.
 */
export const HudHotbar = memo(function HudHotbar({
  hud,
  lowHealthUrgency,
  onSelectSlot,
  onSwapOffhand,
}: HudHotbarProps) {
  const activeSlot = hud.inventory[hud.selectedSlot];
  const activeItemName = getRuSlotName(activeSlot);
  const activeCustomRenamed = Boolean(activeSlot?.customName && activeSlot.customName.trim().length > 0);
  const xpPct = Math.max(0, Math.min(100, Math.round(hud.xpProgress * 100)));

  return (
    <div
      className="fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 sm:gap-1.5 w-full max-w-[492px] px-2"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Contextual Vehicle / Block Prompt */}
      {hud.ridingHorse && hud.appState === 'playing' ? (
        <div className="flex flex-col items-center gap-1 w-full max-w-[360px]">
          <div
            className="px-2.5 py-0.5 font-pixel text-[10px] sm:text-[11px] text-[#ffdf6b] mc-text-shadow"
            style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
            data-testid="riding-horse-banner"
          >
            Верхом на лошади · WASD скакать · Пробел прыжок · C слезть
          </div>
          {hud.horseJumpCharge > 0.01 && (
            <div
              className="w-56 h-2 bg-[#1a1610] border-2 border-[#000000]"
              data-testid="horse-jump-bar"
            >
              <div
                className="h-full bg-[#e6b835]"
                style={{ width: `${Math.round(hud.horseJumpCharge * 100)}%` }}
              />
            </div>
          )}
        </div>
      ) : hud.ridingMinecart && hud.appState === 'playing' ? (
        <div
          className="px-2.5 py-0.5 font-pixel text-[10px] sm:text-[11px] text-[#dcdcdc] mc-text-shadow"
          style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
          data-testid="riding-minecart-banner"
        >
          В вагонетке · W/S ехать по рельсам · C или Shift выйти
        </div>
      ) : hud.ridingBoat && hud.appState === 'playing' ? (
        <div
          className="px-2.5 py-0.5 font-pixel text-[10px] sm:text-[11px] text-[#d4e8f5] mc-text-shadow"
          style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
        >
          В лодке · WASD грести · Shift / Пробел выйти
        </div>
      ) : hud.targetInteractionHint && hud.appState === 'playing' ? (
        <div
          className="px-2.5 py-0.5 font-pixel text-[10px] sm:text-[11px] text-[#ffdf6b] mc-text-shadow"
          style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
          data-testid="interaction-hint"
        >
          {hud.targetInteractionHint}
        </div>
      ) : null}

      {/* Active Item Name + Arrow Counter + Shield Guard + Target Block Hint */}
      <div className="flex items-center gap-2 text-[11px] sm:text-xs font-pixel text-white mc-text-shadow min-h-[15px] max-w-full truncate">
        {activeItemName && (
          <span
            className={`truncate ${activeCustomRenamed ? 'italic text-[#b5d6eb]' : activeSlot?.enchants ? 'text-[#d8c4f0]' : ''}`}
          >
            {activeItemName}
          </span>
        )}
        {hud.blockingWithShield && (
          <span className="text-[#c6c6c6] text-[10px] sm:text-[11px] whitespace-nowrap">
            · Блок (-70%)
          </span>
        )}
        {(activeSlot?.id === BlockId.Bow || activeSlot?.id === BlockId.Crossbow) && (
          <span className="text-[#ffdf6b] text-[10px] sm:text-[11px] font-mono-num whitespace-nowrap">
            · {hud.mode === 'creative' ? '∞ стрел' : `${hud.arrowCount} стрел`}
          </span>
        )}
        {hud.targetBlockName && (
          <span className="text-white/80 text-[10px] sm:text-[11px] truncate">
            · {hud.targetBlockName}
          </span>
        )}
      </div>

      {/* Survival Bars: Armor (left), Oxygen (right), Hearts (left), Hunger (right), 18-notch XP Bar */}
      {hud.mode === 'survival' && (
        <div className="w-full max-w-[356px] sm:max-w-[408px] flex flex-col gap-[3px]">
          {(hud.armorDefense > 0 || hud.underwater) && (
            <div className="flex items-center justify-between px-0.5 gap-2">
              <div className="flex items-center gap-px">
                {hud.armorDefense > 0 && (
                  <div
                    className="flex items-center gap-px"
                    aria-label={`Броня ${hud.armorDefense} из ${hud.maxArmorDefense}`}
                    data-testid="hud-armor-bar"
                  >
                    {STAT_INDICES.map((i) => {
                      const val = hud.armorDefense - i * 2;
                      const state = val >= 2 ? 'full' : val === 1 ? 'half' : 'empty';
                      const toughUnits =
                        hud.armorToughness > 0
                          ? Math.max(1, Math.round((hud.armorToughness / hud.maxArmorToughness) * 10))
                          : 0;
                      const reinforced = state !== 'empty' && i < toughUnits;
                      return <ArmorIcon key={i} state={state} reinforced={reinforced} />;
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-px">
                {hud.underwater && (
                  <div
                    className="flex justify-end gap-px"
                    aria-label={`Кислород ${hud.oxygen} из ${hud.maxOxygen}`}
                  >
                    {STAT_INDICES.map((i) => (
                      <BubbleIcon key={i} filled={i < hud.oxygen} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between px-0.5 gap-2">
            <div
              className={`flex items-center gap-px ${lowHealthUrgency > 0.01 ? 'mc-heart-low' : ''}`}
              aria-label={`Здоровье ${hud.hp} из ${hud.maxHp}`}
            >
              {STAT_INDICES.map((i) => {
                const val = hud.hp - i * 2;
                const state = val >= 2 ? 'full' : val === 1 ? 'half' : 'empty';
                return <HeartIcon key={i} state={state} />;
              })}
            </div>

            <div
              className="flex items-center gap-px"
              aria-label={`Сытость ${hud.hunger} из ${hud.maxHunger}`}
              data-testid="hud-hunger-bar"
            >
              {STAT_INDICES.map((i) => {
                const val = hud.hunger - (9 - i) * 2;
                const state = val >= 2 ? 'full' : val === 1 ? 'half' : 'empty';
                return <HungerIcon key={i} state={state} />;
              })}
            </div>
          </div>

          {/* Authentic Java 1.21.2 18-Notch Experience Bar + Outlined Green Level */}
          <div
            className="relative w-full h-[9px] bg-[#0f160f]"
            style={{
              border: '2px solid #000000',
              boxShadow: 'inset 0 1px 0 #263826',
            }}
          >
            <div
              className="h-full"
              style={{
                width: `${xpPct}%`,
                background: 'linear-gradient(to bottom, #92ff38 0%, #65d91e 60%, #44a810 100%)',
              }}
            />
            {/* 18-segment Java Edition tick notches */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(to right, transparent 0, transparent calc(100% / 18 - 1px), rgba(0,0,0,0.6) calc(100% / 18 - 1px), rgba(0,0,0,0.6) calc(100% / 18))',
              }}
            />
            {hud.xpLevel > 0 && (
              <span
                className="absolute left-1/2 -top-[15px] -translate-x-1/2 font-pixel text-[13px] leading-none text-[#80ff20] font-mono-num"
                style={{ textShadow: XP_LEVEL_OUTLINE_SHADOW }}
              >
                {hud.xpLevel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Offhand [F] Classic Slot + Stone/Deepslate-Beveled 9-Slot Java 1.21.2 Hotbar */}
      <div className="flex items-center gap-2 pointer-events-auto">
        <div
          className="p-[2px]"
          style={{
            backgroundColor: '#2a2a2e',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #505056, inset -2px -2px 0 #141418',
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onSwapOffhand();
            }}
            aria-label={
              hud.offhandSlot
                ? `Левая рука: ${getRuSlotName(hud.offhandSlot)} (${hud.offhandSlot.count}). F — поменять.`
                : 'Левая рука пуста. F — поменять руки.'
            }
            title="Левая рука (клавиша F — поменять)"
            data-testid="hud-offhand-slot"
            className="relative w-[36px] h-[36px] sm:w-[42px] sm:h-[42px] flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'rgba(139, 139, 139, 0.34)',
              border: '1px solid #1b1b1e',
              boxShadow: 'inset 2px 2px 0 rgba(0,0,0,0.45), inset -1px -1px 0 rgba(255,255,255,0.2)',
            }}
          >
            <span className="hidden sm:block absolute top-0.5 left-1 font-pixel text-[8px] leading-none text-white/65 mc-text-shadow">
              F
            </span>
            {hud.offhandSlot ? (
              <ItemIcon
                id={hud.offhandSlot.id}
                count={hud.offhandSlot.count}
                size={26}
                durability={hud.offhandSlot.durability}
                enchanted={Boolean(
                  hud.offhandSlot.enchants && Object.keys(hud.offhandSlot.enchants).length > 0,
                )}
              />
            ) : (
              <svg viewBox="0 0 16 16" className="w-4 h-4 opacity-25 text-white" fill="currentColor" aria-hidden="true">
                <path d="M3 2h10v6c0 3.2-2.2 5.3-5 6-2.8-.7-5-2.8-5-6V2z" />
              </svg>
            )}
          </button>
        </div>

        <div
          className="flex items-center p-[2px]"
          style={{
            backgroundColor: '#2a2a2e',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #505056, inset -2px -2px 0 #141418',
          }}
          role="toolbar"
          aria-label="Панель быстрого доступа"
          data-testid="hotbar"
        >
          {HOTBAR_INDICES.map((idx) => {
            const slot = hud.inventory[idx];
            const selected = idx === hud.selectedSlot;
            const pulseToken = hud.hotbarPulseTokens[idx] ?? 0;
            const label = slot
              ? `Слот ${idx + 1}: ${getRuSlotName(slot)} (${slot.count})`
              : `Слот ${idx + 1}: Пусто`;
            return (
              <button
                key={idx}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(idx);
                }}
                aria-label={label}
                aria-pressed={selected}
                data-pulse-token={pulseToken}
                className={`relative w-[36px] h-[36px] sm:w-[42px] sm:h-[42px] flex items-center justify-center cursor-pointer ${
                  selected ? 'z-10' : ''
                }`}
                style={{
                  backgroundColor: selected ? 'rgba(180, 180, 180, 0.42)' : 'rgba(139, 139, 139, 0.3)',
                  border: selected ? '3px solid #e6e6e6' : '1px solid #1b1b1e',
                  outline: selected ? '2px solid #000000' : undefined,
                  boxShadow: selected
                    ? 'inset 2px 2px 0 #b8b8b8, inset -2px -2px 0 #8a8a8a'
                    : 'inset 2px 2px 0 rgba(0,0,0,0.45), inset -1px -1px 0 rgba(255,255,255,0.18)',
                }}
              >
                {pulseToken > 0 && (
                  <span
                    key={`ring-${pulseToken}`}
                    className="pointer-events-none absolute inset-0 mc-pickup-ring"
                    aria-hidden="true"
                  />
                )}
                <span className="hidden sm:block absolute top-0.5 left-1 font-mono-num text-[9px] leading-none text-white/60 mc-text-shadow">
                  {idx + 1}
                </span>
                {slot && (
                  <div
                    key={pulseToken > 0 ? `pop-${pulseToken}` : 'steady'}
                    className={pulseToken > 0 ? 'mc-pickup-pop' : undefined}
                  >
                    <ItemIcon
                      id={slot.id}
                      count={slot.count}
                      size={26}
                      durability={slot.durability}
                      enchanted={Boolean(slot.enchants && Object.keys(slot.enchants).length > 0)}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
