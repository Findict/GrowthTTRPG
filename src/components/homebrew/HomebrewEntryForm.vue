<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import AmountsEditor from '@/components/shared/AmountsEditor.vue'
import NameChips from '@/components/shared/NameChips.vue'
import { BACKGROUND_KINDS } from '@/data/backgrounds'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, STAT_NAMES } from '@/data/load'
import { GAME_PERSONALITIES } from '@/data/personalities'
import { DIE_SIZES, MAX_DICE, RARITIES } from '@/data/rules'
import { GAME_SPELLS, SPELL_GROUPS } from '@/data/spells'
import { oldFlags, sortedFlags, TRAIT_FLAGS } from '@/data/traits'
import { FISTS, GAME_WEAPONS } from '@/data/weapons'
import { formatJson } from '@/logic/shared/files'
import { entryProblems, namedData, type Homebrew, type HomebrewKind, type RawEntry } from '@/logic/homebrew/homebrew'

// One entry of a homebrew dataset: a form for its kind, or its JSON as it's written in the file. Either way it's
// checked like the game's own data, and the mistakes are listed before it's saved.

const props = defineProps<{
  kind: HomebrewKind
  entry: RawEntry | null
  /** The dataset it's in: a creature can name its weapons and personalities, as well as the game's. */
  dataset?: Homebrew
}>()
const emit = defineEmits<{ save: [entry: RawEntry]; cancel: [] }>()

// ---------- The form: every kind's fields, of which the kind's are shown ----------

interface ActionForm {
  type: 'action' | 'reaction'
  name: string
  unlock: number
  dice: 'single' | 'combined'
  /** "min": 🎲 4+. "opponent": their roll + something. */
  target: 'min' | 'opponent'
  value: number
  unlimited: boolean
  perTurn: number
  /** Empty: none. */
  damage: string
  effect: string
  /** Only a character who studied the card sees it. */
  hidden: boolean
}

interface Form {
  name: string
  description: string
  // Traits
  rarity: string
  /** Draft, obtainable, curse. */
  flags: string[]
  effects: string
  mods: Record<string, number>
  fixed: Record<string, number>
  bonusDice: number[]
  // Backgrounds
  backgroundKind: string
  // Spells
  group: string
  needs: Record<string, number>
  /** Empty: what it needs in magic, added up. */
  cost: string
  /** Empty: worked out from the cost. */
  learnTime: string
  /** Empty: none. */
  damage: string
  concentration: boolean
  /** Weapons, shields and spells: can be picked at character creation. */
  start: boolean
  // Weapons and shields
  cardKind: string
  proficiency: string
  hands: number
  range: string
  /** One note per line. */
  notes: string
  actions: ActionForm[]
  // Creatures (and their notes, above)
  health: number
  dice: number[]
  stats: Record<string, number>
  proficiencies: Record<string, number>
  /** Empty: none. */
  weapon: string
  /** Empty: none. */
  shield: string
  personalities: string[]
  // Items
  weight: number
  // Studying an item or weapon in downtime
  studyOn: boolean
  check: string
  easier: number
  reward: string
  studyExperience: Record<string, number>
  studySpells: string[]
  secret: string
}

const isFields = (value: unknown): value is RawEntry => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const number = (value: unknown, fallback: number) => (typeof value === 'number' ? value : fallback)
const orEmpty = (value: unknown) => (typeof value === 'number' ? String(value) : '')
const amounts = (value: unknown): Record<string, number> =>
  isFields(value) ? (Object.fromEntries(Object.entries(value).filter(([, n]) => typeof n === 'number')) as Record<string, number>) : {}
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((n) => typeof n === 'string') : [])
const numbers = (value: unknown): number[] => (Array.isArray(value) ? value.filter((n) => typeof n === 'number') : [])

function newAction(): ActionForm {
  return {
    type: 'action',
    name: '',
    unlock: 1,
    dice: 'single',
    target: 'min',
    value: 2,
    unlimited: false,
    perTurn: 1,
    damage: '',
    effect: '',
    hidden: false,
  }
}

