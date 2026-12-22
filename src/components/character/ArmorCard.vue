<script setup lang="ts">
import { armorLabel } from '@/data/armors'
import { describeWeight } from '@/data/items'
import type { Armor } from '@/types'

// The armor a character wears. What it does isn't decided yet.
defineProps<{ armor: Armor }>()
</script>

<template>
  <div class="weapon-card">
    <div class="card-head">
      <h3>{{ armor.name }}</h3>
      <span class="card-kind">Armor</span>
    </div>
    <p class="card-meta small">
      <strong>{{ armorLabel(armor.type) }}</strong> · {{ describeWeight(armor.weight) }}
    </p>
    <p v-if="armor.description" class="card-note small">{{ armor.description }}</p>
  </div>
</template>
