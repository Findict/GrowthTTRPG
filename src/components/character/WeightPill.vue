<script setup lang="ts">
import { showWeight } from '@/data/items'
import type { CharacterSheet } from '@/types'

// What a character's things weigh, of the most they can carry: red when it's too much.
defineProps<{ sheet: CharacterSheet }>()
</script>

<template>
  <span
    class="points-pill"
    :class="sheet.weight > sheet.maxWeight ? 'over' : 'done'"
    :title="`You can carry as much as your Strength: ${sheet.maxWeight}`"
  >
    Weight {{ showWeight(sheet.weight) }} of {{ sheet.maxWeight }}
  </span>
</template>
