<script setup lang="ts">
import { computed } from 'vue'

// Put extra points into stats or proficiencies: − and + per name. For a long list, only what has points is listed,
// with a dropdown to add another.

const props = defineProps<{
  /** What the points can go into, in groups (the groups only show in the dropdown). */
  groups: { name: string; names: readonly string[] }[]
  /** Points left to spend from this pool. Below 0 when too many are spent. */
  left: number
  /** The numbers now, points included. */
  values: Record<string, number>
  /** Only list what has points, with a dropdown to add another. */
  pickFromList?: boolean
}>()

/** Every extra point, by name. Names outside `groups` are left alone. */
const points = defineModel<Record<string, number>>({ required: true })

const has = (name: string) => (points.value[name] ?? 0) > 0

const shown = computed(() => {
  const names = props.groups.flatMap((group) => group.names)
  return props.pickFromList ? names.filter(has) : names
})

function change(name: string, by: number) {
  const next = Math.max(0, (points.value[name] ?? 0) + by)
  const updated = { ...points.value }
  if (next === 0) delete updated[name]
  else updated[name] = next
  points.value = updated
}

function addFrom(event: Event) {
  const select = event.target as HTMLSelectElement
  if (select.value) change(select.value, 1)
  select.value = ''
}
</script>

<template>
  <div class="point-spender">
    <ul v-if="shown.length" class="point-list">
      <li v-for="name in shown" :key="name" class="point-row" :class="{ spent: has(name) }">
        <span class="point-name">{{ name }}</span>
        <span class="point-value" :title="`${name} is ${values[name] ?? 0}, your points included`">
          {{ values[name] ?? 0 }}
        </span>
        <span class="point-controls">
          <button
            class="point-button"
            :disabled="!has(name)"
            :aria-label="`Take a point back from ${name}`"
            @click="change(name, -1)"
          >
            −
          </button>
          <span class="point-count">+{{ points[name] ?? 0 }}</span>
          <button
            class="point-button"
            :disabled="left <= 0"
            :aria-label="`Put a point in ${name}`"
            @click="change(name, 1)"
          >
            +
          </button>
        </span>
      </li>
    </ul>
    <select v-if="pickFromList" class="point-add" :disabled="left <= 0" aria-label="Put a point in" @change="addFrom">
      <option value="">{{ left > 0 ? 'Put a point in…' : 'No points left' }}</option>
      <optgroup v-for="group in groups" :key="group.name" :label="group.name">
        <template v-for="name in group.names" :key="name">
          <option v-if="!has(name)" :value="name">{{ name }} ({{ values[name] ?? 0 }})</option>
        </template>
      </optgroup>
    </select>
  </div>
</template>
