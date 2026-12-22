<script setup lang="ts">
import { computed } from 'vue'
import { DICE_FROM_LEVEL, diceCost, maxDiceFor, tooManyDice } from '@/data/rules'
import { canAddDie, canUpgrade, describeDice, stepDown, stepUp } from '@/logic/character/dice'
import type { DieSize } from '@/types'

const props = defineProps<{ levels: number }>()
const dice = defineModel<DieSize[]>({ required: true })

const used = computed(() => diceCost(dice.value))
const max = computed(() => maxDiceFor(props.levels))
const tooMany = computed(() => tooManyDice(dice.value.length, props.levels))
/** The level the next die can be had from, when this level's are all there. */
const nextFrom = computed(() => (dice.value.length >= max.value ? DICE_FROM_LEVEL[max.value] : undefined))

function addDie() {
  dice.value = [...dice.value, 4]
}

function upgrade(index: number) {
  dice.value = dice.value.map((die, i) => (i === index ? stepUp(die) : die))
}

function downgrade(index: number) {
  const lower = stepDown(dice.value[index])
  dice.value =
    lower === null
      ? dice.value.filter((_, i) => i !== index)
      : dice.value.map((die, i) => (i === index ? lower : die))
}
</script>

<template>
  <div class="stack">
    <p>
      <strong>{{ used }}</strong> of <strong>{{ levels }}</strong> levels spent ·
      <strong>{{ dice.length }}</strong> of <strong>{{ max }}</strong> dice ·
      {{ describeDice(dice) }}
    </p>

    <ul class="dice">
      <li v-for="(die, i) in dice" :key="i" class="die-edit">
        <span class="die-face">d{{ die }}</span>
        <button
          class="small"
          title="Upgrade one step (1 level)"
          :disabled="!canUpgrade(dice, i, levels)"
          @click="upgrade(i)"
        >
          ▲
        </button>
        <button class="small" title="Downgrade one step, or remove a d4" @click="downgrade(i)">▼</button>
      </li>
    </ul>

    <div>
      <button
        :disabled="!canAddDie(dice, levels)"
        :title="nextFrom ? `One more die from level ${nextFrom}` : undefined"
        @click="addDie"
      >
        Add a d4 (1 level)
      </button>
    </div>

    <p v-if="used > levels" class="error">These dice cost more levels than you have.</p>
    <p v-if="tooMany" class="error">{{ tooMany }}.</p>
  </div>
</template>
