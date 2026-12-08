import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Public } from '../auth/access-policy.decorator';
import {
  CharacterClassDto,
  ExpansionDto,
  MetaDto,
  SeasonCodeParams,
  SeasonDetailDto,
  SeasonDto,
} from './dto/reference.dto';
import {
  ArmorItemDto,
  ITEM_DTOS,
  ItemDto,
  MiscItemDto,
  OffhandItemDto,
  TrinketItemDto,
  WeaponItemDto,
} from './dto/item.dto';
import { GameDataService } from './game-data.service';

// Public, read-only game data (docs/api.md#api-outline). Open to anyone for
// now; the snapshot build token and the proxy signature
// (docs/security.md#snapshot-build-token) will narrow who may call these.
@ApiTags('game-data')
@ApiExtraModels(...ITEM_DTOS)
@Public()
@Controller()
export class GameDataController {
  constructor(private readonly gameData: GameDataService) {}

  @Get('meta')
  @ApiOkResponse({ type: MetaDto })
  getMeta(): Promise<MetaDto> {
    return this.gameData.getMeta();
  }

  @Get('expansions')
  @ApiOkResponse({ type: [ExpansionDto] })
  getExpansions(): Promise<ExpansionDto[]> {
    return this.gameData.getExpansions();
  }

  @Get('seasons')
  @ApiOkResponse({ type: [SeasonDto] })
  getSeasons(): Promise<SeasonDto[]> {
    return this.gameData.getSeasons();
  }

  @Get('seasons/:code')
  @ApiOkResponse({ type: SeasonDetailDto })
  @ApiBadRequestResponse({ description: 'Malformed season code' })
  @ApiNotFoundResponse({ description: 'No season with this code' })
  getSeason(@Param() params: SeasonCodeParams): Promise<SeasonDetailDto> {
    return this.gameData.getSeason(params.code);
  }

  @Get('seasons/:code/items')
  @ApiOkResponse({
    description:
      'Every item that drops in the season, in the legacy gear-store.json shape',
    schema: {
      type: 'array',
      items: {
        oneOf: [
          ArmorItemDto,
          WeaponItemDto,
          OffhandItemDto,
          TrinketItemDto,
          MiscItemDto,
        ].map((dto) => ({ $ref: getSchemaPath(dto) })),
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Malformed season code' })
  @ApiNotFoundResponse({ description: 'No season with this code' })
  getSeasonItems(@Param() params: SeasonCodeParams): Promise<ItemDto[]> {
    return this.gameData.getSeasonItems(params.code);
  }

  @Get('specs')
  @ApiOkResponse({
    type: [CharacterClassDto],
    description: 'Every class with its specs',
  })
  getSpecs(): Promise<CharacterClassDto[]> {
    return this.gameData.getClassesAndSpecs();
  }
}
