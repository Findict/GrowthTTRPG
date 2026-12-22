<script setup lang="ts">
import { ref, watch } from 'vue'
import { describeLength } from '@/logic/downtime/downtime'

// An action in downtime that can go on for more than one time unit: its button, and then for how long.

const props = defineProps<{
  label: string
  /** The most time units it can take. */
  max: number
  /** How many it starts at: 1 when left out. */
  start?: number
  disabled?: boolean
}>()
const emit = defineEmits<{ go: [units: number] }>()

const open = ref(false)
const units = ref(1)

const within = (n: number) => Math.min(props.max, Math.max(1, Math.round(Number(n)) || 1))
const set = (n: number) => (units.value = within(n))
watch(
  () => props.max,
  () => set(units.value),
)

function pick() {
  if (props.max <= 1) {
    emit('go', 1)
    return
  }
  set(props.start ?? 1)
  open.value = true
}

function go() {
  emit('go', within(units.value))
  open.value = false
}
</script>

<template>
  <button v-if="!open" type="button" :disabled="disabled" @click="pick">{{ label }}{{ max > 1 ? '…' : ' (1 time unit)' }}</button>
  <span v-else class="how-long">
    <strong>{{ label }} for</strong>
    <span class="row tight">
      <button type="button" class="small" aria-label="One less" :disabled="units <= 1" @click="set(units - 1)">−</button>
      <input v-model.number="units" type="number" min="1" :max="max" class="narrow" aria-label="Time units" @change="set(units)" />
      <button type="button" class="small" aria-label="One more" :disabled="units >= max" @click="set(units + 1)">+</button>
      <button type="button" class="small" :disabled="units === max" @click="set(max)">All {{ max }}</button>
    </span>
    <span class="muted small">time {{ units === 1 ? 'unit' : 'units' }} ({{ describeLength(within(units)) }})</span>
    <span class="row tight">
      <button type="button" class="primary" :disabled="disabled" @click="go">Start</button>
      <button type="button" @click="open = false">Cancel</button>
    </span>
  </span>
</template>
