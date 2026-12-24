<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BackgroundPicker from './BackgroundPicker.vue'
import CharacterSummary from './CharacterSummary.vue'
import DiceBuilder from './DiceBuilder.vue'
import ArmorCard from '@/components/character/ArmorCard.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import PointSpender from './PointSpender.vue'
import SpellPicker from './SpellPicker.vue'
import ProficiencyBlock from '@/components/character/ProficiencyBlock.vue'
import ReviewLoadout from './ReviewLoadout.vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import StatRow from '@/components/character/StatRow.vue'
import TraitPicker from './TraitPicker.vue'
import WeaponCard from '@/components/character/WeaponCard.vue'
import WeightPill from '@/components/character/WeightPill.vue'
import { ARMOR_TYPES, ARMORS } from '@/data/armors'
import { describeWeight, showWeight } from '@/data/items'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import {
  DICE_FROM_LEVEL,
  diceCost,
  EXTRA_PROFICIENCY_POINTS,
  EXTRA_STAT_POINTS,
  MAX_LEVELS,
  MIN_LEVELS,
  NO_WEAPON_UNARMED,
  tooManyDice,
} from '@/data/rules'
import { SPECIES } from '@/data/species'
import { findSpell, missingNeeds } from '@/data/spells'
import { STATS } from '@/data/stats'
import { creationTraits } from '@/data/traits'
import { findCard, FISTS, SHIELD_CARDS, WEAPON_CARDS } from '@/data/weapons'
import { canHoldShield, computeSheet, copyCharacter, freshCopy, newCharacter } from '@/logic/character/character'
import { describeThing, inventoryOf, startingInventory } from '@/logic/character/inventory'
import { labelIn } from '@/data/load'
import { FREE_CREATION, type CreationRules } from '@/logic/campaign/campaigns'
import { pointBudget, pointsSpent, takesPoints } from '@/logic/character/points'
import { describeRuleset, STANDARD_RULESET, useRulesets } from '@/logic/rulesets/rulesets'
import { pickCount } from '@/logic/rulesets/traitRules'
import type { Character, EntryId, Weapon } from '@/types'

/**
 * `rules`: the ruleset it's made with (a campaign's, or one the player picked), like starting levels and how traits
 * are handed out. A new character outside a campaign can pick another ruleset: `ruleset` asks for it. `initial`: the
 * character edited, a player's draft or a GM's ready-to-go one. `from`: a draft a new character starts from, filled
 * in from it, in a lobby.
 */
const props = withDefaults(defineProps<{ initial?: Character; from?: Character; rules?: CreationRules }>(), {
  rules: () => FREE_CREATION,
})
const emit = defineEmits<{ save: [character: Character]; cancel: []; ruleset: [hash: string] }>()

const draft = ref<Character>(
  props.initial ? copyCharacter(props.initial) : props.from ? freshCopy(props.from) : newCharacter(),
)

// The ruleset's homebrew: a new one's is the campaign's or ruleset's, whatever the draft it starts from had.
if (!props.initial) {
  if (props.rules.homebrew) draft.value.homebrew = props.rules.homebrew
  else delete draft.value.homebrew
} else if (!draft.value.homebrew && props.rules.homebrew) draft.value.homebrew = props.rules.homebrew

// The levels it starts with are the ruleset's: for a draft too. Only a GM changes a ready-to-go one's.
const fixedLevels = computed(() =>
  props.initial && props.rules.maker === 'gm' ? null : props.rules.ruleset.startingLevels,
)
if (fixedLevels.value !== null) draft.value.levels = fixedLevels.value

// ---------- The ruleset: picked for a new character outside a campaign ----------

const { saved: savedRulesets } = useRulesets()
const rulesetChoices = computed(() => [STANDARD_RULESET, ...savedRulesets.value.map((s) => s.ruleset)])
const canPickRuleset = computed(() => !props.initial && !props.from && props.rules.maker === 'free')

