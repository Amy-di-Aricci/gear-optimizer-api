import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import {
  InstanceType,
  MainStat,
  OffhandType,
  Role,
  SeasonStatus,
  WeaponType,
} from '../../generated/prisma/client';

// Response shapes of the public game-data endpoints (docs/api.md). They are
// written by hand rather than returning Prisma rows, so internal columns
// (database IDs, source_payload, freeze_at) can never leak by accident when
// the schema grows. Public identifiers are the stable codes and Blizzard IDs,
// which are the same in every database; auto-increment IDs are not.

export class MetaDto {
  @ApiProperty({
    description:
      'Bumped on every publish. Compare it to know if cached data is stale.',
    example: 1,
  })
  dataVersion!: number;

  @ApiProperty({ type: String, nullable: true, example: 'MNS2' })
  currentSeason!: string | null;
}

export class ExpansionDto {
  @ApiProperty({ example: 'MN' })
  code!: string;

  @ApiProperty({ example: 'Midnight' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  imageKey!: string | null;

  @ApiProperty({ type: String, nullable: true })
  slimImageKey!: string | null;

  @ApiProperty({ example: 90 })
  maxLevel!: number;
}

export class SeasonDto {
  @ApiProperty({ example: 'MNS2' })
  code!: string;

  @ApiProperty({ description: 'Expansion code', example: 'MN' })
  expansion!: string;

  @ApiProperty({ example: 'Season 2' })
  shortName!: string;

  @ApiProperty({ type: String, nullable: true })
  tierName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  imageKey!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endsAt!: string | null;

  @ApiProperty()
  isCurrent!: boolean;

  @ApiProperty({ enum: SeasonStatus, enumName: 'SeasonStatus' })
  status!: SeasonStatus;
}

export class RaidBossDto {
  @ApiProperty({ example: 'KITHIX' })
  code!: string;

  @ApiProperty({ example: "Kith'ix" })
  name!: string;
}

export class InstanceDto {
  @ApiProperty({ example: 'FLOOD' })
  code!: string;

  @ApiProperty({ enum: InstanceType, enumName: 'InstanceType' })
  type!: InstanceType;

  @ApiProperty({ example: 'Operation: Floodgate' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  shortName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  imageKey!: string | null;

  @ApiProperty({
    type: [RaidBossDto],
    description: 'In encounter order. Empty for dungeons.',
  })
  bosses!: RaidBossDto[];
}

export class SeasonDetailDto extends SeasonDto {
  @ApiProperty({ type: [InstanceDto], description: 'Dungeons, then raids' })
  instances!: InstanceDto[];
}

export class SpecDto {
  @ApiProperty({ example: 102 })
  blizzardSpecId!: number;

  @ApiProperty({ example: 'Balance' })
  name!: string;

  @ApiProperty({ enum: Role, enumName: 'Role' })
  role!: Role;

  @ApiProperty({ enum: MainStat, enumName: 'MainStat' })
  mainStat!: MainStat;

  @ApiProperty({ enum: WeaponType, enumName: 'WeaponType', isArray: true })
  weaponTypes!: WeaponType[];

  @ApiProperty({ enum: OffhandType, enumName: 'OffhandType', isArray: true })
  offhandTypes!: OffhandType[];
}

export class CharacterClassDto {
  @ApiProperty({ example: 11 })
  blizzardClassId!: number;

  @ApiProperty({ example: 'Druid' })
  name!: string;

  @ApiProperty({ type: [SpecDto] })
  specs!: SpecDto[];
}

// Route parameter. The global ValidationPipe rejects anything that isn't a
// plausible code with 400 before it reaches the database.
export class SeasonCodeParams {
  @ApiProperty({ example: 'MNS2' })
  @Matches(/^[A-Z0-9_]{1,16}$/, {
    message: 'code must be 1-16 upper-case letters, digits or underscores',
  })
  code!: string;
}
