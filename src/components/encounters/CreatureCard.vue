<script setup lang="ts">
import { computed } from 'vue'
import WeaponCard from '@/components/character/WeaponCard.vue'
import { creatureDiceProblem, creatureLevel } from '@/data/creatures'
import { findPersonality } from '@/data/personalities'
import { FISTS, findCard } from '@/data/weapons'
import { describeDice } from '@/logic/character/dice'
import { drawPool, enemyNumbers } from '@/logic/encounters/encounters'
import { nameOf } from '@/logic/homebrew/homebrew'
import type { Creature, EntryId } from '@/types'

// A creature's numbers, for the GM: from the campaign's data, with one enemy's own changes when given.

const props = defineProps<{ creature: Creature; changes?: Record<string, number> }>()

const numbers = computed(() => enemyNumbers(props.creature, props.changes))
const changed = (name: string) => (props.changes?.[name] ?? 0) !== 0

const proficiencies = computed(() =>
  Object.entries(numbers.value.proficiencies)
    .filter(([name, value]) => value !== 0 || changed(name))
    .sort(([a], [b]) => a.localeCompare(b)),
)

const weapon = computed(() => findCard(props.creature.weapon ?? FISTS))
const shield = computed(() => findCard(props.creature.shield))
const level = (proficiency: string) => numbers.value.proficiencies[proficiency] ?? 0

/** Cards it has that aren't in the data. */
const missingCards = computed(() =>
  [props.creature.weapon, props.creature.shield].filter((id): id is EntryId<'weapons'> => id !== null && !findCard(id)),
)

/** What it draws from: its own list, or all of them. */
const ownList = computed(() => props.creature.personalities.flatMap((id) => findPersonality(id)?.name ?? []))
const pool = computed(() => drawPool(props.creature))
</script>

<template>
  <div class="stack creature-card">
    <p class="small">{{ creature.description }}</p>
    <div class="creature-numbers small">
      <span :class="{ changed: changed('Health') }"><strong>Health</strong> {{ numbers.health }}</span>
      <span :class="{ changed: changed('Armor') }"><strong>Armor</strong> {{ numbers.armor }}</span>
      <span><strong>Level</strong> {{ creatureLevel(creature) }}</span>
      <span><strong>Energy dice</strong> {{ describeDice(creature.dice) }}</span>
      <span v-for="(value, stat) in numbers.stats" :key="stat" :class="{ changed: changed(String(stat)) }">
        <strong>{{ stat }}</strong> {{ value }}
      </span>
    </div>
    <p class="small">
      <strong>Proficiencies:</strong>{{ ' ' }}
      <template v-if="proficiencies.length">
        <template v-for="([name, value], n) in proficiencies" :key="name">
          <span :class="{ changed: changed(name) }">{{ name }} {{ value }}</span>{{ n < proficiencies.length - 1 ? ', ' : '' }}
        </template>
      </template>
      <span v-else class="muted">none</span>
    </p>
    <ul v-if="creature.notes.length" class="small creature-notes">
      <li v-for="note in creature.notes" :key="note">{{ note }}</li>
    </ul>
    <p v-if="creatureDiceProblem(creature)" class="small error">{{ creatureDiceProblem(creature) }}.</p>
    <p v-for="id in missingCards" :key="id" class="small error">Not in this campaign's data: {{ nameOf('weapons', id) }}.</p>
    <div class="card-stack">
      <WeaponCard v-if="weapon" :weapon="weapon" :level="level(weapon.proficiency)" />
      <WeaponCard v-if="shield" :weapon="shield" :level="level(shield.proficiency)" />
    </div>
    <p class="small">
      <strong>Personalities it draws from:</strong>
      {{ ownList.length ? ownList.join(', ') : pool.length ? 'all of them' : 'none: there are no personalities' }}
    </p>
  </div>
</template>
