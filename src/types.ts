/** The kinds of things in the data, each with a file in data/json. */
export type DataKind = 'weapons' | 'armors' | 'spells' | 'traits' | 'backgrounds' | 'items' | 'creatures' | 'personalities'

declare const kindOfId: unique symbol

/**
 * What a thing in the data is known by: its GUID (data/ids). Text, but marked with its kind, so that a trait's can't be
 * used for a spell, or a name for either.
 */
export type EntryId<K extends DataKind> = string & { readonly [kindOfId]: K }

export type StatName = 'Strength' | 'Dexterity' | 'Intelligence' | 'Charisma' | 'Constitution'

/** The four magic values: like stats, next to them. Each is the most charge you can hold in that colour. */
export type MagicName = 'Green magic' | 'Blue magic' | 'Yellow magic' | 'Black magic'

export type MagicColor = 'green' | 'blue' | 'yellow' | 'black'

export type DieSize = 4 | 6 | 8 | 10 | 12

/** From most to least common. Curses have a rarity too: how rare, and how heavy, the curse is. */
export type TraitRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

/**
 * draft: can come up at character creation, drawn or picked. obtainable: can be had in play, when the GM gives it.
 * curse: wholly negative, and can be lifted (the GM decides when). A trait can have any of them.
 */
export type TraitFlag = 'draft' | 'obtainable' | 'curse'

export interface Trait {
  id: EntryId<'traits'>
  name: string
  description: string
  /** The effects as written in the rules. */
  effects: string
  rarity: TraitRarity
  /** In the files, left out means ["draft"]. */
  flags: TraitFlag[]
  /** Changes to stats, magic values or proficiencies, by name, e.g. { Strength: 2 }. */
  mods?: Record<string, number>
  /** Stats or proficiencies held at a value, e.g. Open Book keeps Deception at 0. */
  fixed?: Record<string, number>
  /** Extra energy dice in every fight, e.g. Restless. */
  bonusDice?: DieSize[]
}

/** Childhood: where you grew up. Young adult: what you spent your time on once you were old enough. */
export type BackgroundKind = 'childhood' | 'young adult'

/** What you did before the adventure. Every character has one of each kind. Adds to proficiencies. */
export interface Background {
  id: EntryId<'backgrounds'>
  name: string
  kind: BackgroundKind
  description: string
  /** What it adds, e.g. "+5 Smithing, +2 Crafting". */
  effects: string
  mods: Record<string, number>
}

/** Everyone starts at 0 in every proficiency: the species sets the starting values. */
export interface Proficiency {
  name: string
  covers: string
  /** What a training or tutoring check can be on: the player picks one. A placeholder for now (data/proficiencies). */
  stats: string[]
}

export interface ProficiencyGroup {
  name: string
  proficiencies: Proficiency[]
}

/**
 * What a species starts with, by name: 'Health', 'Movement', stats, magic values and proficiencies, e.g. { Health: 12, Swimming: 5 }.
 * Anything left out starts at 0.
 */
export type SpeciesStart = Record<string, number>

export interface Subspecies {
  name: string
  /** Replaces some of the species' own starting values. */
  start?: SpeciesStart
}

export interface Species {
  name: string
  start: SpeciesStart
  subspecies?: Subspecies[]
}

export type ActionType = 'action' | 'reaction'

export interface RollRequirement {
  /** 'single': one die has to show the number. 'combined': one die, or dice added together. */
  dice: 'single' | 'combined'
  /** The number to reach. Matching is succeeding. */
  min?: number
  /**
   * Needs the opponent's roll plus this instead of a fixed number:
   * 1 = beat their roll (a parry), 0 = matching is enough (a sturdy shield).
   */
  opponentPlus?: number
}

