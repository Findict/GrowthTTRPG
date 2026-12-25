<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { STAT_NAMES } from '@/data/load'
import { hasTrait } from '@/logic/character/traitEffects'
import { useLuckUsed } from '@/logic/character/playState'
import { describeCheck, rollCheck, rollSavingThrow, type CheckResult } from '@/logic/character/wounds'
import { tellCheck } from '@/logic/lobby/rolls'
import type { Character } from '@/types'
import type { PickedCheck } from './checks'

// Rolling a check on the stat or proficiency that was clicked (Rules/Characters/Checks), with what the GM says goes onto
// the d20. It stays at the bottom of the screen, wherever on the sheet that was.

const props = defineProps<{
  character: Character
  /** Someone else's character: their luck isn't ours to use. */
  viewOnly?: boolean
}>()
const picked = defineModel<PickedCheck | null>({ required: true })

/** What goes onto the d20: +5 is harder, −5 is easier. */
const modifier = ref<number | ''>(0)
const result = ref<CheckResult | null>(null)
watch(picked, () => {
  modifier.value = 0
  result.value = null
})

/** With a proficiency at 0, they can't do it at all. A stat at 0 can still pass an easy one. */
const isStat = computed(() => STAT_NAMES.includes(picked.value?.name ?? ''))
const cant = computed(() => !isStat.value && picked.value?.value === 0)

const luckUsed = useLuckUsed(props.character.id)
const canReroll = computed(
  () => !props.viewOnly && result.value?.passed === false && hasTrait(props.character, 'lucky') && !luckUsed.value,
)

function roll(lucky = false) {
  if (!picked.value || cant.value) return
  const onDie = Math.round(Number(modifier.value) || 0)
  result.value = isStat.value ? rollSavingThrow(picked.value.value, onDie) : rollCheck(picked.value.value, -onDie)
  tellCheck(props.character.id, `${lucky ? 'Lucky, again: ' : ''}${describeCheck(result.value, picked.value.name)}`, result.value.passed)
}

function reroll() {
  luckUsed.value = true
  roll(true)
}
</script>

<template>
  <form v-if="picked" class="panel check-roll" role="dialog" :aria-label="`${picked.name} check`" @submit.prevent="roll()">
    <strong>{{ picked.name }} {{ picked.value }}</strong>
    <span v-if="cant" class="small">At 0 you can't do this: you have to learn it first.</span>
    <template v-else>
      <label class="inline small" title="From the GM: above 0 is harder, below 0 is easier">
        d20 +
        <input v-model.number="modifier" class="narrow" type="number" min="-40" max="60" aria-label="Goes onto the d20: above 0 is harder" />
      </label>
      <button type="submit" class="small primary">{{ result ? 'Roll again' : 'Roll' }}</button>
      <button v-if="canReroll" type="button" class="small" @click="reroll">Lucky: reroll it</button>
      <span v-if="result" role="status" class="check-result" :class="result.passed ? 'passed' : 'failed'">
        {{ describeCheck(result, picked.name) }}
      </span>
    </template>
    <button type="button" class="small" aria-label="Close the check" @click="picked = null">✕</button>
  </form>
</template>

<style scoped>
.check-roll {
  position: fixed;
  bottom: 0.8rem;
  left: 50%;
  z-index: 60;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem 0.8rem;
  max-width: calc(100vw - 1.2rem);
  width: max-content;
  padding: 0.6rem 0.9rem;
  transform: translateX(-50%);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.45);
}
</style>
