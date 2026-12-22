<script setup lang="ts">
import { computed } from 'vue'

// A list of names, like a place's skills: each one with a ✕ to take it off, and a list to add another. For things that
// go by id, `names` are ids, and `nameOf` says what each is called.

const props = withDefaults(
  defineProps<{ names: readonly string[]; label: string; placeholder?: string; nameOf?: (id: string) => string }>(),
  { placeholder: 'Add…', nameOf: (name: string) => name },
)
const picked = defineModel<string[]>({ required: true })

const unused = computed(() => props.names.filter((name) => !picked.value.includes(name)))
/** Picked names that aren't in the list (any more), e.g. a spell taken out of the homebrew. */
const isMissing = (name: string) => !props.names.includes(name)

function add(event: Event) {
  const select = event.target as HTMLSelectElement
  const name = select.value
  select.value = ''
  if (name && !picked.value.includes(name)) picked.value = [...picked.value, name]
}

function remove(name: string) {
  picked.value = picked.value.filter((n) => n !== name)
}
</script>

<template>
  <fieldset class="name-chips">
    <legend>{{ label }}</legend>
    <div v-if="picked.length" class="row tight wrap">
      <span v-for="name in picked" :key="name" class="name-chip" :class="{ missing: isMissing(name) }">
        {{ nameOf(name) }}<template v-if="isMissing(name)"> (not there)</template>
        <button type="button" class="small" :aria-label="`Take ${nameOf(name)} off`" @click="remove(name)">✕</button>
      </span>
    </div>
    <select value="" :aria-label="`${label}: add`" @change="add">
      <option value="">{{ placeholder }}</option>
      <option v-for="name in unused" :key="name" :value="name">{{ nameOf(name) }}</option>
    </select>
  </fieldset>
</template>
