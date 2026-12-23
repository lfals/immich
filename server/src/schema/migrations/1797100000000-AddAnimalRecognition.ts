import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE TABLE "animal" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "ownerId" uuid NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updateId" uuid NOT NULL DEFAULT immich_uuid_v7(),
    "name" character varying NOT NULL DEFAULT '',
    "species" character varying NOT NULL DEFAULT '',
    "thumbnailPath" character varying NOT NULL DEFAULT '',
    "isHidden" boolean NOT NULL DEFAULT false
  );`.execute(db);
  await sql`ALTER TABLE "animal" ADD CONSTRAINT "animal_pkey" PRIMARY KEY ("id");`.execute(db);
  await sql`ALTER TABLE "animal" ADD CONSTRAINT "animal_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE;`.execute(
    db,
  );
  await sql`CREATE INDEX "animal_ownerId_idx" ON "animal" ("ownerId")`.execute(db);
  await sql`CREATE INDEX "animal_updateId_idx" ON "animal" ("updateId")`.execute(db);
  await sql`CREATE TRIGGER "animal_updatedAt"
  BEFORE UPDATE ON "animal"
  FOR EACH ROW
  EXECUTE FUNCTION updated_at();`.execute(db);

  await sql`CREATE TABLE "asset_animal" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "assetId" uuid NOT NULL,
    "animalId" uuid,
    "label" character varying NOT NULL,
    "score" real NOT NULL,
    "imageWidth" integer NOT NULL,
    "imageHeight" integer NOT NULL,
    "boundingBoxX1" integer NOT NULL,
    "boundingBoxY1" integer NOT NULL,
    "boundingBoxX2" integer NOT NULL,
    "boundingBoxY2" integer NOT NULL,
    "embedding" vector(384) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now()
  );`.execute(db);
  await sql`ALTER TABLE "asset_animal" ADD CONSTRAINT "asset_animal_pkey" PRIMARY KEY ("id");`.execute(db);
  await sql`ALTER TABLE "asset_animal" ADD CONSTRAINT "asset_animal_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "asset" ("id") ON UPDATE CASCADE ON DELETE CASCADE;`.execute(
    db,
  );
  await sql`ALTER TABLE "asset_animal" ADD CONSTRAINT "asset_animal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "animal" ("id") ON UPDATE CASCADE ON DELETE SET NULL;`.execute(
    db,
  );
  await sql`CREATE INDEX "asset_animal_assetId_idx" ON "asset_animal" ("assetId")`.execute(db);
  await sql`CREATE INDEX "asset_animal_animalId_idx" ON "asset_animal" ("animalId")`.execute(db);

  await sql`ALTER TABLE "asset_job_status" ADD "animalsAt" timestamp with time zone;`.execute(db);
  await sql`INSERT INTO "migration_overrides" ("name", "value") VALUES ('trigger_animal_updatedAt', '{"type":"trigger","name":"animal_updatedAt","sql":"CREATE OR REPLACE TRIGGER \\"animal_updatedAt\\"\\n  BEFORE UPDATE ON \\"animal\\"\\n  FOR EACH ROW\\n  EXECUTE FUNCTION updated_at();"}'::jsonb);`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DELETE FROM "migration_overrides" WHERE "name" = 'trigger_animal_updatedAt';`.execute(db);
  await sql`ALTER TABLE "asset_job_status" DROP COLUMN "animalsAt";`.execute(db);
  await sql`DROP TABLE "asset_animal";`.execute(db);
  await sql`DROP TABLE "animal";`.execute(db);
}
