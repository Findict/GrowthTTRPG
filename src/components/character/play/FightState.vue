<script setup lang="ts">
import { computed } from 'vue'
import { showWeight } from '@/data/items'
import { describeThing, inventoryOf, thingKey, wornThings } from '@/logic/character/inventory'
import { isMarked } from '@/logic/character/marks'
import { clearFight } from '@/logic/character/play'
import { hasTrait, mustFlee } from '@/logic/character/traitEffects'
import { leaveBehind } from '@/logic/character/weaponMoves'
import { othersOf } from '@/logic/lobby/joinFight'
import type { Character } from '@/types'
import { usePlayTab } from './context'

// On top of the Play tab, only when it matters: what to drop when they carry too much, what a trait makes them do, and
// outside a lobby, what the app can't know by itself.

const props = defineProps<{ character: Character }>()
const { fight, marks, play, state, tooMuch, weaponState } = usePlayTab()

/** Everything that weighs something, the heaviest first. A weapon on the ground weighs nothing already. */
const heavy = computed(() =>
  [
    ...wornThings(props.character)
      .filter(({ slot }) => slot !== 'weapon' || weaponState.value !== 'dropped')
      .map(({ slot, thing }) => ({ key: slot as string, thing, count: 1 })),
    ...inventoryOf(props.character).map(({ count, ...thing }) => ({ key: thingKey(thing), thing, count })),
  ]
    .map((one) => ({ ...one, info: describeThing(one.thing) }))
    .filter(({ info }) => info.weight > 0)
    .sort((a, b) => b.info.weight - a.info.weight),
)

const flees = computed(() => state.value !== 'dead' && mustFlee(props.character, marks))
const waitsForHit = computed(() => hasTrait(props.character, 'pacifist') && !marks.hurt && othersOf(props.character.id) === null)

/** By hand, outside the GM's fight. */
const over = computed(() => fight.value === null && (isMarked(marks) || weaponState.value === 'dropped'))
</script>

<template>
  <div v-if="tooMuch > 0" class="incoming-attack" role="alert">
    <span>
      <strong>You carry {{ showWeight(tooMuch) }} too much.</strong> You can't move or use dice until you've dropped enough.
    </span>
    <span class="incoming-answers">
      <button
        v-for="one in heavy"
        :key="one.key"
        type="button"
        class="small"
        :title="one.count > 1 ? `Leaves one of your ${one.count} behind` : 'Leaves it behind'"
        @click="leaveBehind(play, character, one.thing)"
      >
        Drop {{ one.info.name }} ({{ showWeight(one.info.weight) }})
      </button>
    </span>
  </div>
  <p v-if="flees" class="small play-todo"><strong>Coward:</strong> you were attacked, so your next die goes on moving away.</p>
  <label v-if="waitsForHit" class="inline small">
    <input v-model="marks.allyHurt" type="checkbox" />
    Pacifist: an ally has been hit in this fight
  </label>
  <div v-if="over">
    <button type="button" class="small" title="Armor counts in full, your weapon is loaded, and what you threw or dropped is back" @click="clearFight(play)">
      The fight is over
    </button>
  </div>
</template>

<style scoped src="./shared.css"></style>
