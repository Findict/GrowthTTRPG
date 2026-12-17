<script setup lang="ts">
import { describeCasting, describeNeeds, spellEdge } from '../data/spells'
import type { Spell } from '../types'

defineProps<{
  spell: Spell
  /** What the character no longer has to prepare this spell, e.g. after changing traits. */
  missing?: string[]
}>()
</script>

<template>
  <!-- The same cut crystal as the review's spell tiles (see .crystal-tile) -->
  <div class="spell-card crystal-tile" :class="spellEdge(spell)">
    <div class="card-head">
      <h3>{{ spell.name }}</h3>
      <span class="card-kind">{{ spell.group }}</span>
    </div>
    <p class="card-flavor">{{ spell.description }}</p>
    <p class="card-meta small">Needs {{ describeNeeds(spell) }}</p>
    <p class="card-meta small">Casting: {{ describeCasting(spell) }}</p>
    <p v-if="missing?.length" class="error small">Missing: {{ missing.join(', ') }}</p>
  </div>
</template>