export interface WeaponAction {
  type: ActionType
  name: string
  /** The proficiency it needs: with less, you can't use it yet. */
  unlock: number
  roll: RollRequirement
  perTurn: number | 'unlimited'
  /** What it deals when it hits. Null: it doesn't deal damage, e.g. a parry. */
  damage: number | null
  /** How much of the card's `ammo` it uses up. In the files, left out means one when it deals damage, or else none. */
  ammo: number
  effect: string
  /**
   * Hidden until studied: only a character who studied the card in downtime sees it, and can use it. Others see "it
   * looks like there is more to learn". The card has a `study` then.
   */
  hidden?: boolean
}

/** How far it gets, in meters: data/ranges. */
export type WeaponRange = 'close' | 'reach' | 'short' | 'long'

/** Only on yourself, on whoever you touch, or as far as a weapon. */
export type SpellRange = 'self' | 'touch' | WeaponRange

/** An item, and how many of it. */
export interface ItemCount {
  id: EntryId<'items'>
  count: number
}

/** A weapon or shield card. */
export interface Weapon {
  id: EntryId<'weapons'>
  name: string
  kind: 'weapon' | 'shield'
  /** The proficiency it uses: it unlocks the actions. */
  proficiency: string
  /** A 2-hand weapon can't be used with a shield. */
  hands: 1 | 2
  range: WeaponRange
  /** Towards what someone can carry (Rules/Equipment/Inventory#Weight). */
  weight: number
  /** Items that come with it when it's picked at character creation, e.g. 20 arrows. */
  bundle: ItemCount[]
  /** The item its attacks use up, e.g. arrows. Null: none. */
  ammo: EntryId<'items'> | null
  actions: WeaponAction[]
  /** Can be picked at character creation. In the files, left out means yes: `"start": false` holds it back. */
  start: boolean
  /** Rules under the table, e.g. "Starts every fight loaded." */
  notes?: string[]
  /** Some weapons can be studied in downtime: it unlocks their hidden actions, and may give more. */
  study?: Study
}

export type ArmorType = 'light' | 'medium' | 'heavy'

/** Armor to wear (Rules/Equipment/Armor). In heavy armor you can't dodge. */
export interface Armor {
  id: EntryId<'armors'>
  name: string
  type: ArmorType
  /** What it takes off the damage of an attack that hits (logic/character/armor). In the files, left out goes by its type. */
  points: number
  weight: number
  description: string
  /** Can be picked at character creation. In the files, left out means yes: `"start": false` holds it back. */
  start: boolean
}

/**
 * What studying an item or weapon in downtime takes, and gives (Rules/World Systems/Down Time#Study). A character who
 * passes the check gets it.
 */
export interface Study {
  /** The check to pass: a stat, magic value or proficiency. */
  check: string
  /** How much easier the check is (taken off the d20). Below 0: harder. */
  easier: number
  /** What they learn, as text: anything. Players see it once they've studied it. */
  reward: string
  /** Experience it gives, by proficiency: also how a proficiency at 0 can be learned. */
  experience: Record<string, number>
  /** Spells it lets a character learn, once they've studied it. */
  spells: EntryId<'spells'>[]
  /** For the GM only, e.g. what happens to someone who spends too long with it. Players don't get it. */
  secret: string
}

/** An item (Rules/Equipment/Items): something to carry, find, and maybe study. */
export interface Item {
  id: EntryId<'items'>
  name: string
  /** Towards what someone can carry (Rules/Equipment/Inventory#Weight). Most things weigh nothing: 0. */
  weight: number
  /** What it looks like: what players read. */
  description: string
  /** A medical kit: how much easier it makes the Medicine check it's used up for (Rules/Equipment/Medical Kits). 0: it isn't one. */
  medicine: number
  /** Null: there's nothing to learn from it. */
  study: Study | null
}

/** How whoever a spell is aimed at resists it: a saving throw (Rules/Characters/Checks#Saving throws). */
export interface SpellSave {
  stat: StatName
  /** Goes onto their d20 together with the spell's roll, e.g. -10. Closer to 0 is harder to resist. */
  difficulty: number
  /** Passing it still takes half the damage, rounded down. Otherwise passing it means nothing happens. */
  half: boolean
}

