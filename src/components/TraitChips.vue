<script setup lang="ts">
import InfoTip from './InfoTip.vue'
import type { Trait } from '../types'

// Trait names only. Hover one to see what it does.
defineProps<{ traits: Trait[] }>()
</script>

<template>
  <p v-if="traits.length === 0" class="muted small">No traits.</p>
  <ul v-else class="trait-chips">
    <InfoTip v-for="trait in traits" :key="trait.name" as="li" class="chip" :class="trait.rarity">
      {{ trait.name }}
      <template #tip>
        <p class="tip-title">{{ trait.name }}</p>
        <p class="tip-muted">{{ trait.description }}</p>
        <p>{{ trait.effects }}</p>
      </template>
    </InfoTip>
  </ul>
</template>