function actionFrom(raw: unknown): ActionForm {
  const action = isFields(raw) ? raw : {}
  const roll = isFields(action.roll) ? action.roll : {}
  const opponent = typeof roll.opponentPlus === 'number'
  return {
    type: action.type === 'reaction' ? 'reaction' : 'action',
    name: text(action.name),
    unlock: number(action.unlock, 1),
    dice: roll.dice === 'combined' ? 'combined' : 'single',
    target: opponent ? 'opponent' : 'min',
    value: number(opponent ? roll.opponentPlus : roll.min, opponent ? 1 : 2),
    unlimited: action.perTurn === 'unlimited',
    perTurn: number(action.perTurn, 1),
    damage: orEmpty(action.damage),
    effect: text(action.effect),
    hidden: action.hidden === true,
  }
}

function formFrom(raw: RawEntry): Form {
  const study = isFields(raw.study) ? raw.study : null
  return {
    name: text(raw.name),
    description: text(raw.description),
    // An older file's curse was a rarity: now it's a Common trait with the Curse flag.
    rarity: raw.rarity === 'curse' ? 'common' : text(raw.rarity) || 'common',
    flags: Array.isArray(raw.flags)
      ? sortedFlags(raw.flags.filter((flag): flag is string => typeof flag === 'string'))
      : oldFlags(text(raw.gained) || null, raw.rarity === 'curse'),
    effects: text(raw.effects),
    mods: amounts(raw.mods),
    fixed: amounts(raw.fixed),
    bonusDice: Array.isArray(raw.bonusDice) ? raw.bonusDice.filter((d): d is number => typeof d === 'number') : [],
    backgroundKind: text(raw.kind) || 'childhood',
    group: text(raw.group),
    needs: amounts(raw.needs),
    cost: orEmpty(raw.cost),
    learnTime: orEmpty(raw.learnTime),
    damage: orEmpty(raw.damage),
    concentration: raw.concentration === true,
    start: raw.start !== false,
    cardKind: raw.kind === 'shield' ? 'shield' : 'weapon',
    proficiency: text(raw.proficiency),
    hands: raw.hands === 2 ? 2 : 1,
    range: text(raw.range) || 'close',
    notes: texts(raw.notes).join('\n'),
    actions: Array.isArray(raw.actions) ? raw.actions.map(actionFrom) : [newAction()],
    health: number(raw.health, 10),
    dice: numbers(raw.dice),
    stats: Object.fromEntries(STAT_NAMES.map((stat) => [stat, amounts(raw.stats)[stat] ?? 0])),
    proficiencies: amounts(raw.proficiencies),
    weapon: text(raw.weapon),
    shield: text(raw.shield),
    personalities: texts(raw.personalities),
    weight: number(raw.weight, 1),
    studyOn: study !== null,
    check: text(study?.check) || 'Intelligence',
    easier: number(study?.easier, 0),
    reward: text(study?.reward),
    studyExperience: amounts(study?.experience),
    studySpells: texts(study?.spells),
    secret: text(study?.secret),
  }
}

/** The "study" of an item or weapon, as the files have it: only the fields with something in them. */
function studyFrom(form: Form): RawEntry {
  const study: RawEntry = { check: form.check }
  if (Number(form.easier)) study.easier = Number(form.easier)
  if (form.reward.trim()) study.reward = form.reward.trim()
  if (Object.keys(form.studyExperience).length) study.experience = form.studyExperience
  if (form.studySpells.length) study.spells = form.studySpells
  if (form.secret.trim()) study.secret = form.secret.trim()
  return study
}

/** Whether a number field is empty. Vue gives a number field's value as a number once there's one in it. */
const isEmpty = (value: string | number) => String(value).trim() === ''

/** An empty number field: null, as the files have it. */
const numberOrNull = (value: string | number) => (isEmpty(value) ? null : Number(value))

