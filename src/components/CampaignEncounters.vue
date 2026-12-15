<script setup lang="ts">
import { computed, ref } from 'vue'
import EncounterEditor from './EncounterEditor.vue'
import EnemyEditor from './EnemyEditor.vue'
import HelpButton from './HelpButton.vue'
import { FISTS } from '../data/weapons'
import type { Campaign } from '../logic/campaigns'
import { describeDice } from '../logic/dice'
import type { Encounter } from '../logic/encounters'

// Encounters (draft): a campaign's encounters and the enemies in them, for the GM. Kept in its own components
// (this one, EncounterEditor, EnemyEditor and logic/encounters.ts) so it's easy to change or remove.

const props = defineProps<{ campaign: Campaign }>()

/** What's open: a list, or one encounter or enemy (null id: a new one). */
const open = ref<{ kind: 'encounter' | 'enemy'; id: string | null } | null>(null)

const encounters = computed(() => [...props.campaign.encounters].sort((a, b) => a.name.localeCompare(b.name)))
const enemies = computed(() => [...props.campaign.enemies].sort((a, b) => a.name.localeCompare(b.name)))

function locationName(encounter: Encounter): string {
  return props.campaign.lore.find((entry) => entry.id === encounter.locationId)?.name ?? ''
}

/** "3 × Goblin, 1 × Goblin chief" */
function describeLineup(encounter: Encounter): string {
  const parts = encounter.enemies.flatMap(({ enemyId, count }) => {
    const enemy = props.campaign.enemies.find((e) => e.id === enemyId)
    return enemy ? [`${count} × ${enemy.name || 'Unnamed'}`] : []
  })
  return parts.length ? parts.join(', ') : 'No enemies'
}
</script>

<template>
  <EncounterEditor
    v-if="open?.kind === 'encounter'"
    :key="`encounter-${open.id}`"
    :campaign="campaign"
    :encounter-id="open.id"
    @close="open = null"
  />
  <EnemyEditor
    v-else-if="open?.kind === 'enemy'"
    :key="`enemy-${open.id}`"
    :campaign="campaign"
    :enemy-id="open.id"
    @close="open = null"
  />

  <div v-else class="stack">
    <p class="draft-note small">
      A draft: what goes into an enemy and an encounter will change once the rules for them are settled.
    </p>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Encounters</h2>
        <span class="muted small">{{ encounters.length }}</span>
      </div>
      <HelpButton title="Encounters">
        <p>
          Prepare the fights and meetings of your campaign: where they happen, what happens, and which enemies are in
          them. Only you see them.
        </p>
      </HelpButton>
      <p v-if="encounters.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="encounter in encounters" :key="encounter.id" class="copy-row">
          <button class="character-link" @click="open = { kind: 'encounter', id: encounter.id }">
            <strong>{{ encounter.name || 'Untitled' }}</strong>
            <span class="muted small">
              <template v-if="locationName(encounter)">{{ locationName(encounter) }} · </template>
              {{ describeLineup(encounter) }}
            </span>
          </button>
        </li>
      </ul>
      <div class="row">
        <button class="primary" @click="open = { kind: 'encounter', id: null }">New encounter</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Enemies</h2>
        <span class="muted small">{{ enemies.length }}</span>
      </div>
      <HelpButton title="Enemies">
        <p>
          An enemy works like a character, cut down: you set its Health, energy dice, stats, proficiencies and weapon
          straight. Make it once, and put it in as many encounters as you like.
        </p>
      </HelpButton>
      <p v-if="enemies.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="enemy in enemies" :key="enemy.id" class="copy-row">
          <button class="character-link" @click="open = { kind: 'enemy', id: enemy.id }">
            <strong>{{ enemy.name || 'Unnamed' }}</strong>
            <span class="muted small">
              Health {{ enemy.health }} · {{ describeDice(enemy.dice) }} · {{ enemy.weapon ?? FISTS }}
              <template v-if="enemy.shield"> and {{ enemy.shield }}</template>
            </span>
          </button>
        </li>
      </ul>
      <div class="row">
        <button class="primary" @click="open = { kind: 'enemy', id: null }">New enemy</button>
      </div>
    </div>
  </div>
</template>
