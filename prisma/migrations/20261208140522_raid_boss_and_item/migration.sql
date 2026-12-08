-- CreateEnum
CREATE TYPE "item_slot" AS ENUM ('HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER', 'TRINKET', 'MAINHAND', 'OFFHAND', 'TWOHAND');

-- CreateEnum
CREATE TYPE "armor_type" AS ENUM ('CLOTH', 'LEATHER', 'MAIL', 'PLATE');

-- CreateEnum
CREATE TYPE "secondary_stat" AS ENUM ('CRIT', 'HASTE', 'VERS', 'MASTERY');

-- CreateEnum
CREATE TYPE "imported_from" AS ENUM ('PRE_RELEASE', 'RETAIL', 'MANUAL');

-- CreateTable
CREATE TABLE "raid_boss" (
    "id" SERIAL NOT NULL,
    "instance_id" INTEGER NOT NULL,
    "instance_type" "instance_type" NOT NULL DEFAULT 'RAID',
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "blizzard_encounter_id" INTEGER,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "raid_boss_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_source" (
    "id" SERIAL NOT NULL,
    "type" "instance_type" NOT NULL,
    "instance_id" INTEGER,
    "instance_type" "instance_type",
    "raid_boss_id" INTEGER,

    CONSTRAINT "item_source_pkey" PRIMARY KEY ("id")
);

-- Hand-written: NOT NULL on the list columns below (Prisma creates them
-- nullable). Non-trinkets store an empty roles list, not NULL.
-- CreateTable
CREATE TABLE "item" (
    "id" INTEGER NOT NULL,
    "source_id" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "img_id" VARCHAR(255),
    "slot" "item_slot" NOT NULL,
    "armor_type" "armor_type",
    "weapon_type" "weapon_type",
    "offhand_type" "offhand_type",
    "main_stats" "main_stat"[] NOT NULL,
    "secondary_stats" "secondary_stat"[] NOT NULL,
    "roles" "role"[] NOT NULL,
    "special_effect" TEXT,
    "imported_from" "imported_from" NOT NULL,
    "source_payload" JSONB,

    CONSTRAINT "item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "raid_boss_code_key" ON "raid_boss"("code");

-- CreateIndex
CREATE UNIQUE INDEX "raid_boss_blizzard_encounter_id_key" ON "raid_boss"("blizzard_encounter_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_source_instance_id_key" ON "item_source"("instance_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_source_raid_boss_id_key" ON "item_source"("raid_boss_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_source_instance_id_instance_type_key" ON "item_source"("instance_id", "instance_type");

-- CreateIndex
CREATE UNIQUE INDEX "instance_id_type_key" ON "instance"("id", "type");

-- AddForeignKey
ALTER TABLE "raid_boss" ADD CONSTRAINT "raid_boss_instance_id_instance_type_fkey" FOREIGN KEY ("instance_id", "instance_type") REFERENCES "instance"("id", "type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_source" ADD CONSTRAINT "item_source_instance_id_instance_type_fkey" FOREIGN KEY ("instance_id", "instance_type") REFERENCES "instance"("id", "type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_source" ADD CONSTRAINT "item_source_raid_boss_id_fkey" FOREIGN KEY ("raid_boss_id") REFERENCES "raid_boss"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item" ADD CONSTRAINT "item_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "item_source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Hand-written ─────────────
-- Prisma can't express these (docs/data-model.md#implementing-in-prisma).
-- CHECKs are written so they never evaluate to NULL, which would let a row
-- through.

-- With the composite FK above, a boss can only belong to a RAID instance.
ALTER TABLE "raid_boss" ADD CONSTRAINT "raid_boss_in_raid"
  CHECK ("instance_type" = 'RAID');

-- A source is a dungeon or a raid boss, never both. A dungeon source pins
-- instance_type to DUNGEON, so its composite FK can't point at a raid.
ALTER TABLE "item_source" ADD CONSTRAINT "item_source_dungeon_or_raid_boss" CHECK (
  CASE "type"
    WHEN 'DUNGEON' THEN "instance_id" IS NOT NULL AND "instance_type" IS NOT NULL
                        AND "instance_type" = 'DUNGEON' AND "raid_boss_id" IS NULL
    WHEN 'RAID'    THEN "raid_boss_id" IS NOT NULL
                        AND "instance_id" IS NULL AND "instance_type" IS NULL
    ELSE false
  END
);

ALTER TABLE "item" ADD CONSTRAINT "item_type_columns_match_slot" CHECK (
  CASE
    WHEN "slot" IN ('HEAD', 'SHOULDER', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET')
      THEN "armor_type" IS NOT NULL AND "weapon_type" IS NULL AND "offhand_type" IS NULL
    WHEN "slot" IN ('MAINHAND', 'TWOHAND')
      THEN "weapon_type" IS NOT NULL AND "armor_type" IS NULL AND "offhand_type" IS NULL
    WHEN "slot" = 'OFFHAND'
      THEN "offhand_type" IS NOT NULL AND "armor_type" IS NULL AND "weapon_type" IS NULL
    ELSE num_nonnulls("armor_type", "weapon_type", "offhand_type") = 0  -- NECK, FINGER, BACK, TRINKET
  END
);

-- MAINHAND holds one-handed weapons and wands, TWOHAND two-handed and ranged.
ALTER TABLE "item" ADD CONSTRAINT "item_weapon_type_matches_slot" CHECK (
  "weapon_type" IS NULL
  OR ("slot" = 'MAINHAND' AND "weapon_type" IN ('DAGGER', 'FIST', 'AXE1H', 'MACE1H', 'SWORD1H', 'WARGLAIVE', 'WAND'))
  OR ("slot" = 'TWOHAND' AND "weapon_type" IN ('POLEARM', 'STAFF', 'AXE2H', 'MACE2H', 'SWORD2H', 'BOW', 'CROSSBOW', 'GUN'))
);

-- Trinkets have at least one role; every other slot has none.
ALTER TABLE "item" ADD CONSTRAINT "item_roles_only_on_trinkets"
  CHECK (("slot" = 'TRINKET') = (cardinality("roles") > 0));
