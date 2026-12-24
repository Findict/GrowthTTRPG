// Older saves, brought up to date once, before anything reads them: this runs first (see main.ts).
// - The game used to be called Tomes and Homes, and the browser kept its saves under "tomes-and-homes.…". They're
//   moved to "growth.…".
// - Campaigns used to have their own enemies. Now enemies are made from creatures, which are data: a campaign's own
//   enemies move into its homebrew dataset as creatures, and its encounters name them.
// - A homebrew dataset used to say itself whether it's used instead of the game's data. Now each campaign does, in its
//   settings: they start with what their dataset said.
// (Names that became ids are brought up to date by whatever reads them: see data/ids.)

// A module, so its names are its own, and the tests can load it.
export {}

const OLD_PREFIX = 'tomes-and-homes.'
const NEW_PREFIX = 'growth.'

function moveKeys(storage: Storage) {
  const old: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(OLD_PREFIX)) old.push(key)
  }
  for (const key of old) {
    const renamed = NEW_PREFIX + key.slice(OLD_PREFIX.length)
    const value = storage.getItem(key)
    // Something saved under the new name already wins.
    if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
    storage.removeItem(key)
  }
}

// ---------- Campaign enemies to creatures ----------

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const listOf = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isFields) : [])
const newId = () => crypto.randomUUID()

const CAMPAIGNS_KEY = 'growth.campaigns'
const HOMEBREW_KEY = 'growth.homebrew'

/** A campaign's enemy, as a creature entry like those in data/json/creatures.json. */
function toCreature(enemy: Fields, name: string): Fields {
  const creature: Fields = {
    name,
    description: typeof enemy.description === 'string' && enemy.description.trim() ? enemy.description.trim() : name,
    health: typeof enemy.health === 'number' && enemy.health >= 1 ? Math.round(enemy.health) : 1,
    dice: Array.isArray(enemy.dice) && enemy.dice.length ? enemy.dice : [4],
    stats: isFields(enemy.stats) ? enemy.stats : {},
    proficiencies: isFields(enemy.proficiencies) ? enemy.proficiencies : {},
  }
  if (typeof enemy.weapon === 'string' && enemy.weapon) creature.weapon = enemy.weapon
  if (typeof enemy.shield === 'string' && enemy.shield) creature.shield = enemy.shield
  const lines = typeof enemy.notes === 'string' ? enemy.notes.split('\n') : []
  const notes = lines.map((line) => line.trim()).filter(Boolean)
  if (notes.length) creature.notes = notes
  creature.personalities = []
  return creature
}

function moveEnemies() {
  const raw = localStorage.getItem(CAMPAIGNS_KEY)
  if (!raw) return
  const campaigns = listOf(JSON.parse(raw))
  const isOld = (campaign: Fields) =>
    'enemies' in campaign ||
    listOf(campaign.encounters).some((encounter) => listOf(encounter.enemies).some((enemy) => 'enemyId' in enemy))
  if (!campaigns.some(isOld)) return

  const datasets = listOf(JSON.parse(localStorage.getItem(HOMEBREW_KEY) ?? '[]'))
  const now = new Date().toISOString()
  for (const campaign of campaigns.filter(isOld)) {
    const enemies = listOf(campaign.enemies)
    /** Enemy id to the creature it became. */
    const creatureFor = new Map<string, string>()
    if (enemies.length) {
      const settings = isFields(campaign.settings) ? campaign.settings : {}
      let dataset = datasets.find((d) => d.id === settings.homebrew)
      if (!dataset) {
        const campaignName = typeof campaign.name === 'string' && campaign.name ? campaign.name : 'A campaign'
        dataset = {
          id: newId(),
          name: `${campaignName} creatures`,
          description: `The enemies made in ${campaignName}, from before creatures were data.`,
          replaces: [],
          weapons: [],
          armors: [],
          spells: [],
          traits: [],
          backgrounds: [],
          items: [],
          creatures: [],
          personalities: [],
          updatedAt: now,
        }
        datasets.push(dataset)
        campaign.settings = { ...settings, homebrew: dataset.id }
      }
      const creatures = listOf(dataset.creatures)
      for (const enemy of enemies) {
        // Each its own name: one that's taken gets a number.
        const base = typeof enemy.name === 'string' && enemy.name.trim() ? enemy.name.trim() : 'Unnamed enemy'
        let name = base
        for (let n = 2; creatures.some((c) => c.name === name); n++) name = `${base} (${n})`
        creatures.push(toCreature(enemy, name))
        if (typeof enemy.id === 'string') creatureFor.set(enemy.id, name)
      }
      dataset.creatures = creatures
      dataset.updatedAt = now
    }
    // "3 × an enemy" becomes three enemies of that creature, each with its own personality to come.
    for (const encounter of listOf(campaign.encounters)) {
      encounter.enemies = listOf(encounter.enemies).flatMap((entry) => {
        if (!('enemyId' in entry)) return [entry]
        const creature = creatureFor.get(String(entry.enemyId))
        if (!creature) return []
        const count = typeof entry.count === 'number' ? Math.max(1, Math.round(entry.count)) : 1
        return Array.from({ length: count }, () => ({ id: newId(), creature, personality: null, changes: {} }))
      })
    }
    delete campaign.enemies
  }
  localStorage.setItem(HOMEBREW_KEY, JSON.stringify(datasets))
  localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(campaigns))
}

// ---------- "Instead of the game's", from datasets to campaigns ----------

function moveReplaces() {
  const raw = localStorage.getItem(CAMPAIGNS_KEY)
  if (!raw) return
  const campaigns = listOf(JSON.parse(raw))
  const datasets = listOf(JSON.parse(localStorage.getItem(HOMEBREW_KEY) ?? '[]'))
  let changed = false
  for (const { settings } of campaigns) {
    if (!isFields(settings) || !settings.homebrew || 'replaces' in settings) continue
    const dataset = datasets.find((d) => d.id === settings.homebrew)
    // Even older: one "replacesGame" for every kind.
    if (Array.isArray(dataset?.replaces)) settings.replaces = dataset.replaces
    else if (dataset?.replacesGame === true) settings.replacesGame = true
    else continue
    changed = true
  }
  if (changed) localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(campaigns))
}

try {
  moveKeys(localStorage)
  moveKeys(sessionStorage)
} catch {
  // Storage that can't be read (private mode, blocked): there's nothing to move.
}

for (const move of [moveEnemies, moveReplaces]) {
  try {
    move()
  } catch {
    // A save that can't be read: left as it is.
  }
}