/** Another ruleset: its data, so a fresh start for what depends on it. The name and species stay. */
watch(
  () => props.rules.ruleset.hash,
  () => {
    if (props.initial) return
    const { name, species } = draft.value
    draft.value = { ...newCharacter(), id: draft.value.id, name, species, levels: props.rules.ruleset.startingLevels }
    if (props.rules.homebrew) draft.value.homebrew = props.rules.homebrew
    drawnTraits.value = null
  },
)

/**
 * The traits drawn, kept here so they stay while moving between steps. Null: not drawn yet. Editing a character, or
 * starting from a draft, its traits from character creation count as its draw.
 */
const startedWith = props.initial ?? props.from
const initialTraits = startedWith ? creationTraits(startedWith) : []
const drawnTraits = ref<EntryId<'traits'>[] | null>(initialTraits.length ? initialTraits : null)

// Extra points come right before equipment and magic: a point can unlock a weapon or a spell.
const steps = ['Who you are', 'Background', 'Traits', 'Energy dice', 'Extra points', 'Equipment', 'Magic', 'Review'] as const
const step = ref(0)
const current = computed(() => steps[step.value])

const sheet = computed(() => computeSheet(draft.value))

// Older saves have no shield or armor slot, spells or extra points yet.
draft.value.shield ??= null
draft.value.armor ??= null
draft.value.extraPoints ??= {}

const spells = computed({
  get: () => draft.value.spells ?? [],
  set: (ids: EntryId<'spells'>[]) => {
    draft.value.spells = ids
  },
})

// ---------- Extra points ----------

const extraPoints = computed({
  get: () => draft.value.extraPoints ?? {},
  set: (points: Record<string, number>) => {
    draft.value.extraPoints = points
  },
})

const STAT_GROUPS = [{ name: 'Stats', names: STATS }]
const PROFICIENCY_NAMES = PROFICIENCY_GROUPS.map((group) => ({
  name: group.name,
  names: group.proficiencies.map((p) => p.name),
}))

const budget = computed(() => pointBudget(draft.value))
const spent = computed(() => pointsSpent(draft.value))
const statsLeft = computed(() => budget.value.stats - spent.value.stats)
const proficienciesLeft = computed(() => budget.value.proficiencies - spent.value.proficiencies)

/** "2 of 3 left", "All spent", "1 too many" */
function describeLeft(left: number, of: number): string {
  if (left > 0) return `${left} of ${of} left`
  return left === 0 ? 'All spent' : `${-left} too many`
}

/** The pill's colour: points to spend, all spent, or too many. */
const pillState = (left: number) => (left > 0 ? 'to-spend' : left === 0 ? 'done' : 'over')

// ---------- Equipment ----------

const levelIn = (proficiency: string) => sheet.value.proficiencies[proficiency] ?? 0

/**
 * Whether a card can be listed: it can be picked at character creation, and you have its proficiency. Or it's the one
 * picked.
 */
const listed = (card: Weapon, picked: EntryId<'weapons'> | null | undefined) =>
  (card.start && levelIn(card.proficiency) > 0) || card.id === picked

/** Weapons you have a proficiency for, grouped by it. Your fists are "No weapon". */
const weaponGroups = computed(() => {
  const groups: { proficiency: string; cards: Weapon[] }[] = []
  for (const card of WEAPON_CARDS) {
    if (card.id === FISTS || !listed(card, draft.value.weapon)) continue
    const group = groups.find((g) => g.proficiency === card.proficiency)
    if (group) group.cards.push(card)
    else groups.push({ proficiency: card.proficiency, cards: [card] })
  }
  return groups
})

const shieldChoices = computed(() => SHIELD_CARDS.filter((card) => listed(card, draft.value.shield)))

/** Weapons and shields left out of the lists: you don't have their proficiency yet. */
const notListed = computed(
  () =>
    WEAPON_CARDS.filter((card) => card.start && card.id !== FISTS && !listed(card, draft.value.weapon)).length +
    SHIELD_CARDS.filter((card) => card.start && !listed(card, draft.value.shield)).length,
)