/** The form as an entry in the file, with the fields in the order the game's files have them. */
function entryFrom(form: Form): RawEntry {
  const name = form.name.trim()
  switch (props.kind) {
    case 'traits': {
      const entry: RawEntry = { name, rarity: form.rarity, description: form.description, effects: form.effects }
      if (Object.keys(form.mods).length) entry.mods = form.mods
      if (Object.keys(form.fixed).length) entry.fixed = form.fixed
      if (form.bonusDice.length) entry.bonusDice = form.bonusDice
      // Left out: only Draft, the usual.
      const flags = sortedFlags(form.flags)
      if (flags.length !== 1 || flags[0] !== 'draft') entry.flags = flags
      return entry
    }
    case 'backgrounds':
      return { name, kind: form.backgroundKind, description: form.description, mods: form.mods }
    case 'spells': {
      const entry: RawEntry = { name, group: form.group.trim(), needs: form.needs }
      if (!isEmpty(form.cost)) entry.cost = Number(form.cost)
      entry.damage = numberOrNull(form.damage)
      entry.concentration = form.concentration
      if (!isEmpty(form.learnTime)) entry.learnTime = Number(form.learnTime)
      // Left out: it can be picked at character creation, the usual.
      if (!form.start) entry.start = false
      return { ...entry, description: form.description }
    }
    case 'weapons': {
      const entry: RawEntry = {
        name,
        kind: form.cardKind,
        proficiency: form.proficiency,
        hands: form.hands,
        range: form.range,
        actions: form.actions.map((action) => ({
          type: action.type,
          name: action.name.trim(),
          unlock: action.unlock,
          roll: action.target === 'min' ? { dice: action.dice, min: action.value } : { dice: action.dice, opponentPlus: action.value },
          perTurn: action.unlimited ? 'unlimited' : action.perTurn,
          damage: numberOrNull(action.damage),
          effect: action.effect,
          ...(action.hidden ? { hidden: true } : {}),
        })),
      }
      const notes = form.notes.split('\n').map((line) => line.trim()).filter(Boolean)
      if (notes.length) entry.notes = notes
      if (!form.start) entry.start = false
      if (form.studyOn) entry.study = studyFrom(form)
      return entry
    }
    case 'items': {
      const entry: RawEntry = { name, weight: Number(form.weight) }
      if (form.description.trim()) entry.description = form.description.trim()
      if (form.studyOn) entry.study = studyFrom(form)
      return entry
    }
    case 'creatures': {
      const entry: RawEntry = {
        name,
        description: form.description,
        health: Number(form.health),
        dice: form.dice,
        stats: Object.fromEntries(STAT_NAMES.map((stat) => [stat, Number(form.stats[stat]) || 0])),
        proficiencies: form.proficiencies,
      }
      if (form.weapon) entry.weapon = form.weapon
      if (form.shield) entry.shield = form.shield
      const notes = form.notes.split('\n').map((line) => line.trim()).filter(Boolean)
      if (notes.length) entry.notes = notes
      entry.personalities = form.personalities
      return entry
    }
    case 'personalities':
      return { name, description: form.description }
  }
}

function blank(): RawEntry {
  switch (props.kind) {
    case 'traits':
      return { name: '', rarity: 'common', description: '', effects: '' }
    case 'backgrounds':
      return { name: '', kind: 'childhood', description: '', mods: {} }
    case 'spells':
      return { name: '', group: SPELL_GROUPS[0]?.name ?? '', needs: {}, damage: null, concentration: false, description: '' }
    case 'weapons':
      return { name: '', kind: 'weapon', proficiency: 'Swords', hands: 1, range: 'close', actions: [] }
    case 'items':
      return { name: '', weight: 1 }
    case 'creatures': {
      const stats = Object.fromEntries(STAT_NAMES.map((stat) => [stat, 3]))
      return { name: '', description: '', health: 10, dice: [4, 4], stats, proficiencies: {}, personalities: [] }
    }
    case 'personalities':
      return { name: '', description: '' }
  }
}

const form = reactive<Form>(formFrom(props.entry ?? blank()))

// ---------- Or the JSON itself ----------

const asJson = ref(false)
const json = ref('')
const jsonError = ref('')

function showJson(on: boolean) {
  if (on) {
    json.value = formatJson(entryFrom(form), 0, 0, 1)
    jsonError.value = ''
    asJson.value = true
    return
  }
  // Back to the form: only once the JSON reads. Fields the form doesn't have are dropped.
  const parsed = parse(json.value)
  if (!parsed) return
  Object.assign(form, formFrom(parsed))
  asJson.value = false
}

