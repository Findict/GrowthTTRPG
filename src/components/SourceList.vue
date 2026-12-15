<script setup lang="ts">
import type { SourceLine } from '../types'

defineProps<{ lines: SourceLine[]; total: number }>()

function format(line: SourceLine): string {
  switch (line.kind) {
    case 'base':
      return String(line.amount)
    case 'add':
      return line.amount >= 0 ? `+${line.amount}` : `−${Math.abs(line.amount)}`
    case 'set':
      return `set to ${line.amount}`
    case 'limit':
      return `capped at ${line.amount}`
  }
}
</script>

<template>
  <table class="sources">
    <tbody>
      <tr v-for="(line, i) in lines" :key="i">
        <td>{{ line.label }}</td>
        <td class="num">{{ format(line) }}</td>
      </tr>
      <tr class="total">
        <td>Total</td>
        <td class="num">{{ total }}</td>
      </tr>
    </tbody>
  </table>
</template>
