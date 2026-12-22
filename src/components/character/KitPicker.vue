<script setup lang="ts">
import type { KitStack } from '@/logic/character/inventory'
import type { EntryId } from '@/types'

// Which medical kit to use for a Medicine check, or none. A check uses the kit up. Without any kits there's nothing to pick.
defineProps<{ kits: KitStack[] }>()
const picked = defineModel<EntryId<'items'> | null>({ required: true })
</script>

<template>
  <label v-if="kits.length" title="Each check uses one up, whether it passes or not">
    Medical kit
    <select v-model="picked">
      <option :value="null">No kit</option>
      <option v-for="{ kit, count } in kits" :key="kit.id" :value="kit.id">
        {{ kit.name }}: {{ kit.medicine }} easier, {{ count }} left
      </option>
    </select>
  </label>
</template>
