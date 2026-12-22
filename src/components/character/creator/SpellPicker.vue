<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { MAGIC_NAMES } from '@/data/magic'
import { MAGIC_PROFICIENCIES } from '@/data/proficiencies'
import { describeCasting, describeNeeds, type Holdings, missingNeeds, SPELL_GROUPS, spellEdge } from '@/data/spells'
import { TRAITS } from '@/data/traits'

const held = defineModel<string[]>({ required: true })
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

function missing(name: string) {
  const spell = SPELL_GROUPS.flatMap((g) => g.spells).find((s) => s.name === name)
  return spell ? missingNeeds(spell, props.holdings) : []
}

/** Spells held back at character creation: they can only be learned in play. */
const heldBack = (name: string) => SPELL_GROUPS.some((g) => g.spells.some((s) => s.name === name && !s.start))

/**
 * You can take any spell off. You can add one when there's room, you have what it needs, and it can be picked at
 * character creation.
 */
function canAdd(name: string): boolean {
  return held.value.length < props.slots && missing(name).length === 0 && !heldBack(name)
}

// Like proficiencies: only what you can use, unless you ask for all.
const showAll = ref(false)

const groups = computed(() =>
  SPELL_GROUPS.map((group) => ({
    name: group.name,
    spells: group.spells.filter(
      (spell) =>
        held.value.includes(spell.name) || (spell.start && (showAll.value || missing(spell.name).length === 0)),
    ),
  })).filter((group) => group.spells.length > 0),
)

function toggle(name: string) {
  if (held.value.includes(name)) held.value = held.value.filter((n) => n !== name)
  else if (canAdd(name)) held.value = [...held.value, name]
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
        Each spell needs certain proficiencies or magic values, e.g. Fireball needs Fire magic 4, Mend wounds needs
        Green magic 3. Only spells you have the needs for are listed.
      </p>
      <p><strong>Show all</strong> also lists the rest, with what you're missing.</p>
      <p>
        Casting costs charge in the spell's colour: Fireball costs 4 blue. You charge up by spending energy dice in a
        fight, up to your magic value in that colour.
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
        <li v-for="spell in group.spells" :key="spell.name">
          <button
            class="trait spell"
            :class="[spellEdge(spell), { selected: held.includes(spell.name), locked: missing(spell.name).length > 0 }]"
            :disabled="!held.includes(spell.name) && !canAdd(spell.name)"
            @click="toggle(spell.name)"
          >
            <strong>{{ spell.name }}</strong>
            <em>{{ spell.description }}</em>
            <span class="small needs">Needs {{ describeNeeds(spell) }}</span>
            <span class="small needs">Casting: {{ describeCasting(spell) }}</span>
            <span v-if="missing(spell.name).length" class="small error">
              Missing: {{ missing(spell.name).join(', ') }}
            </span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
