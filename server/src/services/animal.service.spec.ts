import { AssetType, AssetVisibility, ImmichWorker, JobName, JobStatus } from 'src/enum.js';
import { AnimalService } from 'src/services/animal.service.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { systemConfigStub } from 'test/fixtures/system-config.stub.js';
import { ServiceMocks, makeStream, newTestService } from 'test/utils.js';

const detection = (label: string) => ({
  boundingBox: { x1: 10, y1: 20, x2: 110, y2: 220 },
  embedding: '[1,0]',
  score: 0.9,
  label,
});

describe(AnimalService.name, () => {
  let sut: AnimalService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(AnimalService));

    mocks.config.getWorker.mockReturnValue(ImmichWorker.Microservices);
    mocks.database.withLock.mockImplementation((_, callback) => callback());
    mocks.assetJob.getForAnimals.mockResolvedValue({
      ownerId: 'user-id',
      visibility: AssetVisibility.Timeline,
      type: AssetType.Image,
      previewFile: '/uploads/user-id/thumbs/preview.jpg',
    });
  });

  describe('handleQueueAnimals', () => {
    it('should do nothing if machine learning is disabled', async () => {
      mocks.systemMetadata.get.mockResolvedValue(systemConfigStub.machineLearningDisabled);

      expect(await sut.handleQueueAnimals({ force: false })).toBe(JobStatus.Skipped);
      expect(mocks.assetJob.streamForAnimalJob).not.toHaveBeenCalled();
    });

    it('should queue the thumbnails that are missing', async () => {
      mocks.animal.getIdsWithoutThumbnail.mockResolvedValue(['animal-id']);
      mocks.assetJob.streamForAnimalJob.mockReturnValue(makeStream([]));

      await sut.handleQueueAnimals({ force: false });

      expect(mocks.job.queueAll).toHaveBeenCalledWith([
        { name: JobName.AnimalGenerateThumbnail, data: { id: 'animal-id' } },
      ]);
    });

    it('should queue the assets that have not been processed', async () => {
      const asset = AssetFactory.create();
      mocks.animal.getIdsWithoutThumbnail.mockResolvedValue([]);
      mocks.assetJob.streamForAnimalJob.mockReturnValue(makeStream([asset]));

      await sut.handleQueueAnimals({ force: false });

      expect(mocks.assetJob.streamForAnimalJob).toHaveBeenCalledWith(false);
      expect(mocks.job.queueAll).toHaveBeenCalledWith([{ name: JobName.AnimalDetect, data: { id: asset.id } }]);
    });
  });

  describe('handleDetectAnimals', () => {
    it('should do nothing if machine learning is disabled', async () => {
      mocks.systemMetadata.get.mockResolvedValue(systemConfigStub.machineLearningDisabled);

      expect(await sut.handleDetectAnimals({ id: 'asset-id' })).toBe(JobStatus.Skipped);
      expect(mocks.machineLearning.detectAnimals).not.toHaveBeenCalled();
    });

    it('should fail when the asset has no preview', async () => {
      mocks.assetJob.getForAnimals.mockResolvedValue({
        ownerId: 'user-id',
        visibility: AssetVisibility.Timeline,
        type: AssetType.Image,
        previewFile: null,
      });

      expect(await sut.handleDetectAnimals({ id: 'asset-id' })).toBe(JobStatus.Failed);
    });

    it('should skip hidden assets and videos', async () => {
      mocks.assetJob.getForAnimals.mockResolvedValue({
        ownerId: 'user-id',
        visibility: AssetVisibility.Hidden,
        type: AssetType.Image,
        previewFile: '/preview.jpg',
      });

      expect(await sut.handleDetectAnimals({ id: 'asset-id' })).toBe(JobStatus.Skipped);
      expect(mocks.machineLearning.detectAnimals).not.toHaveBeenCalled();
    });

    it('should join a detection to the animal it matches and create one for the others', async () => {
      mocks.machineLearning.detectAnimals.mockResolvedValue({
        imageWidth: 800,
        imageHeight: 600,
        animals: [detection('cat'), detection('dog')],
      });
      mocks.animal.findNearestAnimal.mockResolvedValueOnce('known-cat').mockResolvedValueOnce(undefined);
      mocks.animal.create.mockResolvedValue({ id: 'new-dog' });

      expect(await sut.handleDetectAnimals({ id: 'asset-id' })).toBe(JobStatus.Success);

      expect(mocks.animal.create).toHaveBeenCalledTimes(1);
      expect(mocks.animal.create).toHaveBeenCalledWith('user-id', 'dog');
      expect(mocks.animal.replaceAssetAnimals).toHaveBeenCalledWith('asset-id', [
        expect.objectContaining({ assetId: 'asset-id', animalId: 'known-cat', label: 'cat', imageWidth: 800 }),
        expect.objectContaining({ assetId: 'asset-id', animalId: 'new-dog', label: 'dog', boundingBoxX2: 110 }),
      ]);
      expect(mocks.job.queueAll).toHaveBeenCalledWith([
        { name: JobName.AnimalGenerateThumbnail, data: { id: 'new-dog' } },
      ]);
      expect(mocks.asset.upsertJobStatus).toHaveBeenCalledWith({
        assetId: 'asset-id',
        animalsAt: expect.any(Date),
      });
    });

    it('should not give two detections of one photo the same animal', async () => {
      mocks.machineLearning.detectAnimals.mockResolvedValue({
        imageWidth: 800,
        imageHeight: 600,
        animals: [detection('cat'), detection('cat')],
      });
      mocks.animal.findNearestAnimal.mockResolvedValueOnce('known-cat').mockResolvedValueOnce(undefined);
      mocks.animal.create.mockResolvedValue({ id: 'second-cat' });

      await sut.handleDetectAnimals({ id: 'asset-id' });

      expect(mocks.animal.findNearestAnimal).toHaveBeenNthCalledWith(2, 'user-id', 'cat', '[1,0]', 0.4, 'asset-id', [
        'known-cat',
      ]);
      expect(mocks.animal.create).toHaveBeenCalledTimes(1);
    });
  });
});
