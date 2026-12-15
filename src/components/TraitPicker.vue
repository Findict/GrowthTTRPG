<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from './HelpButton.vue'
import TraitChips from './TraitChips.vue'
import { RARITIES, RARITY_WEIGHT, TRAIT_DRAW, TRAIT_PICK } from '../data/rules'
import { countPicked, isPickable, OTHER_TRAITS, PICKABLE_TRAITS } from '../data/traits'
import type { Trait } from '../types'

/** All the character's traits: the ones picked at creation, and any earned or given ones. */
const traits = defineModel<string[]>({ required: true })

const mode = ref<'draw' | 'free'>('draw')
// When editing a character, start from the traits they already have.
const drawn = ref<string[]>(PICKABLE_TRAITS.filter((t) => traits.value.includes(t.name)).map((t) => t.name))

const pickedCount = computed(() => countPicked(traits.value))

/** Draws traits at random without repeats. Rarer traits come up less often. */
function drawTraits() {
  const pool = PICKABLE_TRAITS.filter((trait) => RARITY_WEIGHT[trait.rarity] > 0)
  const result: Trait[] = []
  while (result.length < TRAIT_DRAW && pool.length > 0) {
    const total = pool.reduce((sum, trait) => sum + RARITY_WEIGHT[trait.rarity], 0)
    let roll = Math.random() * total
    let index = pool.findIndex((trait) => (roll -= RARITY_WEIGHT[trait.rarity]) < 0)
    if (index === -1) index = pool.length - 1
    result.push(...pool.splice(index, 1))
  }
  drawn.value = result.map((trait) => trait.name)
  // Keep picks that were drawn again, and every earned or given trait.
  traits.value = traits.value.filter((name) => drawn.value.includes(name) || !PICKABLE_TRAITS.some((t) => t.name === name))
}

/** Grouped by rarity (common first), and by name within each. */
function byRarity(list: Trait[]) {
  return RARITIES.map(({ rarity, label }) => ({
    label,
    traits: list.filter((trait) => trait.rarity === rarity).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.traits.length > 0)
}

const shownGroups = computed(() =>
  byRarity(mode.value === 'free' ? PICKABLE_TRAITS : PICKABLE_TRAITS.filter((trait) => drawn.value.includes(trait.name))),
)
/** Earned or given traits the character already has. They can't be picked here. */
const heldOther = computed(() => OTHER_TRAITS.filter((trait) => traits.value.includes(trait.name)))

function has(name: string) {
  return traits.value.includes(name)
}

function toggle(trait: Trait) {
  if (has(trait.name)) traits.value = traits.value.filter((n) => n !== trait.name)
  else if (!isPickable(trait) || pickedCount.value < TRAIT_PICK) traits.value = [...traits.value, trait.name]
}
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Traits</h2>
      <span class="muted small">Picked {{ pickedCount }} of {{ TRAIT_PICK }}</span>
    </div>
    <HelpButton title="Traits">
      <p>
        Recommended: draw {{ TRAIT_DRAW }} random traits and pick {{ TRAIT_PICK }}. Only draw again, or pick from all
        traits, if your GM allows it.
      </p>
      <p>From most to least common: Common, Uncommon, Rare and Legendary. Rarer traits come up less often when drawing.</p>
      <p>
        Some traits can't be picked: you earn them in play, or they're given to you, like a <strong>curse</strong>.
      </p>
    </HelpButton>

    <div class="row wrap">
      <label class="inline">
        <input v-model="mode" type="radio" value="draw" />
        Draw {{ TRAIT_DRAW }}, pick {{ TRAIT_PICK }}
      </label>
      <label class="inline">
        <input v-model="mode" type="radio" value="free" />
        Pick from all traits
      </label>
    </div>

    <div v-if="mode === 'draw'">
      <button class="primary" @click="drawTraits">
        {{ drawn.length ? 'Draw again' : `Draw ${TRAIT_DRAW} traits` }}
      </button>
    </div>

    <div v-for="group in shownGroups" :key="group.label">
      <h3>{{ group.label }}</h3>
      <ul class="trait-grid">
        <li v-for="trait in group.traits" :key="trait.name">
          <button
            class="trait"
            :class="[trait.rarity, { selected: has(trait.name) }]"
            :disabled="!has(trait.name) && pickedCount >= TRAIT_PICK"
            @click="toggle(trait)"
          >
            <span class="row between">
              <strong>{{ trait.name }}</strong>
              <span class="badge">{{ group.label }}</span>
            </span>
            <em>{{ trait.description }}</em>
            <span class="small">{{ trait.effects }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div v-if="heldOther.length" class="stack">
      <h3>Given or earned</h3>
      <TraitChips :traits="heldOther" />
    </div>
  </div>
</template>
