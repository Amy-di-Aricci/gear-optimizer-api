import { describe, expect, it } from 'vitest';
import { ItemRow, toItemDto } from './item.mapper';

// Row -> legacy item mapping, one case per slot group. The e2e test compares
// the whole seeded data set; these cover the edge cases by name.
function row(overrides: Partial<ItemRow>): ItemRow {
  return {
    id: 1000,
    name: 'Test Item',
    imgId: '1000',
    slot: 'NECK',
    armorType: null,
    weaponType: null,
    offhandType: null,
    mainStats: [],
    secondaryStats: ['CRIT', 'HASTE'],
    roles: [],
    specialEffect: null,
    source: { instance: { code: 'FLOOD' }, raidBoss: null },
    ...overrides,
  };
}

const base = {
  itemId: 1000,
  name: 'Test Item',
  imgId: '1000',
  secondaryStats: ['CRIT', 'HASTE'],
  specialEffect: null,
  lootSource: 'FLOOD',
};

describe('toItemDto', () => {
  it('maps armor with its armor type only', () => {
    expect(toItemDto(row({ slot: 'HEAD', armorType: 'LEATHER' }))).toEqual({
      ...base,
      slot: 'HEAD',
      armorType: 'LEATHER',
    });
  });

  it('maps a weapon with weapon type and main stats', () => {
    expect(
      toItemDto(
        row({ slot: 'TWOHAND', weaponType: 'STAFF', mainStats: ['INT'] }),
      ),
    ).toEqual({
      ...base,
      slot: 'TWOHAND',
      weaponType: 'STAFF',
      mainStats: ['INT'],
    });
  });

  it('leaves mainStats out of an off-hand without them', () => {
    expect(toItemDto(row({ slot: 'OFFHAND', offhandType: 'SHIELD' }))).toEqual({
      ...base,
      slot: 'OFFHAND',
      offhandType: 'SHIELD',
    });
    expect(
      toItemDto(
        row({ slot: 'OFFHAND', offhandType: 'OFFHAND', mainStats: ['INT'] }),
      ),
    ).toMatchObject({ mainStats: ['INT'] });
  });

  it('keeps roles and an empty mainStats on trinkets', () => {
    expect(
      toItemDto(row({ slot: 'TRINKET', roles: ['TANK', 'HEALER'] })),
    ).toEqual({
      ...base,
      slot: 'TRINKET',
      roles: ['TANK', 'HEALER'],
      mainStats: [],
    });
  });

  it('maps neck, finger and back without type fields', () => {
    expect(toItemDto(row({ slot: 'BACK' }))).toEqual({ ...base, slot: 'BACK' });
  });

  it('maps a raid boss source to raid and boss codes', () => {
    const dto = toItemDto(
      row({
        source: {
          instance: null,
          raidBoss: { code: 'KITHIX', instance: { code: 'KTX' } },
        },
      }),
    );
    expect(dto.lootSource).toEqual({ raid: 'KTX', bossName: 'KITHIX' });
  });

  it('falls back to the item ID when imgId is missing', () => {
    expect(toItemDto(row({ imgId: null })).imgId).toBe('1000');
  });

  it('fails on a row that breaks the slot rules', () => {
    expect(() => toItemDto(row({ slot: 'HEAD' }))).toThrow(
      'Item 1000 (HEAD) has no armor type',
    );
  });
});