/** A spell (Rules/World Lore/Magic/Spells). Cast with dice and charge: see Rules/Combat/Casting Spells. */
export interface Spell {
  id: EntryId<'spells'>
  name: string
  /** Where it's listed: its kind of magic, or "Mixed" when it needs more than one. */
  group: string
  /** Proficiencies or magic values needed to hold it, e.g. { "Fire magic": 4 }. */
  needs: Record<string, number>
  /** How far it gets. Null: the entry doesn't say. */
  range: SpellRange | null
  /** What it takes to cast, in its colour: the dice it's cast with, and charge for the rest. */
  cost: number
  /** What it deals when it hits. Null: it doesn't deal damage. */
  damage: number | null
  /** Null: it can't be resisted, or isn't aimed at anyone. */
  save: SpellSave | null
  /** Lasts while you hold it, with a locked die. */
  concentration: boolean
  /** How many downtime time units it takes to learn. */
  learnTime: number
  /** Can be picked at character creation. In the files, left out means yes: `"start": false` holds it back. */
  start: boolean
  description: string
}

/**
 * An enemy personality: how the GM plays one enemy, e.g. Cowardly. Loose guidance, not a rule. From
 * Rules/World Systems/Encounters/Enemy Personalities.
 */
export interface Personality {
  id: EntryId<'personalities'>
  name: string
  description: string
}

/**
 * A creature enemies are made from, e.g. a goblin: a cut-down character, its numbers set straight, with no
 * backgrounds, traits or levels. From Rules/World Lore/Other Creatures.
 */
export interface Creature {
  id: EntryId<'creatures'>
  name: string
  /** What it is, how it looks, how it lives. */
  description: string
  health: number
  dice: DieSize[]
  /** The five stats. One that's left out is 0. */
  stats: Record<string, number>
  /** Only the proficiencies it has. */
  proficiencies: Record<string, number>
  /** A weapon card. Null: it fights with its fists (or claws). */
  weapon: EntryId<'weapons'> | null
  shield: EntryId<'weapons'> | null
  /** What it takes off the damage of an attack that hits, as armor does for a character: its hide, or what it wears. */
  armor: number
  notes: string[]
  /** The personalities it can draw at random. None: it draws from all of them. */
  personalities: EntryId<'personalities'>[]
}

/** Something a character can have: from the data, by its id, or only a name and a text, e.g. a letter or some coins. */
export type Thing =
  | { kind: 'items'; id: EntryId<'items'> }
  | { kind: 'weapons'; id: EntryId<'weapons'> }
  | { kind: 'armors'; id: EntryId<'armors'> }
  | { kind: 'other'; name: string; description: string }

/** Something in an inventory, and how many of it. */
export type Carried = Thing & { count: number }

/** What a character wears and holds. */
export interface Gear {
  weapon: EntryId<'weapons'> | null
  shield: EntryId<'weapons'> | null
  armor: EntryId<'armors'> | null
}

/** A die rolled for this turn, on the sheet. */
export interface RolledDie {
  size: DieSize
  value: number
  spent: boolean
  /** From a trait, e.g. Restless. */
  bonus: boolean
  /** Holding a concentration spell: it keeps its number and can't be spent (Play tab, draft). */
  locked?: boolean
}

/** A card the character fights with, and their proficiency with it: what's unlocked. */
export interface EquippedCard {
  /** As this character sees it: hidden actions only once they've studied it. */
  card: Weapon
  level: number
  /** It can be studied, and they haven't yet: "it looks like there is more to learn…" */
  moreToLearn: boolean
}

/**
 * What gets saved. Everything else is worked out from this. Traits, weapons, spells and backgrounds go by id. Older saves
 * have their names: they're read with logic/character/character's `withIds`.
 */
