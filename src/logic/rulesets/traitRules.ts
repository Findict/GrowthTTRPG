import {
  RARITIES,
  TRAIT_CHANCES,
  TRAIT_DRAW,
  TRAIT_PICK,
  TRAIT_PICK_FROM_ALL,
  TRAIT_RANDOM_COUNT,
  TRAIT_RARITY_DRAFT,
  TRAIT_RARITY_DRAW,
  TRAIT_RARITY_PICK,
} from '@/data/rules'
import type { Trait, TraitRarity } from '@/types'

// How players get their traits at character creation: the draft modes. A campaign picks one and its numbers
// (Rules/Characters/Character Creation/_Character Creation#Traits). Only Draft traits come up, and every trait of the
// same rarity is as likely as the others.

export type TraitMode = 'random-draft' | 'pick' | 'rarity-draft' | 'random-draw' | 'rarity-draw' | 'total-random'

/** A number for each rarity. */
export type PerRarity = Record<TraitRarity, number>

export interface TraitRules {
  mode: TraitMode
  /** Random draft: draw this many random traits, and pick `pick` of them. */
  draw: number
  pick: number
  /** Pick from all: pick this many from every Draft trait. */
  pickFromAll: number
  /** Rarity separated draft: draw this many of each rarity, and pick `rarityPick` of them all. */
  rarityDraft: PerRarity
  rarityPick: number
  /** Random draw: this many random traits, no choice. */
  randomCount: number
  /** Random rarity draw: this many random traits of each rarity, no choice. */
  rarityDraw: PerRarity
  /**
   * The chance of each trait, by rarity, in percent. Total random: each trait's own chance of being given. Random
   * draft and Random draw: how likely each trait is to be drawn, compared to the others.
   */
  chances: PerRarity
}

export const TRAIT_MODES: { mode: TraitMode; label: string; help: string }[] = [
  { mode: 'random-draft', label: 'Random draft', help: 'Players draw random traits, and pick some of them.' },
  { mode: 'pick', label: 'Pick from all', help: 'Players pick from every Draft trait.' },
  {
    mode: 'rarity-draft',
    label: 'Rarity separated draft',
    help: 'Players draw a set number of traits of each rarity, and pick some of them all.',
  },
  { mode: 'random-draw', label: 'Random draw', help: 'Players get a set number of random traits. No choice.' },
  {
    mode: 'rarity-draw',
    label: 'Random rarity draw',
    help: 'Players get a set number of random traits of each rarity. No choice.',
  },
  {
    mode: 'total-random',
    label: 'Total random',
    help: 'Every Draft trait has its own chance of being given: players get any number of traits, maybe none. No choice.',
  },
]

export const DEFAULT_TRAIT_RULES: TraitRules = {
  mode: 'random-draft',
  draw: TRAIT_DRAW,
  pick: TRAIT_PICK,
  pickFromAll: TRAIT_PICK_FROM_ALL,
  rarityDraft: { ...TRAIT_RARITY_DRAFT },
  rarityPick: TRAIT_RARITY_PICK,
  randomCount: TRAIT_RANDOM_COUNT,
  rarityDraw: { ...TRAIT_RARITY_DRAW },
  chances: { ...TRAIT_CHANCES },
}

/** The most traits drawn, picked or given: a sensible number, whatever a setting or another browser says. */
export const MAX_TRAIT_DRAW = 30

const RARITY_LIST = RARITIES.map((r) => r.rarity)

export const modeLabel = (mode: TraitMode) => TRAIT_MODES.find((m) => m.mode === mode)?.label ?? mode

/** Whether players pick from what they get. Otherwise, what they draw is what they get. */
export const hasChoice = (mode: TraitMode) => mode === 'random-draft' || mode === 'pick' || mode === 'rarity-draft'

/** Whether traits are drawn at random: a draw that can be done again, or a reroll asked for. */
export const isDrawn = (mode: TraitMode) => mode !== 'pick'

/** How many traits players pick. Null when they don't pick: the draw is what they get. */
export function pickCount(rules: TraitRules): number | null {
  switch (rules.mode) {
    case 'random-draft':
      return rules.pick
    case 'pick':
      return rules.pickFromAll
    case 'rarity-draft':
      return rules.rarityPick
    default:
      return null
  }
}

