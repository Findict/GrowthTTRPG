<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { RARITIES } from '@/data/rules'
import { DRAFT_TRAITS } from '@/data/traits'
import {
  countByRarity,
  describeCounts,
  describeTraitRules,
  estimateByRarity,
  hasChoice,
  MAX_TRAIT_DRAW,
  TRAIT_MODES,
  type PerRarity,
  type TraitMode,
  type TraitRules,
} from '@/logic/rulesets/traitRules'
import type { TraitRarity } from '@/types'

// A campaign's draft mode: how players get their traits, with its numbers, and about what a player ends up with.
// The Draft traits counted are the ones in use: the campaign's, with its homebrew.

const props = defineProps<{ rules: TraitRules }>()
const emit = defineEmits<{ change: [rules: Partial<TraitRules>] }>()

type NumberKey = 'draw' | 'pick' | 'pickFromAll' | 'rarityPick' | 'randomCount'
type RarityKey = 'rarityDraft' | 'rarityDraw' | 'chances'

const mode = computed(() => props.rules.mode)
const helpText = computed(() => TRAIT_MODES.find((m) => m.mode === mode.value)?.help ?? '')
const usesChances = computed(() => mode.value === 'random-draft' || mode.value === 'random-draw' || mode.value === 'total-random')

/** Out of range, a number is set to the nearest that works: the field shows that once the setting is saved. */
async function showSaved(input: HTMLInputElement, saved: () => number) {
  await nextTick()
  input.value = String(saved())
}

function setMode(event: Event) {
  emit('change', { mode: (event.target as HTMLSelectElement).value as TraitMode })
}

function setNumber(key: NumberKey, event: Event) {
  const input = event.target as HTMLInputElement
  emit('change', { [key]: Number(input.value) } as Partial<TraitRules>)
  void showSaved(input, () => props.rules[key])
}

function setForRarity(key: RarityKey, rarity: TraitRarity, event: Event) {
  const input = event.target as HTMLInputElement
  emit('change', { [key]: { ...props.rules[key], [rarity]: Number(input.value) } } as Partial<TraitRules>)
  void showSaved(input, () => props.rules[key][rarity])
}

const available = computed(() => countByRarity(DRAFT_TRAITS))
const estimate = computed(() => estimateByRarity(props.rules, DRAFT_TRAITS))

/** 6.9, 0.35, 3. */
function show(n: number): string {
  if (Number.isInteger(n)) return String(n)
  return n < 0.1 ? n.toFixed(2) : n.toFixed(1)
}

function describeEstimate(counts: PerRarity): string {
  const parts = RARITIES.map(({ rarity, label }) => `${show(counts[rarity])} ${label}`)
  return parts.join(', ')
}

const estimateText = computed(() => {
  if (mode.value === 'pick') return ''
  const total = RARITIES.reduce((sum, { rarity }) => sum + estimate.value[rarity], 0)
  const exact = mode.value === 'rarity-draft' || mode.value === 'rarity-draw'
  const what = hasChoice(mode.value) ? 'draws' : 'gets'
  return `A player ${what} ${exact ? '' : 'about '}${describeEstimate(estimate.value)}: ${show(total)} in all.`
})

/** Rarities asked for that there aren't enough Draft traits of. */
const short = computed(() => {
  const counts = mode.value === 'rarity-draft' ? props.rules.rarityDraft : mode.value === 'rarity-draw' ? props.rules.rarityDraw : null
  if (!counts) return ''
  const missing = RARITIES.filter(({ rarity }) => counts[rarity] > available.value[rarity])
  return missing.length
    ? `There aren't enough ${missing.map((r) => r.label).join(' or ')} Draft traits: players draw what there is.`
    : ''
})
</script>

<template>
  <div class="stack trait-rules">
    <label>
      How players get their traits
      <select :value="mode" @change="setMode">
        <option v-for="m in TRAIT_MODES" :key="m.mode" :value="m.mode">{{ m.label }}</option>
      </select>
    </label>
    <p class="muted small">{{ helpText }}</p>

    <div v-if="mode === 'random-draft'" class="row wrap">
      <label class="inline">
        Draw
        <input class="narrow" type="number" min="1" :max="MAX_TRAIT_DRAW" :value="rules.draw" @change="setNumber('draw', $event)" />
      </label>
      <label class="inline">
        pick
        <input class="narrow" type="number" min="0" :max="rules.draw" :value="rules.pick" @change="setNumber('pick', $event)" />
        traits
      </label>
    </div>
    <label v-else-if="mode === 'pick'" class="inline">
      Pick
      <input
        class="narrow"
        type="number"
        min="0"
        :max="MAX_TRAIT_DRAW"
        :value="rules.pickFromAll"
        @change="setNumber('pickFromAll', $event)"
      />
      traits
    </label>
    <label v-else-if="mode === 'random-draw'" class="inline">
      Give
      <input
        class="narrow"
        type="number"
        min="0"
        :max="MAX_TRAIT_DRAW"
        :value="rules.randomCount"
        @change="setNumber('randomCount', $event)"
      />
      random traits
    </label>

    <fieldset v-if="mode === 'rarity-draft' || mode === 'rarity-draw'" class="rarity-numbers">
      <legend>{{ mode === 'rarity-draft' ? 'Draw, of each rarity' : 'Give, of each rarity' }}</legend>
      <label v-for="r in RARITIES" :key="r.rarity" class="inline">
        <input
          class="narrow"
          type="number"
          min="0"
          :max="MAX_TRAIT_DRAW"
          :value="mode === 'rarity-draft' ? rules.rarityDraft[r.rarity] : rules.rarityDraw[r.rarity]"
          @change="setForRarity(mode === 'rarity-draft' ? 'rarityDraft' : 'rarityDraw', r.rarity, $event)"
        />
        {{ r.label }}
      </label>
    </fieldset>
    <label v-if="mode === 'rarity-draft'" class="inline">
      Pick
      <input
        class="narrow"
        type="number"
        min="0"
        :max="MAX_TRAIT_DRAW"
        :value="rules.rarityPick"
        @change="setNumber('rarityPick', $event)"
      />
      of them
    </label>

    <fieldset v-if="usesChances" class="rarity-numbers">
      <legend>Chance of each trait, by rarity</legend>
      <label v-for="r in RARITIES" :key="r.rarity" class="inline">
        <input
          class="narrow"
          type="number"
          min="0"
          max="100"
          step="0.1"
          :value="rules.chances[r.rarity]"
          @change="setForRarity('chances', r.rarity, $event)"
        />
        % {{ r.label }}
      </label>
    </fieldset>
    <p v-if="usesChances" class="muted small">
      {{
        mode === 'total-random'
          ? "Each Draft trait's own chance of being given."
          : 'How likely each trait is to be drawn, compared to the others.'
      }}
      Every trait of the same rarity is as likely as the others.
    </p>

    <p class="small">Players {{ describeTraitRules(rules) }}.</p>
    <p v-if="estimateText" class="small">{{ estimateText }}</p>
    <p v-if="short" class="small warning">{{ short }}</p>
    <p class="muted small">Draft traits to draw from: {{ describeCounts(available) }}.</p>
  </div>
</template>
