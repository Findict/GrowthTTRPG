<script setup lang="ts">
import { computed } from 'vue'

// Numbers by name, like a trait's { "Strength": 2, "Sneaking": -1 }: a row per name, and a list to add another. For
// things that go by id, `names` are ids, and `nameOf` says what each is called.

const props = withDefaults(
  defineProps<{ names: readonly string[]; label: string; min?: number; nameOf?: (id: string) => string }>(),
  { min: undefined, nameOf: (name: string) => name },
)
const amounts = defineModel<Record<string, number>>({ required: true })

const rows = computed(() => Object.entries(amounts.value))
const unused = computed(() => props.names.filter((name) => !(name in amounts.value)))

/** While typing (`done` false), only a whole number counts: "-" or an empty field wait for the rest. */
function setAmount(name: string, event: Event, done: boolean) {
  const text = (event.target as HTMLInputElement).value.trim()
  const value = Math.round(Number(text))
  if (!done && (text === '' || !Number.isFinite(value))) return
  amounts.value = { ...amounts.value, [name]: Number.isFinite(value) ? value : 0 }
}

/** Another name in the same place in the list. */
function rename(from: string, event: Event) {
  const to = (event.target as HTMLSelectElement).value
  if (!to || to === from) return
  amounts.value = Object.fromEntries(rows.value.map(([name, amount]) => [name === from ? to : name, amount]))
}

function remove(name: string) {
  amounts.value = Object.fromEntries(rows.value.filter(([n]) => n !== name))
}

function add(event: Event) {
  const select = event.target as HTMLSelectElement
  const name = select.value
  select.value = ''
  if (name) amounts.value = { ...amounts.value, [name]: 1 }
}
</script>

<template>
  <fieldset class="amounts-editor">
    <legend>{{ label }}</legend>
    <div v-for="[name, amount] in rows" :key="name" class="row amount-row">
      <select :value="name" :aria-label="`${label}: which`" @change="rename(name, $event)">
        <option :value="name">{{ nameOf(name) }}{{ names.includes(name) ? '' : ' (not there)' }}</option>
        <option v-for="other in unused" :key="other" :value="other">{{ nameOf(other) }}</option>
      </select>
      <input
        class="narrow"
        type="number"
        :min="min"
        :value="amount"
        :aria-label="`${nameOf(name)}: how much`"
        @input="setAmount(name, $event, false)"
        @change="setAmount(name, $event, true)"
      />
      <button type="button" class="small" :aria-label="`Take ${nameOf(name)} off`" @click="remove(name)">✕</button>
    </div>
    <select class="amount-add" value="" :aria-label="`${label}: add`" @change="add">
      <option value="">Add…</option>
      <option v-for="name in unused" :key="name" :value="name">{{ nameOf(name) }}</option>
    </select>
  </fieldset>
</template>
