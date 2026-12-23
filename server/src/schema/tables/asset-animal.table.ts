import {
  Column,
  CreateDateColumn,
  ForeignKeyColumn,
  PrimaryGeneratedColumn,
  Table,
  Timestamp,
  type Generated,
} from '@immich/sql-tools';
import { AnimalTable } from 'src/schema/tables/animal.table.js';
import { AssetTable } from 'src/schema/tables/asset.table.js';

@Table('asset_animal')
export class AssetAnimalTable {
  @PrimaryGeneratedColumn()
  id!: Generated<string>;

  @ForeignKeyColumn(() => AssetTable, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  assetId!: string;

  @ForeignKeyColumn(() => AnimalTable, { onDelete: 'SET NULL', onUpdate: 'CASCADE', nullable: true })
  animalId!: string | null;

  @Column({ type: 'character varying' })
  label!: string;

  @Column({ type: 'real' })
  score!: number;

  @Column({ type: 'integer' })
  imageWidth!: number;

  @Column({ type: 'integer' })
  imageHeight!: number;

  @Column({ type: 'integer' })
  boundingBoxX1!: number;

  @Column({ type: 'integer' })
  boundingBoxY1!: number;

  @Column({ type: 'integer' })
  boundingBoxX2!: number;

  @Column({ type: 'integer' })
  boundingBoxY2!: number;

  @Column({ type: 'vector', length: 384, synchronize: false })
  embedding!: string;

  @CreateDateColumn()
  createdAt!: Generated<Timestamp>;
}