function parse(value: string): RawEntry | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!isFields(parsed)) {
      jsonError.value = 'It should be one object: { "name": "…", … }'
      return null
    }
    jsonError.value = ''
    return parsed
  } catch (error) {
    jsonError.value = (error as Error).message
    return null
  }
}

const result = computed<RawEntry | null>(() => (asJson.value ? parse(json.value) : entryFrom(form)))
const problems = computed(() => (result.value ? entryProblems(props.kind, result.value, props.dataset) : []))
/** A mistake that leaves the entry out, as the app would. Other problems are only worth a look. */
const leftOut = computed(() => !result.value || problems.value.some((problem) => problem.endsWith('(left out)')))

function save() {
  if (result.value && !leftOut.value) emit('save', result.value)
}

// ---------- Lists to pick from ----------

const CHANGEABLE = ['Health', 'Movement', ...STAT_NAMES, ...MAGIC_VALUE_NAMES, ...PROFICIENCY_NAMES]
const NEEDABLE = [...PROFICIENCY_NAMES, ...MAGIC_VALUE_NAMES]
const RANGES = ['close', 'reach', 'short', 'long']
const groups = computed(() => SPELL_GROUPS.map((group) => group.name))

function addDie(event: Event) {
  const select = event.target as HTMLSelectElement
  const size = Number(select.value)
  select.value = ''
  if (size) form.bonusDice = [...form.bonusDice, size]
}

/** What a creature can name, and what an item can teach: the game's weapons, shields, personalities and spells, with the dataset's on top. */
const named = computed(() =>
  props.dataset
    ? namedData(props.dataset)
    : { weapons: GAME_WEAPONS, personalities: GAME_PERSONALITIES, spells: GAME_SPELLS },
)
const spellNames = computed(() => named.value.spells.map((spell) => spell.name).sort((a, b) => a.localeCompare(b)))
const weaponNames = computed(() =>
  named.value.weapons.filter((card) => card.kind === 'weapon' && card.name !== FISTS).map((card) => card.name),
)
const shieldNames = computed(() => named.value.weapons.filter((card) => card.kind === 'shield').map((card) => card.name))
/** Its personalities, and ones it lists that aren't there (to take off). */
const personalityChoices = computed(() => {
  const known = named.value.personalities.map((p) => ({ name: p.name, description: p.description, missing: false }))
  const missing = form.personalities
    .filter((name) => !known.some((p) => p.name === name))
    .map((name) => ({ name, description: 'Not in the game or this dataset', missing: true }))
  return [...known, ...missing]
})

function addCreatureDie(event: Event) {
  const select = event.target as HTMLSelectElement
  const size = Number(select.value)
  select.value = ''
  if (size && form.dice.length < MAX_DICE) form.dice = [...form.dice, size]
}

function moveAction(index: number, by: number) {
  const to = index + by
  if (to < 0 || to >= form.actions.length) return
  const [action] = form.actions.splice(index, 1)
  form.actions.splice(to, 0, action)
}
</script>

