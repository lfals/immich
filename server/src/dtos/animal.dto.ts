import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { stringToBool } from 'src/validation.js';

const AnimalResponseSchema = z
  .object({
    id: z.string().describe('Animal ID'),
    name: z.string().describe('Animal name'),
    species: z.string().describe('Detected species, such as cat or dog'),
    thumbnailPath: z.string().describe('Thumbnail path'),
    isHidden: z.boolean().describe('Is hidden'),
    assetCount: z.int().min(0).describe('Number of assets this animal appears in'),
    updatedAt: z.string().describe('Last update date'),
  })
  .meta({ id: 'AnimalResponseDto' });

const AnimalsResponseSchema = z
  .object({
    animals: z.array(AnimalResponseSchema),
    total: z.int().min(0).describe('Total number of animals'),
    hidden: z.int().min(0).describe('Number of hidden animals'),
    hasNextPage: z.boolean().describe('Whether there is a next page'),
  })
  .meta({ id: 'AnimalsResponseDto' });

const AnimalUpdateSchema = z
  .object({
    name: z.string().optional().describe('Animal name'),
    isHidden: z.boolean().optional().describe('Animal visibility (hidden)'),
  })
  .meta({ id: 'AnimalUpdateDto' });

export class AnimalSearchDto extends createZodDto({
  withHidden: stringToBool.optional().describe('Include hidden animals'),
  species: z.string().optional().describe('Filter by species'),
  page: z.coerce.number().int().min(1).default(1).describe('Page number for pagination'),
  size: z.coerce.number().int().min(1).max(1000).default(100).describe('Number of items per page'),
}) {}

export class AnimalResponseDto extends createZodDto(AnimalResponseSchema) {}
export class AnimalsResponseDto extends createZodDto(AnimalsResponseSchema) {}
export class AnimalUpdateDto extends createZodDto(AnimalUpdateSchema) {}

export const mapAnimal = (animal: {
  id: string;
  name: string;
  species: string;
  thumbnailPath: string;
  isHidden: boolean;
  assetCount: string | number | null;
  updatedAt: Date;
}): AnimalResponseDto => ({
  id: animal.id,
  name: animal.name,
  species: animal.species,
  thumbnailPath: animal.thumbnailPath,
  isHidden: animal.isHidden,
  assetCount: Number(animal.assetCount ?? 0),
  updatedAt: animal.updatedAt.toISOString(),
});