const sum = (counts: PerRarity) => RARITY_LIST.reduce((total, rarity) => total + counts[rarity], 0)

function whole(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value))
  return value !== null && value !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** A percentage, to two decimals: 0.3 stays 0.3. */
function percent(value: unknown, fallback: number): number {
  const n = Number(value)
  return value !== null && value !== '' && Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 100) / 100)) : fallback
}

function perRarity(value: unknown, fallback: PerRarity, read: (v: unknown, fallback: number) => number): PerRarity {
  const given = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  return Object.fromEntries(RARITY_LIST.map((rarity) => [rarity, read(given[rarity], fallback[rarity])])) as PerRarity
}

/**
 * Trait rules from an older save or another browser, made sensible. `old`: an older campaign's "draw n, pick m",
 * from before there were draft modes.
 */
export function checkedTraitRules(value: unknown, old: { traitDraw?: unknown; traitPick?: unknown } = {}): TraitRules {
  const given = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof TraitRules, unknown>>
  const d = DEFAULT_TRAIT_RULES
  const count = (v: unknown, fallback: number) => whole(v, 0, MAX_TRAIT_DRAW, fallback)
  const draw = whole(given.draw ?? old.traitDraw, 1, MAX_TRAIT_DRAW, d.draw)
  const rarityDraft = perRarity(given.rarityDraft, d.rarityDraft, count)
  const mode = TRAIT_MODES.some((m) => m.mode === given.mode) ? (given.mode as TraitMode) : d.mode
  return {
    mode,
    draw,
    pick: whole(given.pick ?? old.traitPick, 0, draw, Math.min(d.pick, draw)),
    pickFromAll: whole(given.pickFromAll, 0, MAX_TRAIT_DRAW, d.pickFromAll),
    rarityDraft,
    rarityPick: whole(given.rarityPick, 0, sum(rarityDraft), Math.min(d.rarityPick, sum(rarityDraft))),
    randomCount: whole(given.randomCount, 0, MAX_TRAIT_DRAW, d.randomCount),
    rarityDraw: perRarity(given.rarityDraw, d.rarityDraw, count),
    chances: perRarity(given.chances, d.chances, percent),
  }
}

/**
 * Only what the mode uses, e.g. a random draft's draw, pick and chances: for a ruleset's hash (logic/rulesets/rulesets), so two
 * rules that work the same are the same, whatever numbers the other modes were left at.
 */
export function usedTraitRules(rules: TraitRules): Partial<TraitRules> {
  const { mode } = rules
  switch (mode) {
    case 'random-draft':
      return { mode, draw: rules.draw, pick: rules.pick, chances: rules.chances }
    case 'pick':
      return { mode, pickFromAll: rules.pickFromAll }
    case 'rarity-draft':
      return { mode, rarityDraft: rules.rarityDraft, rarityPick: rules.rarityPick }
    case 'random-draw':
      return { mode, randomCount: rules.randomCount, chances: rules.chances }
    case 'rarity-draw':
      return { mode, rarityDraw: rules.rarityDraw }
    case 'total-random':
      return { mode, chances: rules.chances }
  }
}

