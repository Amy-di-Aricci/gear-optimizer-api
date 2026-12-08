import type { Prisma } from '../generated/prisma/client';
import {
  ARMOR_SLOTS,
  ItemDto,
  LootSourceDto,
  MISC_SLOTS,
  WEAPON_SLOTS,
} from './dto/item.dto';

// Columns the public item response needs. source_payload and imported_from
// are internal and never selected.
export const ITEM_SELECT = {
  id: true,
  name: true,
  imgId: true,
  slot: true,
  armorType: true,
  weaponType: true,
  offhandType: true,
  mainStats: true,
  secondaryStats: true,
  roles: true,
  specialEffect: true,
  source: {
    select: {
      instance: { select: { code: true } },
      raidBoss: {
        select: { code: true, instance: { select: { code: true } } },
      },
    },
  },
} satisfies Prisma.ItemSelect;

export type ItemRow = Prisma.ItemGetPayload<{ select: typeof ITEM_SELECT }>;

// The database CHECKs guarantee these columns are set for the slot. If one
// isn't, fail loudly rather than send the frontend an item it can't use.
function must<T>(value: T | null, what: string, row: ItemRow): T {
  if (value === null) {
    throw new Error(`Item ${row.id} (${row.slot}) has no ${what}`);
  }
  return value;
}

const isOneOf = <T extends string>(
  list: readonly T[],
  value: string,
): value is T => (list as readonly string[]).includes(value);

function toLootSource(row: ItemRow): LootSourceDto {
  const { instance, raidBoss } = row.source;
  if (raidBoss) {
    return { raid: raidBoss.instance.code, bossName: raidBoss.code };
  }
  return must(instance, 'loot source', row).code;
}

// Database row -> legacy gear-store.json item (docs/api.md#item-response-shape).
export function toItemDto(row: ItemRow): ItemDto {
  const base = {
    itemId: row.id,
    name: row.name,
    // Always the item ID as text (decisions log, 2026-10-23).
    imgId: row.imgId ?? String(row.id),
    secondaryStats: row.secondaryStats,
    specialEffect: row.specialEffect,
    lootSource: toLootSource(row),
  };
  const slot = row.slot;

  if (isOneOf(ARMOR_SLOTS, slot)) {
    return { ...base, slot, armorType: must(row.armorType, 'armor type', row) };
  }
  if (isOneOf(WEAPON_SLOTS, slot)) {
    return {
      ...base,
      slot,
      weaponType: must(row.weaponType, 'weapon type', row),
      mainStats: row.mainStats,
    };
  }
  if (slot === 'OFFHAND') {
    return {
      ...base,
      slot,
      offhandType: must(row.offhandType, 'off-hand type', row),
      ...(row.mainStats.length > 0 && { mainStats: row.mainStats }),
    };
  }
  if (slot === 'TRINKET') {
    return { ...base, slot, roles: row.roles, mainStats: row.mainStats };
  }
  if (isOneOf(MISC_SLOTS, slot)) {
    return { ...base, slot };
  }
  // A slot added to the enum but not mapped here.
  throw new Error(`Item ${row.id} has unmapped slot ${slot as string}`);
}
