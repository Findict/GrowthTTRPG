<script setup lang="ts">
import { computed } from 'vue'
import { rolls } from '@/logic/lobby/rolls'

// Every roll in the lobby, for the GM: the latest on top. Next to the lobby on a wide screen, folded up above it on a
// narrow one.

defineProps<{ open: boolean }>()

const lines = computed(() => [...rolls.value].reverse())

/** Above the latest roll of each turn: which turn it was. */
const heading = (i: number) => {
  const { turn } = lines.value[i]
  if (i > 0 && lines.value[i - 1].turn === turn) return ''
  return turn === null ? 'Outside a fight' : `Turn ${turn}`
}

const timeOf = (at: string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <details class="panel roll-log" :open="open">
    <summary><h2>Rolls</h2></summary>
    <p v-if="!lines.length" class="muted small">Everything the players and the enemies roll shows here.</p>
    <ol v-else class="small" role="log" aria-label="Rolls, the latest first">
      <template v-for="(line, i) in lines" :key="line.id">
        <li v-if="heading(i)" class="roll-turn muted">{{ heading(i) }}</li>
        <li class="roll-line" :class="[`by-${line.side}`, { undone: line.undone }]" :title="timeOf(line.at)">
          <strong>{{ line.who }}</strong> {{ line.name }}<template v-if="line.note">: <span
            :class="{ 'check-result': line.passed !== null, passed: line.passed === true, failed: line.passed === false }"
          >{{ line.note }}</span></template>
          <span v-if="line.undone" class="muted"> (taken back)</span>
        </li>
      </template>
    </ol>
  </details>
</template>
