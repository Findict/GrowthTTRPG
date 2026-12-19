<script setup lang="ts">
import { computed, ref } from 'vue'
import { describeRarity, findTrait, isCurse, OBTAINABLE_TRAITS } from '@/data/traits'
import { changeTrait, type TraitChange } from '@/logic/lobby/lobby'
import type { Character } from '@/types'

// The GM gives the character a player brought something in play: for now, traits (a curse too), and takes away
// what they gave, or lifts a curse. The player's app makes the change and sends the character back, so the list
// here shows it once it's done. Weapons and items come here once characters have an inventory.

const props = defineProps<{ playerId: string; character: Character }>()

const toGive = ref('')
const status = ref('')

const held = computed(() => props.character.traits)
const given = computed(() => props.character.givenTraits ?? [])

/** Obtainable traits they don't have yet: traits, then curses. */
const giveable = computed(() => OBTAINABLE_TRAITS.filter((trait) => !held.value.includes(trait.name)))
const giveableTraits = computed(() => giveable.value.filter((trait) => !isCurse(trait)))
const giveableCurses = computed(() => giveable.value.filter(isCurse))

/** What can be taken away: every curse they have (lifted), and the other traits the GM gave (taken back). */
const takeable = computed(() =>
  held.value
    .map((name) => ({ name, trait: findTrait(name) }))
    .filter(({ name, trait }) => (trait && isCurse(trait)) || given.value.includes(name))
    .map(({ name, trait }) => ({ name, trait, change: (trait && isCurse(trait) ? 'lift' : 'take') as TraitChange })),
)

const who = computed(() => props.character.name || 'them')

function send(change: TraitChange, trait: string) {
  if (!trait) return
  const done = changeTrait(props.playerId, change, trait)
  const what = change === 'give' ? `Gave ${who.value} ${trait}` : change === 'lift' ? `Lifted ${trait}` : `Took back ${trait}`
  status.value = done ? `${what}: it shows here once their app has it.` : "Couldn't: they're not connected."
  if (done && change === 'give') toGive.value = ''
}
</script>

<template>
  <div class="give-menu stack">
    <div class="row wrap">
      <label class="inline small">
        Give a trait
        <select v-model="toGive">
          <option value="">Pick one</option>
          <optgroup v-if="giveableTraits.length" label="Traits">
            <option v-for="trait in giveableTraits" :key="trait.name" :value="trait.name">
              {{ trait.name }} ({{ describeRarity(trait) }})
            </option>
          </optgroup>
          <optgroup v-if="giveableCurses.length" label="Curses">
            <option v-for="trait in giveableCurses" :key="trait.name" :value="trait.name">
              {{ trait.name }} ({{ describeRarity(trait) }})
            </option>
          </optgroup>
        </select>
      </label>
      <button type="button" class="small" :disabled="!toGive" @click="send('give', toGive)">Give</button>
    </div>
    <p v-if="giveable.length === 0" class="muted small">
      No Obtainable traits left to give. Homebrew can add some: give a trait the Obtainable flag.
    </p>
    <ul v-if="takeable.length" class="plain stack give-held">
      <li v-for="item in takeable" :key="item.name" class="row wrap">
        <span class="chip" :class="[item.trait?.rarity, { curse: item.change === 'lift' }]">{{ item.name }}</span>
        <span class="muted small">{{ item.change === 'lift' ? 'Curse' : 'You gave it' }}</span>
        <button type="button" class="small" @click="send(item.change, item.name)">
          {{ item.change === 'lift' ? 'Lift the curse' : 'Take it back' }}
        </button>
      </li>
    </ul>
    <p v-if="status" class="muted small" role="status">{{ status }}</p>
  </div>
</template>
