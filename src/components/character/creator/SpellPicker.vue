<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { MAGIC_NAMES } from '@/data/magic'
import { MAGIC_PROFICIENCIES } from '@/data/proficiencies'
import { describeCasting, describeNeeds, type Holdings, missingNeeds, SPELL_GROUPS, spellEdge } from '@/data/spells'
import { TRAITS } from '@/data/traits'
import type { EntryId, Spell } from '@/types'

const held = defineModel<EntryId<'spells'>[]>({ required: true })
const props = defineProps<{
  /** How many spells the character can hold: half their levels, rounded down. */
  slots: number
  /** Proficiencies and magic values: what spells need. */
  holdings: Holdings
}>()

/** Traits that give magic, to point to when a character has none. */
const magicTraits = computed(() =>
  TRAITS.filter((trait) => [...MAGIC_PROFICIENCIES, ...MAGIC_NAMES].some((name) => (trait.mods?.[name] ?? 0) > 0)).map(
    (trait) => trait.name,
  ),
)

const missing = (spell: Spell) => missingNeeds(spell, props.holdings)

/**
 * You can take any spell off. You can add one when there's room, you have what it needs, and it can be picked at
 * character creation: others can only be learned in play.
 */
function canAdd(spell: Spell): boolean {
  return held.value.length < props.slots && missing(spell).length === 0 && spell.start
}

// Like proficiencies: only what you can use, unless you ask for all.
const showAll = ref(false)

const groups = computed(() =>
  SPELL_GROUPS.map((group) => ({
    name: group.name,
    spells: group.spells.filter(
      (spell) =>
        held.value.includes(spell.id) || (spell.start && (showAll.value || missing(spell).length === 0)),
    ),
  })).filter((group) => group.spells.length > 0),
)

function toggle(spell: Spell) {
  if (held.value.includes(spell.id)) held.value = held.value.filter((id) => id !== spell.id)
  else if (canAdd(spell)) held.value = [...held.value, spell.id]
}
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Spells</h2>
      <span class="muted small">Prepared {{ held.length }} of {{ slots }}</span>
      <button type="button" class="pill" :class="{ on: showAll }" :aria-pressed="showAll" @click="showAll = !showAll">
        Show all
      </button>
    </div>
    <HelpButton title="Spells">
      <p>
        You can prepare <strong>half your levels</strong> in spells, rounded down. The spells you pick here are the ones
        you know and have prepared: more can be learned in downtime.
      </p>
      <p>
        Each spell needs certain proficiencies, and a magic value of at least its cost: Fireball costs 4 blue, and needs
        Fire magic 4 and Blue magic 4. Only spells you have the needs for are listed.
      </p>
      <p><strong>Show all</strong> also lists the rest, with what you're missing.</p>
      <p>
        Casting takes charge, which you build up with energy dice. You can hold at most your magic value in each colour.
      </p>
      <p>Prepared spells are changed once a day, at the end of the day, or in downtime for a time unit.</p>
    </HelpButton>
    <p v-if="slots === 0" class="muted">You need 2 levels to prepare a spell.</p>
    <p v-else-if="!showAll && groups.length === 0" class="muted">
      You don't have the magic for any spell yet. Learn some through training, or pick a trait that gives it:
      {{ magicTraits.join(', ') }}.
    </p>
    <p v-if="held.length > slots" class="error">
      You've prepared {{ held.length }} spells but can only prepare {{ slots }}. Take some off.
    </p>

    <div v-for="group in groups" :key="group.name">
      <h3>{{ group.name }}</h3>
      <ul class="trait-grid">
        <li v-for="spell in group.spells" :key="spell.id">
          <button
            class="trait spell"
            :class="[spellEdge(spell), { selected: held.includes(spell.id), locked: missing(spell).length > 0 }]"
            :disabled="!held.includes(spell.id) && !canAdd(spell)"
            @click="toggle(spell)"
          >
            <strong>{{ spell.name }}</strong>
            <em>{{ spell.description }}</em>
            <span class="small needs">Needs {{ describeNeeds(spell) }}</span>
            <span class="small needs">Casting: {{ describeCasting(spell) }}</span>
            <span v-if="missing(spell).length" class="small error">Missing: {{ missing(spell).join(', ') }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