/** "8 Common, 5 Uncommon and 1 Legendary": the rarities with any. */
export function describeCounts(counts: PerRarity): string {
  const parts = RARITIES.filter(({ rarity }) => counts[rarity] > 0).map(({ rarity, label }) => `${counts[rarity]} ${label}`)
  if (parts.length === 0) return 'none'
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** What players do, in short: "draw 10 random traits and pick 3". */
export function describeTraitRules(rules: TraitRules): string {
  switch (rules.mode) {
    case 'random-draft':
      return `draw ${rules.draw} random traits and pick ${rules.pick}`
    case 'pick':
      return `pick ${rules.pickFromAll} from all traits`
    case 'rarity-draft':
      return `draw ${describeCounts(rules.rarityDraft)} traits and pick ${rules.rarityPick}`
    case 'random-draw':
      return `get ${rules.randomCount} random traits`
    case 'rarity-draw':
      return `get random traits: ${describeCounts(rules.rarityDraw)}`
    case 'total-random':
      return 'get any number of random traits: total random'
  }
}

// ---------- Drawing ----------

/** A number from 0 up to 1, like Math.random. */
export type Random = () => number

/** Draws `count` traits without repeats. Each is as likely as its rarity's chance; a chance of 0 is never drawn. */
function weightedDraw(pool: readonly Trait[], count: number, chances: PerRarity, random: Random): Trait[] {
  const left = pool.filter((trait) => chances[trait.rarity] > 0)
  const drawn: Trait[] = []
  while (drawn.length < count && left.length > 0) {
    const total = left.reduce((total, trait) => total + chances[trait.rarity], 0)
    let roll = random() * total
    let index = left.findIndex((trait) => (roll -= chances[trait.rarity]) < 0)
    if (index === -1) index = left.length - 1
    drawn.push(...left.splice(index, 1))
  }
  return drawn
}

/** Draws so many of each rarity, all as likely. Fewer when a rarity doesn't have that many. */
function rarityDraw(pool: readonly Trait[], counts: PerRarity, random: Random): Trait[] {
  return RARITY_LIST.flatMap((rarity) => {
    const left = pool.filter((trait) => trait.rarity === rarity)
    const drawn: Trait[] = []
    while (drawn.length < counts[rarity] && left.length > 0) drawn.push(...left.splice(Math.floor(random() * left.length), 1))
    return drawn
  })
}

/** Each trait on its own: given at its rarity's chance. */
function totalRandom(pool: readonly Trait[], chances: PerRarity, random: Random): Trait[] {
  return pool.filter((trait) => random() * 100 < chances[trait.rarity])
}

/** A draw from the Draft traits, as the rules say. Pick from all draws nothing: players see every trait. */
export function drawTraits(rules: TraitRules, pool: readonly Trait[], random: Random = Math.random): Trait[] {
  switch (rules.mode) {
    case 'random-draft':
      return weightedDraw(pool, rules.draw, rules.chances, random)
    case 'rarity-draft':
      return rarityDraw(pool, rules.rarityDraft, random)
    case 'random-draw':
      return weightedDraw(pool, rules.randomCount, rules.chances, random)
    case 'rarity-draw':
      return rarityDraw(pool, rules.rarityDraw, random)
    case 'total-random':
      return totalRandom(pool, rules.chances, random)
    case 'pick':
      return []
  }
}

/** How many Draft traits there are of each rarity. */
export function countByRarity(pool: readonly Trait[]): PerRarity {
  return Object.fromEntries(RARITY_LIST.map((rarity) => [rarity, pool.filter((t) => t.rarity === rarity).length])) as PerRarity
}

/** Always the same numbers for the same seed, so an estimate doesn't change every time it's worked out. */
function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ESTIMATE_RUNS = 2000

/**
 * About how many traits of each rarity a player gets: drawn, for the drafts (they pick from those). Worked out
 * exactly where it can be, and by drawing many times where it can't (the random draft and draw).
 */
export function estimateByRarity(rules: TraitRules, pool: readonly Trait[]): PerRarity {
  const available = countByRarity(pool)
  const each = (count: (rarity: TraitRarity) => number) =>
    Object.fromEntries(RARITY_LIST.map((rarity) => [rarity, count(rarity)])) as PerRarity
  switch (rules.mode) {
    case 'pick':
      return available
    case 'rarity-draft':
      return each((rarity) => Math.min(rules.rarityDraft[rarity], available[rarity]))
    case 'rarity-draw':
      return each((rarity) => Math.min(rules.rarityDraw[rarity], available[rarity]))
    case 'total-random':
      return each((rarity) => (available[rarity] * rules.chances[rarity]) / 100)
    default: {
      const random = seeded(1)
      const totals = each(() => 0)
      for (let run = 0; run < ESTIMATE_RUNS; run++) {
        for (const trait of drawTraits(rules, pool, random)) totals[trait.rarity]++
      }
      return each((rarity) => totals[rarity] / ESTIMATE_RUNS)
    }
  }
}
