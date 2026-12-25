<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { findSpell, missingNeeds } from '@/data/spells'
import { knownSpells } from '@/logic/character/character'
import { nameOf } from '@/logic/homebrew/homebrew'
import type { Character, CharacterSheet, EntryId } from '@/types'

// Changing the spells a character has prepared, the whole set at once: in downtime, and at the end of a day.

const props = defineProps<{
  character: Character
  sheet: CharacterSheet
  /** On the button. */
  label: string
  disabled?: boolean
}>()
const emit = defineEmits<{ prepare: [spells: EntryId<'spells'>[]] }>()

const known = computed(() => knownSpells(props.character))
const prepared = ref<EntryId<'spells'>[]>([])
const reset = () => (prepared.value = [...(props.character.spells ?? [])])
watch(() => props.character.spells, reset, { immediate: true })

const sorted = (spells: readonly string[] = []) => JSON.stringify([...spells].sort())
const changed = computed(() => sorted(prepared.value) !== sorted(props.character.spells))

function toggle(id: EntryId<'spells'>) {
  prepared.value = prepared.value.includes(id) ? prepared.value.filter((other) => other !== id) : [...prepared.value, id]
}
function missingFor(id: EntryId<'spells'>): string {
  const spell = findSpell(id)
  if (!spell) return 'not in this campaign'
  const missing = missingNeeds(spell, props.sheet)
  return missing.length ? `needs ${missing.join(', ')}` : ''
}
const problem = computed(() => {
  if (prepared.value.length > props.sheet.spellSlots) return `You can prepare ${props.sheet.spellSlots}.`
  const cant = prepared.value.filter((id) => missingFor(id)).map((id) => nameOf('spells', id))
  return cant.length ? `You can't prepare ${cant.join(', ')}: you don't have what it needs.` : ''
})
</script>

<template>
  <div class="panel-head">
    <h2>Prepared spells</h2>
    <span class="muted small">{{ prepared.length }} of {{ sheet.spellSlots }}</span>
  </div>
  <p v-if="known.length === 0" class="muted">You don't know any spells yet.</p>
  <label v-for="id in known" :key="id" class="inline">
    <input type="checkbox" :checked="prepared.includes(id)" @change="toggle(id)" />
    {{ nameOf('spells', id) }}
    <span v-if="missingFor(id)" class="muted small">({{ missingFor(id) }})</span>
  </label>
  <p v-if="problem" class="small error">{{ problem }}</p>
  <div v-if="known.length" class="row wrap">
    <button type="button" :disabled="disabled || !changed || !!problem" @click="emit('prepare', prepared)">{{ label }}</button>
    <button v-if="changed" type="button" @click="reset">Undo</button>
  </div>
</template>
