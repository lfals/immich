import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StorageCore } from 'src/cores/storage.core.js';
import { OnJob } from 'src/decorators.js';
import {
  AnimalResponseDto,
  AnimalSearchDto,
  AnimalUpdateDto,
  AnimalsResponseDto,
  mapAnimal,
} from 'src/dtos/animal.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetEditAction } from 'src/dtos/editing.dto.js';
import { AssetType, AssetVisibility, CacheControl, DatabaseLock, JobName, JobStatus, QueueName } from 'src/enum.js';
import { BaseService } from 'src/services/base.service.js';
import type { JobOf } from 'src/types.js';
import { ImmichFileResponse } from 'src/utils/file.js';
import { mimeTypes } from 'src/utils/mime-types.js';
import { batched, isAnimalRecognitionEnabled } from 'src/utils/misc.js';

const ANIMAL_THUMBNAIL_SIZE = 250;
const THUMBNAIL_DECODING_TIER = 4;

@Injectable()
export class AnimalService extends BaseService {
  async getAll(auth: AuthDto, dto: AnimalSearchDto): Promise<AnimalsResponseDto> {
    const { hasNextPage, items } = await this.animalRepository.getAll(auth.user.id, {
      withHidden: dto.withHidden,
      species: dto.species,
      page: dto.page,
      size: dto.size,
    });
    const { total, hidden } = await this.animalRepository.getTotals(auth.user.id);
    return { animals: items.map((animal) => mapAnimal(animal)), total, hidden, hasNextPage };
  }

  async getById(auth: AuthDto, id: string): Promise<AnimalResponseDto> {
    return mapAnimal(await this.findOrFail(auth, id));
  }

  async update(auth: AuthDto, id: string, dto: AnimalUpdateDto): Promise<AnimalResponseDto> {
    await this.findOrFail(auth, id);
    await this.animalRepository.update(id, { name: dto.name, isHidden: dto.isHidden });
    return mapAnimal(await this.findOrFail(auth, id));
  }

  async getThumbnail(auth: AuthDto, id: string): Promise<ImmichFileResponse> {
    const animal = await this.findOrFail(auth, id);
    if (!animal.thumbnailPath) {
      throw new NotFoundException();
    }

    return new ImmichFileResponse({
      path: animal.thumbnailPath,
      contentType: mimeTypes.lookup(animal.thumbnailPath),
      cacheControl: CacheControl.PrivateWithoutCache,
    });
  }

