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
  effect: string
  /**
   * Hidden until studied: only a character who studied the card in downtime sees it, and can use it. Others see "it
   * looks like there is more to learn". The card has a `study` then.
   */
  hidden?: boolean
}

export type WeaponRange = 'close' | 'reach' | 'short' | 'long'

/** A weapon or shield card. */
export interface Weapon {
  name: string
  kind: 'weapon' | 'shield'
  /** The proficiency it uses: it unlocks the actions. */
  proficiency: string
  /** A 2-hand weapon can't be used with a shield. */
  hands: 1 | 2
  range: WeaponRange
  actions: WeaponAction[]
  /** Can be picked at character creation. In the files, left out means yes: `"start": false` holds it back. */
  start: boolean
  /** Rules under the table, e.g. "Starts every fight loaded." */
  notes?: string[]
  /** Some weapons can be studied in downtime: it unlocks their hidden actions, and may give more. */
  study?: Study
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
  spells: string[]
  /** For the GM only, e.g. what happens to someone who spends too long with it. Players don't get it. */
  secret: string
}

/** An item (Rules/Equipment/Items): something to carry, find, and maybe study. */
export interface Item {
  name: string
  /** In kilograms. */
  weight: number
  /** What it looks like: what players read. */
  description: string
  /** Null: there's nothing to learn from it. */
  study: Study | null
}

/** A spell (Rules/World Lore/Magic/Spells). Cast with charge: see Rules/Combat/Casting Spells. */
export interface Spell {
  name: string
  /** Where it's listed: its kind of magic, or "Mixed" when it needs more than one. */
  group: string
  /** Proficiencies or magic values needed to hold it, e.g. { "Fire magic": 4 }. */
  needs: Record<string, number>
  /** The charge it takes to cast, in its colour. */
  cost: number
  /** What it deals when it hits. Null: it doesn't deal damage. */
  damage: number | null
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
  name: string
  description: string
}

/**
 * A creature enemies are made from, e.g. a goblin: a cut-down character, its numbers set straight, with no
 * backgrounds, traits or levels. From Rules/World Lore/Other Creatures.
 */
export interface Creature {
  name: string
  /** What it is, how it looks, how it lives. */
  description: string
  health: number
  dice: DieSize[]
  /** The five stats. One that's left out is 0. */
  stats: Record<string, number>
  /** Only the proficiencies it has. */
  proficiencies: Record<string, number>
  /** A weapon card's name. Null: it fights with its fists (or claws). */
  weapon: string | null
  shield: string | null
  notes: string[]
  /** The personalities it can draw at random, by name. None: it draws from all of them. */
  personalities: string[]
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

/** What gets saved. Everything else is worked out from this. */
export interface Character {
  id: string
  name: string
  species: string
  /** Background names from the list, or "" when none is picked yet. Older saves had one `background` instead. */
  childhood: string
  youngAdult: string
  traits: string[]
  /**
   * Traits the GM gave in play, by name: they're in `traits` too, but don't count towards the ones picked at
   * character creation. Older saves may not have it.
   */
  givenTraits?: string[]
  levels: number
  dice: DieSize[]
  /** A weapon card's name. Null: no weapon, you fight with your fists. */
  weapon: string | null
  /** Only next to a 1-hand weapon. Older saves may not have it. */
  shield?: string | null
  /** Spells prepared, by name: the ones the character can cast. Older saves may not have it. */
  spells?: string[]
  /**
   * Spells the character knows, by name, beyond the prepared ones: learned in downtime, or known but not prepared.
   * Prepared spells are always known. Changing which known spells are prepared takes downtime.
   */
  known?: string[]
  /** Downtime time units spent learning each spell so far, by name. Learned spells are taken off. */
  learning?: Record<string, number>
  /** The extra points put into stats and proficiencies at character creation, by name. Older saves may not have it. */
  extraPoints?: Record<string, number>
  /** Experience towards the next level, per proficiency. Older saves may not have it. */
  experience?: Record<string, number>
  /** Levels gained with experience since the character was made, per proficiency. */
  gained?: Record<string, number>
  /** A ready-to-go character a GM gave this player: which campaign, and which of its ready characters. */
  givenBy?: { campaignId: string; readyId: string }
  /** Weapon and shield cards the character studied in downtime, by name: their hidden actions are unlocked. */
  studiedWeapons?: string[]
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
  /** Spells prepared: the ones they can cast. */
  spells: Spell[]
  /** Every spell they know, prepared or not. */
  known: Spell[]
  /** How many spells the character can prepare: half their levels, rounded down. */
  spellSlots: number
}
