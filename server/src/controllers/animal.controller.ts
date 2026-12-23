import { Body, Controller, Get, Next, Param, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { NextFunction, Response } from 'express';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import { AnimalResponseDto, AnimalSearchDto, AnimalUpdateDto, AnimalsResponseDto } from 'src/dtos/animal.dto.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { ApiTag, Permission } from 'src/enum.js';
import { Auth, Authenticated, FileResponse } from 'src/middleware/auth.guard.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { AnimalService } from 'src/services/animal.service.js';
import { sendFile } from 'src/utils/file.js';
import { UUIDParamDto } from 'src/validation.js';

@ApiTags(ApiTag.Animals)
@Controller('animals')
export class AnimalController {
  constructor(
    private service: AnimalService,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(AnimalController.name);
  }

  @Get()
  @Authenticated({ permission: Permission.PersonRead })
  @Endpoint({
    summary: 'Get all animals',
    description: 'Retrieve the animals recognized in the library of the current user.',
    history: new HistoryBuilder().added('v4.0.0').beta('v4.0.0'),
  })
  getAllAnimals(@Auth() auth: AuthDto, @Query() dto: AnimalSearchDto): Promise<AnimalsResponseDto> {
    return this.service.getAll(auth, dto);
  }

  @Get(':id')
  @Authenticated({ permission: Permission.PersonRead })
  @Endpoint({
    summary: 'Get an animal',
    description: 'Retrieve a single recognized animal.',
    history: new HistoryBuilder().added('v4.0.0').beta('v4.0.0'),
  })
  getAnimal(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<AnimalResponseDto> {
    return this.service.getById(auth, id);
  }

  @Put(':id')
  @Authenticated({ permission: Permission.PersonUpdate })
  @Endpoint({
    summary: 'Update an animal',
    description: 'Rename an animal or change whether it is hidden.',
    history: new HistoryBuilder().added('v4.0.0').beta('v4.0.0'),
  })
  updateAnimal(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: AnimalUpdateDto,
  ): Promise<AnimalResponseDto> {
    return this.service.update(auth, id, dto);
  }

  @Get(':id/thumbnail')
  @FileResponse()
  @Authenticated({ permission: Permission.PersonRead })
  @Endpoint({
    summary: 'Get animal thumbnail',
    description: 'Retrieve the thumbnail file for an animal.',
    history: new HistoryBuilder().added('v4.0.0').beta('v4.0.0'),
  })
  async getAnimalThumbnail(
    @Res() res: Response,
    @Next() next: NextFunction,
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
  ) {
    await sendFile(res, next, () => this.service.getThumbnail(auth, id), this.logger);
  }
}
