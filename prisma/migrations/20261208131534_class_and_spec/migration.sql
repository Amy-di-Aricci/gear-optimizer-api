-- CreateEnum
CREATE TYPE "role" AS ENUM ('TANK', 'HEALER', 'DPS_MELEE', 'DPS_RANGED');

-- CreateEnum
CREATE TYPE "main_stat" AS ENUM ('STR', 'AGI', 'INT');

-- CreateEnum
CREATE TYPE "weapon_type" AS ENUM ('DAGGER', 'FIST', 'AXE1H', 'MACE1H', 'SWORD1H', 'WARGLAIVE', 'WAND', 'POLEARM', 'STAFF', 'AXE2H', 'MACE2H', 'SWORD2H', 'BOW', 'CROSSBOW', 'GUN');

-- CreateEnum
CREATE TYPE "offhand_type" AS ENUM ('SHIELD', 'OFFHAND');

-- CreateTable
CREATE TABLE "character_class" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "blizzard_class_id" INTEGER NOT NULL,

    CONSTRAINT "character_class_pkey" PRIMARY KEY ("id")
);

-- Hand-written: Prisma creates list columns as nullable, so NOT NULL on
-- weapon_types and offhand_types below is added by hand. A spec always has a list
-- (empty when it can't use an off-hand), so NULL would only hide a bug.

-- CreateTable
CREATE TABLE "spec" (
    "id" SERIAL NOT NULL,
    "blizzard_spec_id" INTEGER NOT NULL,
    "class_id" INTEGER NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "role" "role" NOT NULL,
    "main_stat" "main_stat" NOT NULL,
    "weapon_types" "weapon_type"[] NOT NULL,
    "offhand_types" "offhand_type"[] NOT NULL,

    CONSTRAINT "spec_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "character_class_name_key" ON "character_class"("name");

-- CreateIndex
CREATE UNIQUE INDEX "character_class_blizzard_class_id_key" ON "character_class"("blizzard_class_id");

-- CreateIndex
CREATE UNIQUE INDEX "spec_blizzard_spec_id_key" ON "spec"("blizzard_spec_id");

-- CreateIndex
CREATE UNIQUE INDEX "spec_class_id_name_key" ON "spec"("class_id", "name");

-- AddForeignKey
ALTER TABLE "spec" ADD CONSTRAINT "spec_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "character_class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