  @OnJob({ name: JobName.AnimalQueueAll, queue: QueueName.AnimalRecognition })
  async handleQueueAnimals({ force }: JobOf<JobName.AnimalQueueAll>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: false });
    if (!isAnimalRecognitionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    const animalIdsWithoutThumbnail = await this.animalRepository.getIdsWithoutThumbnail();
    if (animalIdsWithoutThumbnail.length > 0) {
      await this.jobRepository.queueAll(
        animalIdsWithoutThumbnail.map((id) => ({ name: JobName.AnimalGenerateThumbnail, data: { id } })),
      );
    }

    for await (const assets of batched(this.assetJobRepository.streamForAnimalJob(force))) {
      await this.jobRepository.queueAll(
        assets.map((asset) => ({ name: JobName.AnimalDetect, data: { id: asset.id } })),
      );
    }

    return JobStatus.Success;
  }

  @OnJob({ name: JobName.AnimalDetect, queue: QueueName.AnimalRecognition })
  async handleDetectAnimals({ id }: JobOf<JobName.AnimalDetect>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: true });
    if (!isAnimalRecognitionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    const asset = await this.assetJobRepository.getForAnimals(id);
    if (!asset || !asset.previewFile) {
      return JobStatus.Failed;
    }

    if (asset.visibility === AssetVisibility.Hidden || asset.type !== AssetType.Image) {
      return JobStatus.Skipped;
    }

    const { animalRecognition } = machineLearning;
    const { animals, imageHeight, imageWidth } = await this.machineLearningRepository.detectAnimals(
      asset.previewFile,
      animalRecognition,
    );

    const createdAnimalIds: string[] = [];
    await this.databaseRepository.withLock(DatabaseLock.AnimalRecognition, async () => {
      const assignedAnimalIds: string[] = [];
      const rows = [];
      for (const animal of animals) {
        let animalId = await this.animalRepository.findNearestAnimal(
          asset.ownerId,
          animal.label,
          animal.embedding,
          animalRecognition.maxDistance,
          id,
          [...assignedAnimalIds],
        );
        if (!animalId) {
          ({ id: animalId } = await this.animalRepository.create(asset.ownerId, animal.label));
          createdAnimalIds.push(animalId);
        }
        assignedAnimalIds.push(animalId);
        rows.push({
          assetId: id,
          animalId,
          label: animal.label,
          score: animal.score,
          imageWidth,
          imageHeight,
          boundingBoxX1: Math.round(animal.boundingBox.x1),
          boundingBoxY1: Math.round(animal.boundingBox.y1),
          boundingBoxX2: Math.round(animal.boundingBox.x2),
          boundingBoxY2: Math.round(animal.boundingBox.y2),
          embedding: animal.embedding,
        });
      }

      await this.animalRepository.replaceAssetAnimals(id, rows);
      await this.animalRepository.deleteUnusedAnimals();
    });

    await this.assetRepository.upsertJobStatus({ assetId: id, animalsAt: new Date() });
    if (createdAnimalIds.length > 0) {
      await this.jobRepository.queueAll(
        createdAnimalIds.map((animalId) => ({ name: JobName.AnimalGenerateThumbnail, data: { id: animalId } })),
      );
    }

    this.logger.debug(`Detected ${animals.length} animal(s) in ${id}`);
    return JobStatus.Success;
  }

  @OnJob({ name: JobName.AnimalGenerateThumbnail, queue: QueueName.AnimalRecognition })
  async handleGenerateAnimalThumbnail({ id }: JobOf<JobName.AnimalGenerateThumbnail>): Promise<JobStatus> {
    const data = await this.animalRepository.getDataForThumbnail(id);
    if (!data?.previewPath) {
      return JobStatus.Skipped;
    }

    const { image } = await this.getConfig({ withCache: true });
    using decoded = await this.mediaRepository.decodeImage(data.previewPath, {
      profile: image.colorspace,
      strict: process.env.IMMICH_PROCESS_INVALID_IMAGES !== 'true',
    });

    const thumbnailPath = StorageCore.getAnimalThumbnailPath(data, image.thumbnail.format);
    this.storageCore.ensureFolders(thumbnailPath);

    await this.mediaRepository.generateThumbnail(
      decoded,
      {
        format: image.thumbnail.format,
        quality: image.thumbnail.quality,
        progressive: !!image.thumbnail.progressive,
        effort: image.thumbnail.effort,
        size: ANIMAL_THUMBNAIL_SIZE,
        edits: [
          {
            action: AssetEditAction.Crop,
            parameters: this.getCrop(
              { width: decoded.width, height: decoded.height },
              { width: data.oldWidth, height: data.oldHeight },
              data,
            ),
          },
        ],
        decodingTier: THUMBNAIL_DECODING_TIER,
      },
      thumbnailPath,
    );

    await this.animalRepository.update(id, { thumbnailPath });
    if (data.thumbnailPath && data.thumbnailPath !== thumbnailPath) {
      await this.jobRepository.queue({ name: JobName.FileDelete, data: { files: [data.thumbnailPath] } });
    }

    return JobStatus.Success;
  }

  private getCrop(
    decoded: { width: number; height: number },
    original: { width: number; height: number },
    { x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number },
  ) {
    const scaleX = decoded.width / original.width;
    const scaleY = decoded.height / original.height;
    const left = Math.max(0, Math.min(x1, x2) * scaleX);
    const top = Math.max(0, Math.min(y1, y2) * scaleY);
    const right = Math.min(decoded.width, Math.max(x1, x2) * scaleX);
    const bottom = Math.min(decoded.height, Math.max(y1, y2) * scaleY);

    const padX = (right - left) * 0.05;
    const padY = (bottom - top) * 0.05;
    const x = Math.max(0, Math.floor(left - padX));
    const y = Math.max(0, Math.floor(top - padY));
    return {
      x,
      y,
      width: Math.max(1, Math.min(decoded.width - x, Math.ceil(right + padX - x))),
      height: Math.max(1, Math.min(decoded.height - y, Math.ceil(bottom + padY - y))),
    };
  }

  private async findOrFail(auth: AuthDto, id: string) {
    const animal = await this.animalRepository.getById(id);
    if (!animal) {
      throw new BadRequestException('Animal not found');
    }
    if (animal.ownerId !== auth.user.id) {
      throw new BadRequestException('Animal not found');
    }
    return animal;
  }
}
