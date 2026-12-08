import { Injectable, NotFoundException } from '@nestjs/common';
import { InstanceType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CharacterClassDto,
  ExpansionDto,
  MetaDto,
  SeasonDetailDto,
  SeasonDto,
} from './dto/reference.dto';
import { ItemDto } from './dto/item.dto';
import { ITEM_SELECT, toItemDto } from './item.mapper';

// Seasons have no sort column: order by expansion, then start date (unknown
// dates last), then code.
const SEASON_ORDER: Prisma.SeasonOrderByWithRelationInput[] = [
  { expansion: { sortOrder: 'asc' } },
  { startsAt: { sort: 'asc', nulls: 'last' } },
  { code: 'asc' },
];

const SEASON_SELECT = {
  code: true,
  shortName: true,
  tierName: true,
  imageKey: true,
  startsAt: true,
  endsAt: true,
  isCurrent: true,
  status: true,
  expansion: { select: { code: true } },
} satisfies Prisma.SeasonSelect;

type SeasonRow = Prisma.SeasonGetPayload<{ select: typeof SEASON_SELECT }>;

function toSeasonDto(row: SeasonRow): SeasonDto {
  return {
    code: row.code,
    expansion: row.expansion.code,
    shortName: row.shortName,
    tierName: row.tierName,
    imageKey: row.imageKey,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    isCurrent: row.isCurrent,
    status: row.status,
  };
}

// Read-only queries behind the public game-data endpoints. Every query
// selects only the columns a response needs, and maps the rows to DTOs.
@Injectable()
export class GameDataService {
  constructor(private readonly prisma: PrismaService) {}

  async getMeta(): Promise<MetaDto> {
    const [version, current] = await Promise.all([
      this.prisma.dataVersion.findUniqueOrThrow({ where: { id: 1 } }),
      this.prisma.season.findFirst({
        where: { isCurrent: true },
        select: { code: true },
      }),
    ]);
    return {
      // BigInt in the database; JSON has no BigInt, and a publish counter
      // stays far below Number.MAX_SAFE_INTEGER.
      dataVersion: Number(version.version),
      currentSeason: current?.code ?? null,
    };
  }

  async getExpansions(): Promise<ExpansionDto[]> {
    return this.prisma.expansion.findMany({
      orderBy: { sortOrder: 'asc' },
      select: {
        code: true,
        name: true,
        imageKey: true,
        slimImageKey: true,
        maxLevel: true,
      },
    });
  }

  async getSeasons(): Promise<SeasonDto[]> {
    const rows = await this.prisma.season.findMany({
      orderBy: SEASON_ORDER,
      select: SEASON_SELECT,
    });
    return rows.map(toSeasonDto);
  }

  async getSeason(code: string): Promise<SeasonDetailDto> {
    const row = await this.prisma.season.findUnique({
      where: { code },
      select: {
        ...SEASON_SELECT,
        instances: {
          select: {
            instance: {
              select: {
                code: true,
                type: true,
                name: true,
                shortName: true,
                imageKey: true,
                raidBosses: {
                  orderBy: { sortOrder: 'asc' },
                  select: { code: true, name: true },
                },
              },
            },
          },
        },
      },
    });
    if (!row) throw new NotFoundException(`Season ${code} not found`);

    // Dungeons first, then raids, each by code. Sorted here because Prisma
    // can't order a many-to-many through its join table by the far side.
    const typeOrder = { [InstanceType.DUNGEON]: 0, [InstanceType.RAID]: 1 };
    const instances = row.instances
      .map(({ instance }) => ({
        code: instance.code,
        type: instance.type,
        name: instance.name,
        shortName: instance.shortName,
        imageKey: instance.imageKey,
        bosses: instance.raidBosses,
      }))
      .sort(
        (a, b) =>
          typeOrder[a.type] - typeOrder[b.type] || a.code.localeCompare(b.code),
      );
    return { ...toSeasonDto(row), instances };
  }

  // Every item that drops in the season's rotation: from its dungeons, and
  // from the bosses of its raids. Ordered by item ID, so the response (and
  // the snapshot file's hash) only changes when the data does.
  async getSeasonItems(code: string): Promise<ItemDto[]> {
    const season = await this.prisma.season.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!season) throw new NotFoundException(`Season ${code} not found`);

    const inSeason = { seasons: { some: { seasonId: season.id } } };
    const rows = await this.prisma.item.findMany({
      where: {
        source: {
          OR: [{ instance: inSeason }, { raidBoss: { instance: inSeason } }],
        },
      },
      orderBy: { id: 'asc' },
      select: ITEM_SELECT,
    });
    return rows.map(toItemDto);
  }

  async getClassesAndSpecs(): Promise<CharacterClassDto[]> {
    return this.prisma.characterClass.findMany({
      orderBy: { blizzardClassId: 'asc' },
      select: {
        blizzardClassId: true,
        name: true,
        specs: {
          orderBy: { blizzardSpecId: 'asc' },
          select: {
            blizzardSpecId: true,
            name: true,
            role: true,
            mainStat: true,
            weaponTypes: true,
            offhandTypes: true,
          },
        },
      },
    });
  }
}