/** Armor that can be picked at character creation, by type. Or it's the one picked. */
const armorGroups = computed(() =>
  ARMOR_TYPES.map(({ type, label }) => ({
    label,
    armors: ARMORS.filter((armor) => armor.type === type && (armor.start || armor.id === draft.value.armor)),
  })).filter((group) => group.armors.length > 0),
)

/** What they start with besides their equipment: "2 × Primitive medical kit, 20 × Arrow". */
const startsWith = computed(() =>
  inventoryOf(draft.value)
    .map((thing) => `${thing.count > 1 ? `${thing.count} × ` : ''}${describeThing(thing).name}`)
    .join(', '),
)

/** ", weight 2" in a list to pick from. Nothing for what weighs nothing. */
const andWeight = (weight: number) => (weight ? `, ${describeWeight(weight).toLowerCase()}` : '')

const shieldAllowed = computed(() => canHoldShield(findCard(draft.value.weapon)))

// Picking a 2-hand weapon puts the shield away.
watch(shieldAllowed, (allowed) => {
  if (!allowed) draft.value.shield = null
})

// ---------- Energy dice ----------

const levelsLeft = computed(() => draft.value.levels - diceCost(draft.value.dice))

const levels = computed({
  get: () => draft.value.levels,
  set: (value: number) => {
    const n = Math.round(Number(value))
    draft.value.levels = Number.isFinite(n)
      ? Math.min(MAX_LEVELS, Math.max(MIN_LEVELS, n))
      : MIN_LEVELS
  },
})

// ---------- To do ----------

/** Something still to do before saving, and the step where it's done. */
interface Todo {
  text: string
  step: (typeof steps)[number]
  /** Stops you saving. Otherwise it's only worth a look: the GM may allow it. */
  blocking: boolean
}

const todos = computed<Todo[]>(() => {
  const list: Todo[] = []
  const must = (text: string, step: Todo['step']) => list.push({ text, step, blocking: true })
  const look = (text: string, step: Todo['step']) => list.push({ text, step, blocking: false })

  if (!draft.value.name.trim()) must('Give your character a name.', 'Who you are')
  if (!draft.value.species) must('Pick a species.', 'Who you are')
  if (!draft.value.childhood) look('Pick a childhood background.', 'Background')
  if (!draft.value.youngAdult) look('Pick a young adult background.', 'Background')
  const picked = creationTraits(draft.value).length
  const pick = pickCount(props.rules.ruleset.traits)
  if (pick === null && drawnTraits.value === null) look('Draw your traits.', 'Traits')
  else if (pick !== null && picked !== pick) look(`You have picked ${picked} of ${pick} traits.`, 'Traits')

  if (levelsLeft.value < 0) must('Your dice cost more levels than you have.', 'Energy dice')
  const tooMany = tooManyDice(draft.value.dice.length, draft.value.levels)
  if (tooMany) must(`${tooMany}.`, 'Energy dice')
  if (levelsLeft.value > 0) look(`${levelsLeft.value} level(s) not spent on dice yet.`, 'Energy dice')

  if (statsLeft.value > 0) look(`${statsLeft.value} stat point(s) not spent yet.`, 'Extra points')
  if (statsLeft.value < 0)
    must(`You put ${spent.value.stats} extra points in stats, but have ${budget.value.stats}.`, 'Extra points')
  if (proficienciesLeft.value > 0) look(`${proficienciesLeft.value} proficiency point(s) not spent yet.`, 'Extra points')
  if (proficienciesLeft.value < 0)
    must(`You put ${spent.value.proficiencies} extra points in proficiencies, but have ${budget.value.proficiencies}.`, 'Extra points')
  for (const name of Object.keys(extraPoints.value)) {
    const holder = sheet.value.traits.find((trait) => trait.fixed && name in trait.fixed)
    if (holder && takesPoints(name))
      look(`Your points in ${name} do nothing: ${holder.name} keeps it at ${holder.fixed?.[name]}.`, 'Extra points')
  }

  for (const { card, level } of sheet.value.cards) {
    if (level === 0) look(`You can't use your ${card.name} yet: ${card.proficiency} is 0.`, 'Equipment')
  }
  const { weight, maxWeight } = sheet.value
  if (weight > maxWeight) must(`Your equipment weighs ${showWeight(weight)}: with Strength ${maxWeight} you can carry ${maxWeight}.`, 'Equipment')
  if (spells.value.length > sheet.value.spellSlots)
    must(`You've prepared ${spells.value.length} spells, but with ${draft.value.levels} levels you can prepare ${sheet.value.spellSlots}.`, 'Magic')
  for (const id of spells.value) {
    const spell = findSpell(id)
    const missing = spell ? missingNeeds(spell, sheet.value) : []
    if (spell && missing.length) must(`${spell.name} needs ${missing.join(', ')}.`, 'Magic')
  }
  const emptySlots = sheet.value.spellSlots - spells.value.length
  if (emptySlots > 0) look(`${emptySlots} spell slot(s) still empty.`, 'Magic')
  return list
})

