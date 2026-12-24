<script setup lang="ts">
import { computed } from 'vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { useCheckable } from '@/components/character/checks'
import type { CharacterSheet, Proficiency } from '@/types'
import { usePlayTab } from './context'

// Movement on the Play tab: your species' movement every turn, plus any dice spent on Move.

const props = defineProps<{ sheet: CharacterSheet }>()
const { isSlowed, movementFromDice, movementNow } = usePlayTab()

const MOVEMENT = PROFICIENCY_GROUPS.find((group) => group.name === 'Movement')?.proficiencies ?? []

/**
 * Traits whose effect is about how you move, e.g. Slowed.
 * Not traits that only add to a movement proficiency (Crystal Miner's +2 Climbing): that's in the number already.
 */
const movementTraits = computed(() =>
  props.sheet.traits.filter((trait) => /\b(speed|movement|move|moves|moving)\b/i.test(trait.effects)),
)

const checkable = useCheckable()
const value = (p: Proficiency) => props.sheet.proficiencies[p.name] ?? 0
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Movement</h2>
      <span class="muted small">{{ movementNow }} meters this turn</span>
    </div>
    <div class="play-movement-sum">
      <InfoTip class="mini-stat">
        <span>From your species</span>
        <strong>{{ sheet.movement }}</strong>
        <template #tip>
          <p class="tip-title">Movement</p>
          <p class="tip-muted">What you get every turn without spending dice.</p>
          <SourceList :lines="sheet.sources.Movement" :total="sheet.movement" />
        </template>
      </InfoTip>
      <span aria-hidden="true">+</span>
      <span class="mini-stat">
        <span>From dice</span>
        <strong :class="{ zero: movementFromDice === 0 }">{{ movementFromDice }}</strong>
      </span>
      <span v-if="isSlowed" class="mini-stat">
        <span>Slowed</span>
        <strong>÷ 2</strong>
      </span>
      <span aria-hidden="true">=</span>
      <span class="mini-stat play-movement-total">
        <span>This turn</span>
        <strong>{{ movementNow }}</strong>
      </span>
    </div>
    <h3 class="play-subhead">Movement checks</h3>
    <ul class="play-chips">
      <InfoTip v-for="p in MOVEMENT" :key="p.name" as="li" class="mini-stat" v-bind="checkable(p.name, value(p))">
        <span>{{ p.name }}</span>
        <strong :class="{ zero: value(p) === 0 }">{{ value(p) }}</strong>
        <template #tip>
          <p class="tip-title">{{ p.name }}</p>
          <p class="tip-muted">{{ p.covers }}</p>
          <SourceList :lines="sheet.sources[p.name]" :total="value(p)" />
        </template>
      </InfoTip>
    </ul>
    <ul v-if="movementTraits.length" class="play-notes small">
      <li v-for="trait in movementTraits" :key="trait.id">
        <strong>{{ trait.name }}:</strong> {{ trait.effects }}
      </li>
    </ul>
  </div>
</template>

<style scoped src="./shared.css"></style>

<style scoped>
.play-movement-total {
  border-color: #3f8a3a;
  background: #eef6e6;
}

.play-chips {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.play-notes {
  margin: 0;
  padding-left: 1.1rem;
}
</style>
