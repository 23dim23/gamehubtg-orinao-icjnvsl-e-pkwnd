import { useMemo } from 'react';
import { Check, Coins, Star } from 'lucide-react';
import { EquippedMap, InventoryItem, ShopCategory, ShopItem } from '../types';
import { RARITY_META } from '../data/shop';
import { ItemIcon } from '../components/ItemIcon';

interface ShopPageProps {
  items: ShopItem[];
  inventory: InventoryItem[];
  equipped: EquippedMap;
  activeCategory: ShopCategory;
  onCategoryChange: (cat: ShopCategory) => void;
  onBuyClick: (item: ShopItem) => void;
  onEquipClick: (item: ShopItem) => void;
}

const SHOP_TABS: { id: ShopCategory; label: string }[] = [
  { id: 'skins', label: 'Скины' },
  { id: 'frames', label: 'Рамки' },
  { id: 'consumables', label: 'Расходники' },
  { id: 'stars', label: 'За Stars' },
];

export function ShopPage({
  items,
  inventory,
  equipped,
  activeCategory,
  onCategoryChange,
  onBuyClick,
  onEquipClick,
}: ShopPageProps) {
  const filteredItems = useMemo(
    () => items.filter((item) => item.category === activeCategory),
    [items, activeCategory],
  );

  const inventoryMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of inventory) {
      map.set(inv.item_id, inv.quantity);
    }
    return map;
  }, [inventory]);

  const compatLabel = (games: string[]) => {
    if (games.includes('all')) return 'Весь хаб';
    return games
      .map((id) => (id === 'neighbor' ? 'Сосед' : id === 'g2048' ? '2048' : id))
      .join(', ');
  };

  return (
    <div className="px-3.5 pt-3.5 pb-6 space-y-4">
      <div>
        <h1
          className="text-[19px] font-bold text-[#F3F6FA]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Магазин
        </h1>
        <p className="text-[12px] text-[#8A94A6] mt-0.5">
          Скины, рамки профиля, бустеры и наборы за Stars
        </p>
      </div>

      {/* Category Segmented Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5">
        {SHOP_TABS.map((tab) => {
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onCategoryChange(tab.id)}
              className={`h-9 px-3.5 rounded-xl text-[12.5px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? tab.id === 'stars'
                    ? 'bg-[#00D2FF]/15 text-[#00D2FF] border-[#00D2FF]/45'
                    : 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/45'
                  : 'bg-[#141923] text-[#8A94A6] border-transparent hover:text-[#F3F6FA]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Items Grid */}
      <div className="grid grid-cols-2 gap-3">
        {filteredItems.map((item) => {
          const ownedQty = inventoryMap.get(item.item_id) || 0;
          const isOwned = ownedQty > 0 && !item.consumable;
          const isEquipped =
            (item.slot === 'hub_frame' && equipped.hub_frame === item.item_id) ||
            (item.slot === 'neighbor_skin' && equipped.neighbor_skin === item.item_id);
          const isStars = Boolean(item.price_stars);
          const price = isStars ? item.price_stars || 0 : item.price_coins || 0;
          const rarity = RARITY_META[item.rarity];

          return (
            <div
              key={item.item_id}
              className={`rounded-2xl overflow-hidden nexus-card flex flex-col justify-between p-2.5 gap-2.5 ${
                isEquipped ? 'border-[#00D2FF]/55' : ''
              }`}
            >
              <div className="space-y-2.5">
                {/* Preview Surface */}
                <div
                  className={`relative h-[96px] rounded-xl bg-gradient-to-br ${item.preview_gradient} flex items-center justify-center border border-white/[0.06] overflow-hidden`}
                >
                  {item.slot === 'hub_frame' && item.frame_class ? (
                    <div
                      className={`w-12 h-12 rounded-full ${item.frame_class} flex items-center justify-center bg-[#0B0E14]`}
                    >
                      <div className="w-full h-full rounded-full bg-[#19202D] flex items-center justify-center">
                        <ItemIcon name={item.icon_name} color={item.preview_accent} className="w-5 h-5" />
                      </div>
                    </div>
                  ) : (
                    <ItemIcon name={item.icon_name} color={item.preview_accent} className="w-9 h-9" />
                  )}

                  {ownedQty > 0 && item.consumable && (
                    <span className="absolute top-2 right-2 text-[10.5px] font-mono font-semibold text-[#F3F6FA] bg-[#0B0E14]/85 px-1.5 py-0.5 rounded-md border border-white/10">
                      ×{ownedQty}
                    </span>
                  )}
                </div>

                {/* Metadata */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-medium">
                    <span className={rarity.textClass}>{rarity.label}</span>
                    <span className="text-white/25" aria-hidden="true">·</span>
                    <span className="text-[#8A94A6] truncate">{compatLabel(item.compatible_games)}</span>
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#F3F6FA] leading-snug line-clamp-1">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-[#8A94A6] leading-snug line-clamp-2 min-h-[30px]">
                    {item.description}
                  </p>
                </div>
              </div>

              {/* Action Button */}
              {isEquipped ? (
                <button
                  type="button"
                  onClick={() => onEquipClick(item)}
                  className="w-full flex items-center justify-center gap-1.5 h-10 rounded-xl bg-[#00D2FF]/15 border border-[#00D2FF]/45 text-[12px] font-semibold text-[#00D2FF]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Надето</span>
                </button>
              ) : isOwned ? (
                <button
                  type="button"
                  onClick={() => onEquipClick(item)}
                  className="w-full h-10 rounded-xl bg-[#1C2434] border border-white/10 text-[12px] font-semibold text-[#F3F6FA] hover:border-[#00D2FF]/40 transition-colors"
                >
                  Надеть
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onBuyClick(item)}
                  className={`w-full flex items-center justify-center gap-1.5 h-10 rounded-xl text-[12.5px] font-semibold ${
                    isStars ? 'nexus-btn-primary' : 'nexus-btn-gold'
                  }`}
                >
                  {isStars ? (
                    <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                  ) : (
                    <Coins className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="font-mono tabular-nums">{price.toLocaleString('ru-RU')}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