export interface Character {
  id: string
  name: string
  species: string
  /** Backgrounds, or "" when none is picked yet. Older saves had one `background` instead. */
  childhood: EntryId<'backgrounds'> | ''
  youngAdult: EntryId<'backgrounds'> | ''
  traits: EntryId<'traits'>[]
  /**
   * Traits the GM gave in play: they're in `traits` too, but don't count towards the ones picked at character creation.
   * Older saves may not have it.
   */
  givenTraits?: EntryId<'traits'>[]
  levels: number
  dice: DieSize[]
  /** A weapon card. Null: no weapon, you fight with your fists. */
  weapon: EntryId<'weapons'> | null
  /** Only next to a 1-hand weapon. Older saves may not have it. */
  shield?: EntryId<'weapons'> | null
  /** Older saves may not have it. */
  armor?: EntryId<'armors'> | null
  /**
   * What they carry but don't wear or hold (logic/character/inventory). Only in play: a draft has what it would start
   * with, which goes by its weapon and shield.
   */
  inventory?: Carried[]
  /** What they started with, once they wear or hold something else in play: a new character made from them gets that. */
  startGear?: Gear
  /** Spells prepared: the ones the character can cast. Older saves may not have it. */
  spells?: EntryId<'spells'>[]
  /**
   * Spells the character knows beyond the prepared ones: learned in downtime, or known but not prepared. Prepared
   * spells are always known. Changing which known spells are prepared takes downtime.
   */
  known?: EntryId<'spells'>[]
  /** Downtime time units spent learning each spell so far, by its id. Learned spells are taken off. */
  learning?: Record<string, number>
  /** The extra points put into stats and proficiencies at character creation, by name. Older saves may not have it. */
  extraPoints?: Record<string, number>
  /** Experience towards the next level, per proficiency. Older saves may not have it. */
  experience?: Record<string, number>
  /** Levels gained with experience since the character was made, per proficiency. */
  gained?: Record<string, number>
  /** A ready-to-go character a GM gave this player: which campaign, and which of its ready characters. */
  givenBy?: { campaignId: string; readyId: string }
  /** Weapon and shield cards the character studied in downtime: their hidden actions are unlocked. */
  studiedWeapons?: EntryId<'weapons'>[]
  /** The homebrew dataset it was made with, a campaign's (logic/homebrew/homebrew): its traits, weapons and so on. */
  homebrew?: string
  /**
   * The ruleset it was made with, by its hash (logic/rulesets/rulesets): to check quickly that it can join a campaign. Older
   * saves get the Standard ruleset's.
   */
  ruleset?: string
  /**
   * The campaign it's in play in: made in its lobby, or brought there. It can always join that campaign again. Its
   * name is kept to show.
   */
  campaign?: { id: string; name: string }
  createdAt: string
  updatedAt: string
}

/**
 * One line in "where does this number come from":
 * base = what you naturally have, add = a bonus or penalty, set = held at a value, limit = capped.
 */
export interface SourceLine {
  label: string
  amount: number
  kind: 'base' | 'add' | 'set' | 'limit'
}

/** A character's numbers after species, background and traits are applied. */
export interface CharacterSheet {
  stats: Record<StatName, number>
  /** Green, blue, yellow and black magic: the most charge you can hold in each. */
  magic: Record<MagicName, number>
  proficiencies: Record<string, number>
  /** Where each number comes from, by stat, magic value or proficiency name (and "Health" and "Movement"). */
  sources: Record<string, SourceLine[]>
  experience: Record<string, number>
  health: number
  /** How far you move every turn before spending dice on it. From your species. */
  movement: number
  /** Childhood, then young adult: the ones picked. */
  backgrounds: Background[]
  traits: Trait[]
  bonusDice: DieSize[]
  /** Weapon first, then shield. */
  cards: EquippedCard[]
  armor: Armor | null
  /** What everything they have weighs, worn and held things too. */
  weight: number
  /** The most weight they can carry: their Strength. */
  maxWeight: number
  /** Spells prepared: the ones they can cast. */
  spells: Spell[]
  /** Every spell they know, prepared or not. */
  known: Spell[]
  /** How many spells the character can prepare: half their levels, rounded down. */
  spellSlots: number
}
