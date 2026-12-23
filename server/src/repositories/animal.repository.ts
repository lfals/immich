import { Injectable } from '@nestjs/common';
import { sql, type Insertable, type Kysely, type Updateable } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DummyValue, GenerateSql } from 'src/decorators.js';
import { AssetFileType, AssetVisibility } from 'src/enum.js';
import { DB } from 'src/schema/index.js';
import { AnimalTable } from 'src/schema/tables/animal.table.js';
import { AssetAnimalTable } from 'src/schema/tables/asset-animal.table.js';

export interface AnimalSearchOptions {
  withHidden?: boolean;
  species?: string;
  page: number;
  size: number;
}

@Injectable()
export class AnimalRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  @GenerateSql({ params: [DummyValue.UUID, { page: 1, size: 20 }] })
  async getAll(ownerId: string, options: AnimalSearchOptions) {
    const rows = await this.db
      .selectFrom('animal')
      .innerJoin('asset_animal', 'asset_animal.animalId', 'animal.id')
      .innerJoin('asset', 'asset.id', 'asset_animal.assetId')
      .select([
        'animal.id',
        'animal.name',
        'animal.species',
        'animal.thumbnailPath',
        'animal.isHidden',
        'animal.updatedAt',
      ])
      .select((eb) => eb.fn.count<string>('asset.id').distinct().as('assetCount'))
      .where('animal.ownerId', '=', ownerId)
      .where('asset.deletedAt', 'is', null)
      .where('asset.visibility', '=', AssetVisibility.Timeline)
      .$if(!options.withHidden, (qb) => qb.where('animal.isHidden', '=', false))
      .$if(!!options.species, (qb) => qb.where('animal.species', '=', options.species!))
      .groupBy('animal.id')
      .orderBy('animal.isHidden', 'asc')
      .orderBy((eb) => eb.fn.count('asset.id').distinct(), 'desc')
      .orderBy('animal.name', 'asc')
      .limit(options.size + 1)
      .offset((options.page - 1) * options.size)
      .execute();

    const hasNextPage = rows.length > options.size;
    return {
      hasNextPage,
      items: (hasNextPage ? rows.slice(0, options.size) : rows).map((row) => ({
        ...row,
        assetCount: Number(row.assetCount),
      })),
    };
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  async getTotals(ownerId: string) {
    const result = await this.db
      .selectFrom('animal')
      .select((eb) => [
        eb.fn.countAll<string>().as('total'),
        eb.fn.countAll<string>().filterWhere('animal.isHidden', '=', true).as('hidden'),
      ])
      .where('animal.ownerId', '=', ownerId)
      .where((eb) => eb.exists(eb.selectFrom('asset_animal').whereRef('asset_animal.animalId', '=', 'animal.id')))
      .executeTakeFirstOrThrow();
    return { total: Number(result.total), hidden: Number(result.hidden) };
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  getById(id: string) {
    return this.db
      .selectFrom('animal')
      .select([
        'animal.id',
        'animal.ownerId',
        'animal.name',
        'animal.species',
        'animal.thumbnailPath',
        'animal.isHidden',
        'animal.updatedAt',
      ])
      .select((eb) =>
        eb
          .selectFrom('asset_animal')
          .innerJoin('asset', 'asset.id', 'asset_animal.assetId')
          .select((eb) => eb.fn.count<string>('asset.id').distinct().as('count'))
          .whereRef('asset_animal.animalId', '=', 'animal.id')
          .where('asset.deletedAt', 'is', null)
          .where('asset.visibility', '=', AssetVisibility.Timeline)
          .as('assetCount'),
      )
      .where('animal.id', '=', id)
      .executeTakeFirst();
  }

  @GenerateSql({ params: [DummyValue.UUID, { name: DummyValue.STRING }] })
  async update(id: string, values: Updateable<AnimalTable>) {
    await this.db.updateTable('animal').set(values).where('animal.id', '=', id).execute();
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING] })
  async create(ownerId: string, species: string) {
    return this.db.insertInto('animal').values({ ownerId, species }).returning('animal.id').executeTakeFirstOrThrow();
  }

  @GenerateSql({ params: [DummyValue.UUID, DummyValue.STRING, DummyValue.VECTOR, 0.4, DummyValue.UUID, []] })
  async findNearestAnimal(
    ownerId: string,
    label: string,
    embedding: string,
    maxDistance: number,
    excludeAssetId: string,
    excludeAnimalIds: string[],
  ) {
    const nearest = await this.db
      .selectFrom('asset_animal')
      .innerJoin('asset', 'asset.id', 'asset_animal.assetId')
      .select(['asset_animal.animalId'])
      .select(sql<number>`asset_animal.embedding <=> ${embedding}`.as('distance'))
      .where('asset.ownerId', '=', ownerId)
      .where('asset.deletedAt', 'is', null)
      .where('asset_animal.assetId', '!=', excludeAssetId)
      .where('asset_animal.label', '=', label)
      .where('asset_animal.animalId', 'is not', null)
      .$if(excludeAnimalIds.length > 0, (qb) => qb.where('asset_animal.animalId', 'not in', excludeAnimalIds))
      .orderBy(sql`asset_animal.embedding <=> ${embedding}`)
      .limit(1)
      .executeTakeFirst();

    return nearest && nearest.distance <= maxDistance ? nearest.animalId : undefined;
  }

  @GenerateSql({ params: [DummyValue.UUID, [{ assetId: DummyValue.UUID }]] })
  async replaceAssetAnimals(assetId: string, rows: Insertable<AssetAnimalTable>[]) {
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('asset_animal').where('assetId', '=', assetId).execute();
      if (rows.length > 0) {
        await trx.insertInto('asset_animal').values(rows).execute();
      }
    });
  }

  @GenerateSql()
  async deleteAllAssetAnimals() {
    await sql`truncate ${sql.table('asset_animal')}`.execute(this.db);
  }

  @GenerateSql()
  async getIdsWithoutThumbnail() {
    const rows = await this.db
      .selectFrom('animal')
      .select('animal.id')
      .where('animal.thumbnailPath', '=', '')
      .where((eb) => eb.exists(eb.selectFrom('asset_animal').whereRef('asset_animal.animalId', '=', 'animal.id')))
      .execute();
    return rows.map((row) => row.id);
  }

  @GenerateSql()
  async deleteUnusedAnimals() {
    await this.db
      .deleteFrom('animal')
      .where('animal.name', '=', '')
      .where((eb) =>
        eb.not(eb.exists(eb.selectFrom('asset_animal').whereRef('asset_animal.animalId', '=', 'animal.id'))),
      )
      .execute();
  }

  @GenerateSql({ params: [DummyValue.UUID] })
  getDataForThumbnail(id: string) {
    return this.db
      .selectFrom('animal')
      .innerJoin('asset_animal', 'asset_animal.animalId', 'animal.id')
      .innerJoin('asset', 'asset.id', 'asset_animal.assetId')
      .select([
        'animal.id',
        'animal.ownerId',
        'animal.thumbnailPath',
        'asset_animal.boundingBoxX1 as x1',
        'asset_animal.boundingBoxY1 as y1',
        'asset_animal.boundingBoxX2 as x2',
        'asset_animal.boundingBoxY2 as y2',
        'asset_animal.imageWidth as oldWidth',
        'asset_animal.imageHeight as oldHeight',
      ])
      .select((eb) =>
        eb
          .selectFrom('asset_file')
          .select('asset_file.path')
          .whereRef('asset_file.assetId', '=', 'asset.id')
          .where('asset_file.type', '=', sql.lit(AssetFileType.Preview))
          .where('asset_file.isEdited', '=', sql.lit(false))
          .as('previewPath'),
      )
      .where('animal.id', '=', id)
      .where('asset.deletedAt', 'is', null)
      .orderBy(
        sql`asset_animal."score" * (asset_animal."boundingBoxX2" - asset_animal."boundingBoxX1") * (asset_animal."boundingBoxY2" - asset_animal."boundingBoxY1")`,
        'desc',
      )
      .limit(1)
      .executeTakeFirst();
  }
}