<template>
  <form class="panel stack homebrew-form" @submit.prevent="save">
    <div class="panel-head">
      <h2>{{ entry ? `Edit ${entry.name}` : 'New' }}</h2>
      <label class="inline small">
        <input type="checkbox" :checked="asJson" @change="showJson(($event.target as HTMLInputElement).checked)" />
        As JSON
      </label>
    </div>

    <template v-if="asJson">
      <textarea v-model="json" class="json-edit" rows="16" spellcheck="false" aria-label="The entry, as JSON" />
      <p v-if="jsonError" class="small error">{{ jsonError }}</p>
    </template>

    <template v-else>
      <label>
        Name
        <input v-model="form.name" maxlength="80" />
      </label>

      <!-- Traits -->
      <template v-if="kind === 'traits'">
        <div class="two-columns">
          <label>
            Rarity
            <select v-model="form.rarity">
              <option v-for="r in RARITIES" :key="r.rarity" :value="r.rarity">{{ r.label }}</option>
            </select>
          </label>
        </div>
        <fieldset class="trait-flags">
          <legend>Flags</legend>
          <label v-for="f in TRAIT_FLAGS" :key="f.flag" class="inline">
            <input v-model="form.flags" type="checkbox" :value="f.flag" />
            <strong>{{ f.label }}</strong> <span class="muted small">{{ f.help }}</span>
          </label>
          <p v-if="form.flags.length === 0" class="small warning">
            With no flags, nobody can get this trait: not at character creation, and not in play.
          </p>
        </fieldset>
        <label>
          Description
          <input v-model="form.description" />
        </label>
        <label>
          Effects, as players read them
          <textarea v-model="form.effects" rows="2" />
        </label>
        <AmountsEditor v-model="form.mods" :names="CHANGEABLE" label="Changes (+ or −)" />
        <AmountsEditor v-model="form.fixed" :names="CHANGEABLE" label="Holds at a value (e.g. Deception 0)" />
        <fieldset class="amounts-editor">
          <legend>Extra energy dice</legend>
          <div class="row wrap">
            <button
              v-for="(size, n) in form.bonusDice"
              :key="n"
              type="button"
              class="small"
              :aria-label="`Take the d${size} off`"
              @click="form.bonusDice.splice(n, 1)"
            >
              d{{ size }} ✕
            </button>
            <select value="" aria-label="Add an energy die" @change="addDie">
              <option value="">Add…</option>
              <option v-for="size in DIE_SIZES" :key="size" :value="size">d{{ size }}</option>
            </select>
          </div>
        </fieldset>
      </template>

      <!-- Backgrounds -->
      <template v-else-if="kind === 'backgrounds'">
        <label>
          Kind
          <select v-model="form.backgroundKind">
            <option v-for="k in BACKGROUND_KINDS" :key="k.kind" :value="k.kind">{{ k.label }} ({{ k.points }} points)</option>
          </select>
        </label>
        <label>
          Description
          <input v-model="form.description" />
        </label>
        <AmountsEditor v-model="form.mods" :names="NEEDABLE" label="Adds to" />
      </template>

      <!-- Spells -->
      <template v-else-if="kind === 'spells'">
        <label>
          Group
          <input v-model="form.group" list="homebrew-spell-groups" placeholder="Fire magic" />
          <datalist id="homebrew-spell-groups">
            <option v-for="group in groups" :key="group" :value="group" />
          </datalist>
        </label>
        <AmountsEditor v-model="form.needs" :names="NEEDABLE" label="Needs" />
        <div class="two-columns">
          <label>
            Cost in charge
            <input v-model="form.cost" type="number" min="0" placeholder="What it needs in magic" />
          </label>
          <label>
            Damage
            <input v-model="form.damage" type="number" min="0" placeholder="None" />
          </label>
        </div>
        <div class="two-columns">
          <label>
            Time units to learn
            <input v-model="form.learnTime" type="number" min="1" placeholder="About 1.75 × the cost, at least 2" />
          </label>
          <label class="inline">
            <input v-model="form.concentration" type="checkbox" />
            Concentration
          </label>
        </div>
        <label class="inline">
          <input v-model="form.start" type="checkbox" />
          Can be picked at character creation
        </label>
        <p v-if="!form.start" class="muted small">Only learned in play: in downtime, or by studying something.</p>
        <label>
          Description
          <textarea v-model="form.description" rows="3" />
        </label>
      </template>

      <!-- Weapons and shields -->
      <template v-else-if="kind === 'weapons'">
        <div class="two-columns">
          <label>
            Kind
            <select v-model="form.cardKind">
              <option value="weapon">Weapon</option>
              <option value="shield">Shield</option>
            </select>
          </label>
          <label>
            Proficiency
            <select v-model="form.proficiency">
              <option v-for="name in PROFICIENCY_NAMES" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <label>
            Hands
            <select v-model.number="form.hands">
              <option :value="1">1 hand</option>
              <option :value="2">2 hands</option>
            </select>
          </label>
          <label>
            Range
            <select v-model="form.range">
              <option v-for="range in RANGES" :key="range" :value="range">{{ range }}</option>
            </select>
          </label>
        </div>
        <label class="inline">
          <input v-model="form.start" type="checkbox" />
          Can be picked at character creation
        </label>
        <p v-if="!form.start" class="muted small">Only had in play: found, or given by you.</p>
        <label>
          Notes, one per line
          <textarea v-model="form.notes" rows="2" />
        </label>
        <fieldset class="amounts-editor">
          <legend>Actions</legend>
          <div v-for="(action, n) in form.actions" :key="n" class="action-edit">
            <div class="row between">
              <strong>{{ action.name || `Action ${n + 1}` }}</strong>
              <span class="row">
                <button type="button" class="small" :disabled="n === 0" aria-label="Move up" @click="moveAction(n, -1)">↑</button>
                <button
                  type="button"
                  class="small"
                  :disabled="n === form.actions.length - 1"
                  aria-label="Move down"
                  @click="moveAction(n, 1)"
                >
                  ↓
                </button>
                <button type="button" class="small" aria-label="Take this action off" @click="form.actions.splice(n, 1)">✕</button>
              </span>
            </div>
            <div class="action-fields">
              <label>
                Type
                <select v-model="action.type">
                  <option value="action">➡️ Action</option>
                  <option value="reaction">↩️ Reaction</option>
                </select>
              </label>
              <label>
                Name
                <input v-model="action.name" />
              </label>
              <label>
                Unlocks at
                <input v-model.number="action.unlock" type="number" min="0" max="20" />
              </label>
              <label>
                Dice
                <select v-model="action.dice">
                  <option value="single">🎲 One die</option>
                  <option value="combined">🎲🎲 Added together</option>
                </select>
              </label>
              <label>
                Has to reach
                <select v-model="action.target">
                  <option value="min">A number</option>
                  <option value="opponent">Their roll +</option>
                </select>
              </label>
              <label>
                {{ action.target === 'min' ? 'Number' : 'Plus' }}
                <input v-model.number="action.value" type="number" :min="action.target === 'min' ? 1 : 0" />
              </label>
              <label>
                Per turn
                <input v-model.number="action.perTurn" type="number" min="1" :disabled="action.unlimited" />
              </label>
              <label class="inline">
                <input v-model="action.unlimited" type="checkbox" />
                🔄 No limit
              </label>
              <label>
                Damage
                <input v-model="action.damage" type="number" min="0" placeholder="None" />
              </label>
              <label class="wide">
                Effect
                <input v-model="action.effect" />
              </label>
              <label class="inline wide">
                <input v-model="action.hidden" type="checkbox" />
                ✦ Hidden until studied: only a character who studied the card sees it
              </label>
            </div>
          </div>
          <div><button type="button" class="small" @click="form.actions.push(newAction())">Add an action</button></div>
        </fieldset>
      </template>

      <!-- Creatures -->
      <template v-else-if="kind === 'creatures'">
        <label>
          Description
          <textarea v-model="form.description" rows="3" placeholder="What it is, how it looks, how it lives" />
        </label>
        <div class="row wrap">
          <label>
            Health
            <input v-model.number="form.health" type="number" min="1" max="999" class="narrow" />
          </label>
          <fieldset class="amounts-editor grow">
            <legend>Energy dice</legend>
            <div class="row wrap">
              <button
                v-for="(size, n) in form.dice"
                :key="n"
                type="button"
                class="small"
                :aria-label="`Take the d${size} off`"
                @click="form.dice.splice(n, 1)"
              >
                d{{ size }} ✕
              </button>
              <select v-if="form.dice.length < MAX_DICE" value="" aria-label="Add an energy die" @change="addCreatureDie">
                <option value="">Add…</option>
                <option v-for="size in DIE_SIZES" :key="size" :value="size">d{{ size }}</option>
              </select>
            </div>
          </fieldset>
        </div>
        <fieldset class="amounts-editor">
          <legend>Stats</legend>
          <div class="enemy-stats">
            <label v-for="stat in STAT_NAMES" :key="stat">
              {{ stat }}
              <input v-model.number="form.stats[stat]" type="number" min="0" />
            </label>
          </div>
        </fieldset>
        <AmountsEditor v-model="form.proficiencies" :names="PROFICIENCY_NAMES" label="Proficiencies: only the ones it has" />
        <div class="two-columns">
          <label>
            Weapon
            <select v-model="form.weapon">
              <option value="">None: fists or claws</option>
              <option v-for="name in weaponNames" :key="name" :value="name">{{ name }}</option>
              <option v-if="form.weapon && !weaponNames.includes(form.weapon)" :value="form.weapon">
                {{ form.weapon }} (not there)
              </option>
            </select>
          </label>
          <label>
            Shield
            <select v-model="form.shield">
              <option value="">None</option>
              <option v-for="name in shieldNames" :key="name" :value="name">{{ name }}</option>
              <option v-if="form.shield && !shieldNames.includes(form.shield)" :value="form.shield">
                {{ form.shield }} (not there)
              </option>
            </select>
          </label>
        </div>
        <label>
          Notes, one per line
          <textarea v-model="form.notes" rows="2" />
        </label>
        <fieldset class="amounts-editor">
          <legend>Personalities it can draw</legend>
          <p class="muted small">
            The GM can still give it any personality. Tick none, and it draws from all of them.
          </p>
          <div class="personality-checks">
            <label v-for="p in personalityChoices" :key="p.name" class="inline" :title="p.description">
              <input v-model="form.personalities" type="checkbox" :value="p.name" />
              <span :class="{ error: p.missing }">{{ p.name }}</span>
            </label>
          </div>
        </fieldset>
      </template>

      <!-- Items -->
      <template v-else-if="kind === 'items'">
        <label>
          Weight in kg
          <input v-model.number="form.weight" type="number" min="0" step="0.1" class="narrow" />
        </label>
        <label>
          What players read
          <textarea v-model="form.description" rows="2" placeholder="What it looks like" />
        </label>
      </template>

      <!-- Enemy personalities -->
      <template v-else-if="kind === 'personalities'">
        <label>
          How the GM plays it
          <textarea
            v-model="form.description"
            rows="4"
            placeholder="When surrounded by multiple enemies, they're tempted to run away…"
          />
        </label>
      </template>

      <!-- Studying an item or weapon in downtime -->
      <fieldset v-if="kind === 'items' || kind === 'weapons'" class="amounts-editor stack">
        <legend>Studying it</legend>
        <label class="inline">
          <input v-model="form.studyOn" type="checkbox" />
          It can be studied in downtime
        </label>
        <p v-if="kind === 'weapons'" class="muted small">
          Studying it unlocks its actions marked ✦, for the character who studied it. Until then, players see "it looks
          like there is more to learn…" on the card.
        </p>
        <template v-if="form.studyOn">
          <div class="two-columns">
            <label>
              The check to pass
              <select v-model="form.check">
                <optgroup label="Stats">
                  <option v-for="name in STAT_NAMES" :key="name" :value="name">{{ name }}</option>
                </optgroup>
                <optgroup label="Magic values">
                  <option v-for="name in MAGIC_VALUE_NAMES" :key="name" :value="name">{{ name }}</option>
                </optgroup>
                <optgroup label="Proficiencies">
                  <option v-for="name in PROFICIENCY_NAMES" :key="name" :value="name">{{ name }}</option>
                </optgroup>
              </select>
            </label>
            <label>
              Easier by
              <input v-model.number="form.easier" type="number" placeholder="Below 0 makes it harder" />
            </label>
          </div>
          <label>
            What they learn
            <textarea v-model="form.reward" rows="2" placeholder="Anything: a clue, a place, a story. They read it when they pass." />
          </label>
          <AmountsEditor v-model="form.studyExperience" :names="PROFICIENCY_NAMES" label="Experience it gives" />
          <NameChips
            v-model="form.studySpells"
            :names="spellNames"
            label="Spells they can learn from it"
            placeholder="Add a spell…"
          />
          <label>
            Only for you
            <textarea v-model="form.secret" rows="2" placeholder="E.g. what happens to someone who spends too long with it" />
          </label>
        </template>
      </fieldset>
    </template>

    <ul v-if="problems.length" class="small homebrew-problems" :class="{ blocking: leftOut }">
      <li v-for="problem in problems" :key="problem">{{ problem }}</li>
    </ul>

    <div class="row">
      <button type="submit" class="primary" :disabled="leftOut">Save</button>
      <button type="button" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
