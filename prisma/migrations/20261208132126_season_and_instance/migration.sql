-- CreateEnum
CREATE TYPE "instance_type" AS ENUM ('DUNGEON', 'RAID');

-- CreateEnum
CREATE TYPE "season_status" AS ENUM ('ACTIVE', 'FROZEN');

-- CreateTable
CREATE TABLE "expansion" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "image_key" VARCHAR(255),
    "slim_image_key" VARCHAR(255),
    "sort_order" INTEGER NOT NULL,
    "max_level" INTEGER NOT NULL,

    CONSTRAINT "expansion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "season" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "expansion_id" INTEGER NOT NULL,
    "short_name" VARCHAR(64) NOT NULL,
    "tier_name" VARCHAR(128),
    "image_key" VARCHAR(255),
    "starts_at" TIMESTAMPTZ,
    "ends_at" TIMESTAMPTZ,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "status" "season_status" NOT NULL DEFAULT 'ACTIVE',
    "freeze_at" TIMESTAMPTZ,

    CONSTRAINT "season_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instance" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "type" "instance_type" NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "short_name" VARCHAR(64),
    "blizzard_journal_id" INTEGER,
    "image_key" VARCHAR(255),

    CONSTRAINT "instance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "season_instance" (
    "season_id" INTEGER NOT NULL,
    "instance_id" INTEGER NOT NULL,

    CONSTRAINT "season_instance_pkey" PRIMARY KEY ("season_id","instance_id")
);

-- CreateTable
CREATE TABLE "data_version" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "version" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "data_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expansion_code_key" ON "expansion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "season_code_key" ON "season"("code");

-- CreateIndex
CREATE UNIQUE INDEX "instance_code_key" ON "instance"("code");

-- CreateIndex
CREATE UNIQUE INDEX "instance_blizzard_journal_id_key" ON "instance"("blizzard_journal_id");

-- AddForeignKey
ALTER TABLE "season" ADD CONSTRAINT "season_expansion_id_fkey" FOREIGN KEY ("expansion_id") REFERENCES "expansion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "season_instance" ADD CONSTRAINT "season_instance_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "season_instance" ADD CONSTRAINT "season_instance_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "instance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Hand-written ─────────────
-- Prisma can't express these (docs/data-model.md#implementing-in-prisma).
-- CHECKs are written so they never evaluate to NULL, which would let a row
-- through.

-- Exactly one current season: at most one row may have is_current = true.
CREATE UNIQUE INDEX "season_one_current" ON "season" ("is_current") WHERE "is_current";

ALTER TABLE "season" ADD CONSTRAINT "season_current_not_frozen"
  CHECK (NOT ("is_current" AND "status" = 'FROZEN'));

ALTER TABLE "season" ADD CONSTRAINT "season_ends_after_start"
  CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at");

-- data_version is a single row, created here and only ever updated.
ALTER TABLE "data_version" ADD CONSTRAINT "data_version_single_row" CHECK ("id" = 1);

INSERT INTO "data_version" ("id", "version") VALUES (1, 0);
