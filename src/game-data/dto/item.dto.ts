import { ApiProperty, getSchemaPath } from '@nestjs/swagger';
import {
  ArmorType,
  MainStat,
  OffhandType,
  Role,
  SecondaryStat,
  WeaponType,
} from '../../generated/prisma/client';

// Item response, in the shape of the frontend's legacy gear-store.json
// (docs/api.md#item-response-shape), so its filtering code keeps working.
// One class per slot group, like the frontend's TWowItem union; fields that
// don't apply to the slot are left out, not null.

export const ARMOR_SLOTS = [
  'HEAD',
  'SHOULDER',
  'CHEST',
  'WRIST',
  'HANDS',
  'WAIST',
  'LEGS',
  'FEET',
] as const;
export const WEAPON_SLOTS = ['MAINHAND', 'TWOHAND'] as const;
export const MISC_SLOTS = ['NECK', 'FINGER', 'BACK'] as const;

export class RaidBossLootSourceDto {
  @ApiProperty({ description: 'Raid code', example: 'KTX' })
  raid!: string;

  @ApiProperty({ description: 'Raid boss code', example: 'KITHIX' })
  bossName!: string;
}

// A dungeon code ("FLOOD"), or a raid boss.
export type LootSourceDto = string | RaidBossLootSourceDto;

abstract class ItemBaseDto {
  @ApiProperty({ description: 'Blizzard item ID', example: 268283 })
  itemId!: number;

  @ApiProperty({ example: 'Festerbloom Crown' })
  name!: string;

  @ApiProperty({
    description: 'ImageKit key of the icon: images/icons/<imgId>.jpg',
    example: '268283',
  })
  imgId!: string;

  @ApiProperty({
    enum: SecondaryStat,
    enumName: 'SecondaryStat',
    isArray: true,
  })
  secondaryStats!: SecondaryStat[];

  @ApiProperty({ type: String, nullable: true })
  specialEffect!: string | null;

  @ApiProperty({
    oneOf: [
      { type: 'string', description: 'Dungeon code', example: 'FLOOD' },
      { $ref: getSchemaPath(RaidBossLootSourceDto) },
    ],
  })
  lootSource!: LootSourceDto;
}

export class ArmorItemDto extends ItemBaseDto {
  @ApiProperty({ enum: ARMOR_SLOTS, enumName: 'ArmorSlot' })
  slot!: (typeof ARMOR_SLOTS)[number];

  @ApiProperty({ enum: ArmorType, enumName: 'ArmorType' })
  armorType!: ArmorType;
}

export class WeaponItemDto extends ItemBaseDto {
  @ApiProperty({ enum: WEAPON_SLOTS, enumName: 'WeaponSlot' })
  slot!: (typeof WEAPON_SLOTS)[number];

  @ApiProperty({ enum: WeaponType, enumName: 'WeaponType' })
  weaponType!: WeaponType;

  @ApiProperty({ enum: MainStat, enumName: 'MainStat', isArray: true })
  mainStats!: MainStat[];
}

export class OffhandItemDto extends ItemBaseDto {
  @ApiProperty({ enum: ['OFFHAND'] })
  slot!: 'OFFHAND';

  @ApiProperty({ enum: OffhandType, enumName: 'OffhandType' })
  offhandType!: OffhandType;

  @ApiProperty({
    enum: MainStat,
    enumName: 'MainStat',
    isArray: true,
    required: false,
    description: 'Only when the off-hand has a main stat',
  })
  mainStats?: MainStat[];
}

export class TrinketItemDto extends ItemBaseDto {
  @ApiProperty({ enum: ['TRINKET'] })
  slot!: 'TRINKET';

  @ApiProperty({ enum: Role, enumName: 'Role', isArray: true })
  roles!: Role[];

  @ApiProperty({
    enum: MainStat,
    enumName: 'MainStat',
    isArray: true,
    description: 'Empty for trinkets without a main stat',
  })
  mainStats!: MainStat[];
}

export class MiscItemDto extends ItemBaseDto {
  @ApiProperty({ enum: MISC_SLOTS, enumName: 'MiscSlot' })
  slot!: (typeof MISC_SLOTS)[number];
}

export type ItemDto =
  ArmorItemDto | WeaponItemDto | OffhandItemDto | TrinketItemDto | MiscItemDto;

export const ITEM_DTOS = [
  ArmorItemDto,
  WeaponItemDto,
  OffhandItemDto,
  TrinketItemDto,
  MiscItemDto,
  RaidBossLootSourceDto,
];
