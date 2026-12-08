// Hand-written data the legacy frontend never had: Blizzard's playable class
// and specialization IDs (what the Battle.net profile API returns as
// playable_class.id and active_spec.id) and display names. Keyed by the
// frontend's class and spec codes. Source: warcraft.wiki.gg/wiki/SpecializationID
// and /wiki/ClassId. The seed fails if a frontend class or spec is missing here.

export const CLASSES: Record<
  string,
  { blizzardClassId: number; name: string }
> = {
  WARRIOR: { blizzardClassId: 1, name: 'Warrior' },
  PALADIN: { blizzardClassId: 2, name: 'Paladin' },
  HUNTER: { blizzardClassId: 3, name: 'Hunter' },
  ROGUE: { blizzardClassId: 4, name: 'Rogue' },
  PRIEST: { blizzardClassId: 5, name: 'Priest' },
  DEATH_KNIGHT: { blizzardClassId: 6, name: 'Death Knight' },
  SHAMAN: { blizzardClassId: 7, name: 'Shaman' },
  MAGE: { blizzardClassId: 8, name: 'Mage' },
  WARLOCK: { blizzardClassId: 9, name: 'Warlock' },
  MONK: { blizzardClassId: 10, name: 'Monk' },
  DRUID: { blizzardClassId: 11, name: 'Druid' },
  DEMON_HUNTER: { blizzardClassId: 12, name: 'Demon Hunter' },
  EVOKER: { blizzardClassId: 13, name: 'Evoker' },
};

export const SPECS: Record<string, { blizzardSpecId: number; name: string }> = {
  // Warrior
  ARMS: { blizzardSpecId: 71, name: 'Arms' },
  FURY: { blizzardSpecId: 72, name: 'Fury' },
  PROT_W: { blizzardSpecId: 73, name: 'Protection' },
  // Paladin
  HOLY_PALADIN: { blizzardSpecId: 65, name: 'Holy' },
  PROT_P: { blizzardSpecId: 66, name: 'Protection' },
  RETRI: { blizzardSpecId: 70, name: 'Retribution' },
  // Hunter
  BM: { blizzardSpecId: 253, name: 'Beast Mastery' },
  MM: { blizzardSpecId: 254, name: 'Marksmanship' },
  SURVI: { blizzardSpecId: 255, name: 'Survival' },
  // Rogue
  ASSA: { blizzardSpecId: 259, name: 'Assassination' },
  OUTLAW: { blizzardSpecId: 260, name: 'Outlaw' },
  SUB: { blizzardSpecId: 261, name: 'Subtlety' },
  // Priest
  DISCI: { blizzardSpecId: 256, name: 'Discipline' },
  HOLY_PRIEST: { blizzardSpecId: 257, name: 'Holy' },
  SHADOW: { blizzardSpecId: 258, name: 'Shadow' },
  // Death Knight
  BLOOD: { blizzardSpecId: 250, name: 'Blood' },
  FROST_DK: { blizzardSpecId: 251, name: 'Frost' },
  UNHOLY: { blizzardSpecId: 252, name: 'Unholy' },
  // Shaman (the frontend's code for Enhancement is ENCH)
  ELE: { blizzardSpecId: 262, name: 'Elemental' },
  ENCH: { blizzardSpecId: 263, name: 'Enhancement' },
  RESTO_S: { blizzardSpecId: 264, name: 'Restoration' },
  // Mage
  ARCANE: { blizzardSpecId: 62, name: 'Arcane' },
  FIRE: { blizzardSpecId: 63, name: 'Fire' },
  FROST_M: { blizzardSpecId: 64, name: 'Frost' },
  // Warlock
  AFFLI: { blizzardSpecId: 265, name: 'Affliction' },
  DEMO: { blizzardSpecId: 266, name: 'Demonology' },
  DESTRO: { blizzardSpecId: 267, name: 'Destruction' },
  // Monk
  BREW: { blizzardSpecId: 268, name: 'Brewmaster' },
  WW: { blizzardSpecId: 269, name: 'Windwalker' },
  MIST: { blizzardSpecId: 270, name: 'Mistweaver' },
  // Druid
  BALANCE: { blizzardSpecId: 102, name: 'Balance' },
  FERAL: { blizzardSpecId: 103, name: 'Feral' },
  GUARDIAN: { blizzardSpecId: 104, name: 'Guardian' },
  RESTO_D: { blizzardSpecId: 105, name: 'Restoration' },
  // Demon Hunter
  HAVOC: { blizzardSpecId: 577, name: 'Havoc' },
  VENG: { blizzardSpecId: 581, name: 'Vengeance' },
  DEVOURER: { blizzardSpecId: 1480, name: 'Devourer' },
  // Evoker
  DEVA: { blizzardSpecId: 1467, name: 'Devastation' },
  PRESERV: { blizzardSpecId: 1468, name: 'Preservation' },
  AUG: { blizzardSpecId: 1473, name: 'Augmentation' },
};
