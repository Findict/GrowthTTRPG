<script setup lang="ts">
import { ref } from 'vue'
import { STATS } from '@/data/stats'
import { describeCheck, rollSavingThrow } from '@/logic/character/wounds'
import type { StatName } from '@/types'

// Rolling a saving throw by hand (Rules/Characters/Checks#Saving throws), e.g. "Dexterity save −5": for a character on
// the Play tab, and for a GM's enemy.

const props = defineProps<{ stats: Record<string, number> }>()
const emit = defineEmits<{ rolled: [text: string, passed: boolean] }>()

const stat = ref<StatName>('Dexterity')
/** What goes onto the d20: the spell's difficulty and its roll. */
const modifier = ref<number | ''>(0)
const result = ref<{ text: string; passed: boolean } | null>(null)

function roll() {
  const check = rollSavingThrow(props.stats[stat.value] ?? 0, Math.round(Number(modifier.value) || 0))
  result.value = { text: describeCheck(check, stat.value), passed: check.passed }
  emit('rolled', result.value.text, check.passed)
}
</script>

<template>
  <form class="saving-throw small" @submit.prevent="roll">
    <label class="inline">
      Saving throw
      <select v-model="stat">
        <option v-for="name in STATS" :key="name" :value="name">{{ name }} {{ stats[name] ?? 0 }}</option>
      </select>
    </label>
    <label class="inline">
      d20 +
      <input v-model.number="modifier" class="narrow" type="number" min="-40" max="60" aria-label="Goes onto the d20, e.g. -5" />
    </label>
    <button type="submit" class="small">Roll</button>
    <span v-if="result" role="status" class="check-result" :class="result.passed ? 'passed' : 'failed'">{{ result.text }}</span>
  </form>
</template>
