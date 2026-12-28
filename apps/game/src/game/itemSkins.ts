import type { ItemKind, SpecialKind } from '@epic/sim';

/** How each item looks and is named. Every film track reskins the shared mechanics. */
export interface ItemSkin {
  icon: string;
  name: string;
}

const MIDDLE_EARTH: Record<ItemKind, ItemSkin> = {
  boost: { icon: '🍞', name: 'Lembas' },
  boost3: { icon: '🍞', name: 'Lembas ×3' },
  shot: { icon: '🏹', name: 'Elven arrows' },
  homing: { icon: '🎆', name: 'Dragon firework' },
  trap: { icon: '✴️', name: 'Orc caltrops' },
  shield: { icon: '🛡️', name: 'Mithril' },
  whip: { icon: '🔥', name: "Balrog's whip" },
  eagle: { icon: '🦅', name: 'Great Eagle' },
  special: { icon: '⭐', name: 'Special' },
};

const GENERIC: Record<ItemKind, ItemSkin> = {
  boost: { icon: '⚡', name: 'Boost' },
  boost3: { icon: '⚡', name: 'Boost ×3' },
  shot: { icon: '➤', name: 'Shot' },
  homing: { icon: '🎯', name: 'Homing shot' },
  trap: { icon: '✴️', name: 'Trap' },
  shield: { icon: '🛡️', name: 'Shield' },
  whip: { icon: '🔥', name: 'Leader strike' },
  eagle: { icon: '🦅', name: 'Great Eagle' },
  special: { icon: '⭐', name: 'Special' },
};

export const SPECIAL_NAMES: Record<SpecialKind, ItemSkin> = {
  morgul: { icon: '🗡️', name: 'Morgul Charge' },
  flame: { icon: '🔥', name: 'Flame Vent' },
  missile: { icon: '🚀', name: 'Batmissile' },
  jacks: { icon: '🅰️', name: 'Auto-Jacks + Robot' },
  burst: { icon: '✨', name: 'Spark Burst' },
  giant: { icon: '🪲', name: 'Monster Bug' },
};

/** The Drefahl Farm: the shared items, with Angel Wings carrying you ahead. */
const FARM: Record<ItemKind, ItemSkin> = { ...GENERIC, eagle: { icon: '🪽', name: 'Angel Wings' } };

/** Verdigris Run: whatever the desert, the canyons and the mine have lying about. */
const VERDIGRIS: Record<ItemKind, ItemSkin> = {
  boost: { icon: '🔥', name: 'Desert heat' },
  boost3: { icon: '🔥', name: 'Desert heat ×3' },
  shot: { icon: '🔶', name: 'Crystal shards' },
  homing: { icon: '🧨', name: 'Mine rocket' },
  trap: { icon: '🪨', name: 'Rockfall' },
  shield: { icon: '💎', name: 'Crystal shield' },
  whip: { icon: '⚡', name: 'Dry lightning' },
  eagle: { icon: '🌪️', name: 'Whirlwind' },
  special: { icon: '⭐', name: 'Special' },
};

/** Vehicles that share a special's effect but give it their own name. */
const VEHICLE_SPECIAL_NAMES: Record<string, ItemSkin> = {
  delorean: { icon: '⚡', name: '88 MPH' },
  mystery: { icon: '🐶', name: 'Zoinks! Rush' },
  chevy: { icon: '🛻', name: "Grandpa's Shortcut" },
  whitehorse: { icon: '💖', name: 'Love Burst' },
};

const SKINS: Record<string, Record<ItemKind, ItemSkin>> = {
  middleEarth: MIDDLE_EARTH,
  farm: FARM,
  verdigris: VERDIGRIS,
};

export function itemSkin(
  trackId: string,
  kind: ItemKind,
  special?: SpecialKind,
  vehicleId?: string,
): ItemSkin {
  if (kind === 'special' && special)
    return (vehicleId && VEHICLE_SPECIAL_NAMES[vehicleId]) || SPECIAL_NAMES[special];
  return (SKINS[trackId] ?? GENERIC)[kind];
}

/** Icons cycled during the roulette. */
export const ROULETTE: ItemKind[] = [
  'boost',
  'shot',
  'homing',
  'trap',
  'shield',
  'special',
  'eagle',
  'whip',
];