const blockingCount = computed(() => todos.value.filter((todo) => todo.blocking).length)

function goTo(label: Todo['step']) {
  step.value = steps.indexOf(label)
  window.scrollTo({ top: 0 })
}

/** Saved with the ruleset it was made with, and in a lobby, the campaign it's in play in: from then on it has an inventory. */
function submit() {
  const character = copyCharacter(draft.value)
  character.ruleset = props.rules.ruleset.hash
  if (props.rules.campaign && !character.campaign) {
    character.campaign = { ...props.rules.campaign }
    character.inventory = startingInventory(character)
  }
  emit('save', character)
}
</script>

<template>
  <section>
    <h1>{{ initial ? 'Edit character' : 'New character' }}</h1>
    <p v-if="from" class="muted">From your draft {{ from.name || 'Unnamed' }}</p>

    <ol class="steps">
      <li v-for="(label, i) in steps" :key="label">
        <button :class="{ active: i === step }" @click="step = i">{{ i + 1 }}. {{ label }}</button>
      </li>
    </ol>

    <!-- The numbers so far, above every step but the review (which shows them in full) -->
    <CharacterSummary v-if="step < steps.length - 1" :sheet="sheet" />

    <div v-if="current === 'Who you are'" class="panel stack">
      <label v-if="canPickRuleset && rulesetChoices.length > 1">
        Ruleset
        <select :value="rules.ruleset.hash" @change="emit('ruleset', ($event.target as HTMLSelectElement).value)">
          <option v-for="ruleset in rulesetChoices" :key="ruleset.hash" :value="ruleset.hash">{{ ruleset.name }}</option>
        </select>
      </label>
      <p v-if="canPickRuleset && rulesetChoices.length > 1" class="muted small">
        {{ describeRuleset(rules.ruleset) }} Picking another starts the character afresh.
      </p>
      <label>
        Name
        <input v-model="draft.name" placeholder="Name" />
      </label>
      <label>
        Species
        <select v-model="draft.species">
          <option value="" disabled>Pick a species</option>
          <template v-for="species in SPECIES" :key="species.name">
            <optgroup v-if="species.subspecies" :label="species.name">
              <option v-for="sub in species.subspecies" :key="sub.name" :value="sub.name">{{ sub.name }}</option>
            </optgroup>
            <option v-else :value="species.name">{{ species.name }}</option>
          </template>
        </select>
      </label>
    </div>

    <div v-else-if="current === 'Background'" class="stack">
      <BackgroundPicker v-model="draft.childhood" kind="childhood" />
      <BackgroundPicker v-model="draft.youngAdult" kind="young adult" />
    </div>

    <TraitPicker
      v-else-if="current === 'Traits'"
      v-model="draft.traits"
      v-model:drawn="drawnTraits"
      :rules="rules.ruleset.traits"
      :rules-name="rules.ruleset.name"
      :maker="rules.maker"
      :given="draft.givenTraits ?? []"
    />

    <div v-else-if="current === 'Energy dice'" class="panel stack">
      <div class="panel-head">
        <h2>Energy dice</h2>
      </div>
      <HelpButton title="Energy dice">
        <p>Your levels buy your energy dice. A normal campaign starts at 2 levels; some start at 3.</p>
        <p>
          Each level adds a d4, or upgrades one die a step: d4 → d6 → d8 → d10 → d12.
        </p>
        <p>
          How many dice you can have goes by your level:
          <template v-for="(from, n) in DICE_FROM_LEVEL" :key="from"
            >{{ n ? ', ' : '' }}{{ n + 1 }} from {{ n ? '' : 'level ' }}{{ from }}</template
          >.
        </p>
        <p>More dice means more actions; bigger dice mean stronger attacks.</p>
      </HelpButton>
      <label v-if="fixedLevels === null">
        Levels
        <input v-model.number="levels" type="number" :min="MIN_LEVELS" :max="MAX_LEVELS" />
      </label>
      <DiceBuilder v-model="draft.dice" :levels="draft.levels" />
    </div>

    <div v-else-if="current === 'Equipment'" class="panel stack">
      <div class="panel-head">
        <h2>Equipment</h2>
        <WeightPill :sheet="sheet" />
      </div>
      <HelpButton title="Equipment">
        <p>
          You can carry as much weight as your <strong>Strength</strong>: {{ sheet.maxWeight }}. Your weapon, shield and
          armor count, and so does everything else you have. Most small things weigh nothing.
        </p>
        <p>
          Armor takes its points off the damage of an attack that hits you, but at least 1 gets through. You can't dodge
          in heavy armor.
        </p>
      </HelpButton>
      <div class="three-columns">
        <label>
          Weapon
          <select v-model="draft.weapon">
            <option :value="null">Your fists (+{{ NO_WEAPON_UNARMED }} Unarmed)</option>
            <optgroup
              v-for="group in weaponGroups"
              :key="group.proficiency"
              :label="`${group.proficiency} ${levelIn(group.proficiency)}`"
            >
              <option v-for="weapon in group.cards" :key="weapon.id" :value="weapon.id">
                {{ labelIn(weapon, WEAPON_CARDS) }} ({{ weapon.hands }} {{ weapon.hands === 1 ? 'hand' : 'hands' }}{{ andWeight(weapon.weight) }})
              </option>
            </optgroup>
          </select>
        </label>
        <label>
          Shield
          <select v-model="draft.shield" :disabled="!shieldAllowed">
            <option :value="null">None</option>
            <option v-for="shield in shieldChoices" :key="shield.id" :value="shield.id">
              {{ labelIn(shield, SHIELD_CARDS) }} ({{ shield.proficiency }} {{ levelIn(shield.proficiency) }}{{ andWeight(shield.weight) }})
            </option>
          </select>
        </label>
        <label>
          Armor
          <select v-model="draft.armor">
            <option :value="null">None</option>
            <optgroup v-for="group in armorGroups" :key="group.label" :label="group.label">
              <option v-for="armor in group.armors" :key="armor.id" :value="armor.id">
                {{ labelIn(armor, ARMORS) }} ({{ describeWeight(armor.weight).toLowerCase() }})
              </option>
            </optgroup>
          </select>
        </label>
      </div>
      <p v-if="notListed" class="muted small">{{ notListed }} more weapons and shields need a proficiency you don't have yet.</p>
      <p v-if="startsWith" class="small">You also start with: {{ startsWith }}</p>
      <div class="card-stack">
        <WeaponCard
          v-for="{ card, level, moreToLearn } in sheet.cards"
          :key="card.id"
          :weapon="card"
          :level="level"
          :more-to-learn="moreToLearn"
        />
        <ArmorCard v-if="sheet.armor" :armor="sheet.armor" />
      </div>
    </div>

    <SpellPicker v-else-if="current === 'Magic'" v-model="spells" :slots="sheet.spellSlots" :holdings="sheet" />

    <div v-else-if="current === 'Extra points'" class="panel stack">
      <div class="panel-head">
        <h2>Extra points</h2>
      </div>
      <HelpButton title="Extra points">
        <p>
          Put a few points where you like: {{ EXTRA_STAT_POINTS }} go into your stats and {{ EXTRA_PROFICIENCY_POINTS }}
          into any proficiencies, the kinds of blue magic included. Spread them out, or put them all in one.
        </p>
        <p>Magic values (green, blue, yellow and black) can't take points.</p>
        <p>
          A point in a weapon proficiency unlocks that kind of weapon in Equipment, the next step, and a point in a kind
          of magic can unlock spells. With no weapon you start with +{{ NO_WEAPON_UNARMED }} Unarmed.
        </p>
      </HelpButton>

      <div class="point-pool">
        <div class="panel-head">
          <h3>Stats</h3>
          <span class="points-pill" :class="pillState(statsLeft)">{{ describeLeft(statsLeft, budget.stats) }}</span>
        </div>
        <PointSpender v-model="extraPoints" :groups="STAT_GROUPS" :left="statsLeft" :values="sheet.stats" />
      </div>

      <div class="point-pool">
        <div class="panel-head">
          <h3>Proficiencies</h3>
          <span class="points-pill" :class="pillState(proficienciesLeft)">
            {{ describeLeft(proficienciesLeft, budget.proficiencies) }}
          </span>
        </div>
        <PointSpender
          v-model="extraPoints"
          :groups="PROFICIENCY_NAMES"
          :left="proficienciesLeft"
          :values="sheet.proficiencies"
          pick-from-list
        />
      </div>
    </div>

    <div v-else class="stack">
      <div v-if="todos.length" class="panel stack">
        <div class="panel-head">
          <h2>To do</h2>
          <span class="muted small">
            {{ blockingCount ? `${blockingCount} to fix before you can save` : 'You can save, but have a look first' }}
          </span>
        </div>
        <HelpButton title="To do">
          <p><span class="todo-key blocking">Red</span>: must be fixed before you can save.</p>
          <p><span class="todo-key">Amber</span>: worth a look, but your GM may allow it.</p>
          <p>Click one to go to the step where you fix it.</p>
        </HelpButton>
        <ul class="todo-list">
          <li v-for="todo in todos" :key="todo.text">
            <button class="todo" :class="{ blocking: todo.blocking }" @click="goTo(todo.step)">
              <span>{{ todo.text }}</span>
              <span class="todo-step">{{ todo.step }} →</span>
            </button>
          </li>
        </ul>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>Stats</h2>
        </div>
        <HelpButton title="Stats">
          <p>Health, your five stats and your four magic values. Hover a number to see where it comes from.</p>
          <p>
            The magic values (green on top, blue left, yellow right, black at the bottom) are the most charge you can
            hold in each colour, for casting spells.
          </p>
        </HelpButton>
        <div class="stats-and-magic">
          <StatRow :sheet="sheet" />
          <MagicDiamond :values="sheet.magic" :sources="sheet.sources" caption="Magic" />
        </div>
      </div>
      <ProficiencyBlock :sheet="sheet" />
      <ReviewLoadout :character="draft" :sheet="sheet" />
    </div>

    <div class="row between actions">
      <button @click="emit('cancel')">Cancel</button>
      <div class="row">
        <button :disabled="step === 0" @click="step--">Back</button>
        <button v-if="step < steps.length - 1" class="primary" @click="step++">Next</button>
        <span v-if="step === steps.length - 1 && blockingCount" class="muted small">{{ blockingCount }} to fix above</span>
        <button v-if="step === steps.length - 1" class="primary" :disabled="blockingCount > 0" @click="submit">Save character</button>
      </div>
    </div>
  </section>
</template>
