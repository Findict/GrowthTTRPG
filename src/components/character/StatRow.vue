<script setup lang="ts">
import InfoTip from '@/components/shared/InfoTip.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { STATS } from '@/data/stats'
import { useCheckable } from './checks'
import type { CharacterSheet } from '@/types'

// Health and the five stats. Hover a number to see where it comes from; on a sheet, click a stat to roll a check.
defineProps<{ sheet: CharacterSheet }>()

const checkable = useCheckable()
</script>

<template>
  <div class="stat-grid">
    <InfoTip as="div" class="stat">
      <span class="muted small">Health</span>
      <strong :class="{ zero: sheet.health === 0 }">{{ sheet.health }}</strong>
      <template #tip>
        <p class="tip-title">Health</p>
        <SourceList :lines="sheet.sources.Health" :total="sheet.health" />
      </template>
    </InfoTip>
    <InfoTip v-for="stat in STATS" :key="stat" as="div" class="stat" v-bind="checkable(stat, sheet.stats[stat])">
      <span class="muted small">{{ stat }}</span>
      <strong :class="{ zero: sheet.stats[stat] === 0 }">{{ sheet.stats[stat] }}</strong>
      <template #tip>
        <p class="tip-title">{{ stat }}</p>
        <SourceList :lines="sheet.sources[stat]" :total="sheet.stats[stat]" />
      </template>
    </InfoTip>
  </div>
</template>
