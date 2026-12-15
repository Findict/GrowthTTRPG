<script setup lang="ts">
import { computed, ref } from 'vue'
import { FISTS, findCard, unlockedActions } from '../data/weapons'
import { useCampaigns, type Campaign } from '../logic/campaigns'
import { newId } from '../logic/character'
import { describeDice } from '../logic/dice'
import { newEncounter, type Encounter, type Enemy } from '../logic/encounters'

// Encounters (draft): one encounter, for the GM. Where it is, what happens, which enemies and how many.

const props = defineProps<{ campaign: Campaign; encounterId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const { saveEncounter, removeEncounter } = useCampaigns()

const existing = props.encounterId ? props.campaign.encounters.find((e) => e.id === props.encounterId) : undefined
const draft = ref<Encounter>(existing ? (JSON.parse(JSON.stringify(existing)) as Encounter) : newEncounter(newId()))

const saved = computed(() => props.campaign.encounters.find((e) => e.id === draft.value.id))
const unsaved = computed(() => !saved.value || JSON.stringify(saved.value) !== JSON.stringify(draft.value))

const locations = computed(() =>
  props.campaign.lore.filter((entry) => entry.kind === 'location').sort((a, b) => a.name.localeCompare(b.name)),
)
const location = computed(() => props.campaign.lore.find((entry) => entry.id === draft.value.locationId))

const enemyById = (id: string) => props.campaign.enemies.find((enemy) => enemy.id === id)

/** Each enemy in it, with how many. */
const lineup = computed(() =>
  draft.value.enemies.flatMap(({ enemyId, count }) => {
    const enemy = enemyById(enemyId)
    return enemy ? [{ enemy, count }] : []
  }),
)
const totalCount = computed(() => lineup.value.reduce((sum, { count }) => sum + count, 0))
const totalHealth = computed(() => lineup.value.reduce((sum, { enemy, count }) => sum + enemy.health * count, 0))

function addEnemy(event: Event) {
  const select = event.target as HTMLSelectElement
  const enemyId = select.value
  select.value = ''
  if (!enemyId) return
  const already = draft.value.enemies.find((e) => e.enemyId === enemyId)
  if (already) already.count += 1
  else draft.value.enemies.push({ enemyId, count: 1 })
}

function removeEnemyAt(index: number) {
  draft.value.enemies.splice(index, 1)
}

/** "Short sword (Swords 3): Slash, Stab" */
function describeWeapon(enemy: Enemy): string {
  const card = findCard(enemy.weapon ?? FISTS)
  if (!card) return 'No weapon card'
  const level = enemy.proficiencies[card.proficiency] ?? 0
  const actions = unlockedActions(card, level).map((action) => action.name)
  return `${card.name} (${card.proficiency} ${level})${actions.length ? `: ${actions.join(', ')}` : ''}`
}

function save() {
  draft.value.name = draft.value.name.trim()
  draft.value.enemies = draft.value.enemies.map((e) => ({ ...e, count: Math.max(1, Math.round(e.count || 1)) }))
  saveEncounter(props.campaign.id, draft.value)
}

function close() {
  if (unsaved.value && !confirm('Leave without saving your changes?')) return
  emit('close')
}

function deleteEncounter() {
  if (saved.value) {
    if (!confirm(`Delete ${draft.value.name || 'this encounter'}? This can't be undone.`)) return
    removeEncounter(props.campaign.id, draft.value.id)
  }
  emit('close')
}
</script>

<template>
  <form class="stack" @submit.prevent="save">
    <div class="row between wrap">
      <button type="button" @click="close">← Encounters</button>
      <span class="muted small">{{ unsaved ? 'Not saved' : 'Saved' }}</span>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>{{ draft.name || 'New encounter' }}</h2>
        <span v-if="location" class="muted small">At {{ location.name }}</span>
      </div>
      <div class="row wrap">
        <label class="grow">
          Name
          <input v-model="draft.name" maxlength="80" placeholder="Ambush at the ford" />
        </label>
        <label class="grow">
          Location
          <select v-model="draft.locationId">
            <option :value="null">{{ locations.length ? 'No location' : 'No locations written yet' }}</option>
            <option v-for="entry in locations" :key="entry.id" :value="entry.id">{{ entry.name || 'Untitled' }}</option>
          </select>
        </label>
      </div>
      <label>
        What happens
        <textarea v-model="draft.setup" rows="5" placeholder="How it starts, what the players see, how it can go" />
      </label>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Enemies</h2>
        <span class="muted small">{{ totalCount }} · {{ totalHealth }} health in all</span>
      </div>
      <p v-if="campaign.enemies.length === 0" class="muted small">
        No enemies yet: make them in the Enemies list first.
      </p>
      <ul class="encounter-enemies">
        <li v-for="(entry, index) in draft.enemies" :key="entry.enemyId" class="stack">
          <div class="row between wrap">
            <span class="row tight">
              <input
                v-model.number="entry.count"
                type="number"
                min="1"
                max="99"
                class="narrow"
                :aria-label="`How many ${enemyById(entry.enemyId)?.name ?? 'enemies'}`"
              />
              <span>×</span>
              <strong>{{ enemyById(entry.enemyId)?.name || 'Unnamed' }}</strong>
            </span>
            <button type="button" class="small" @click="removeEnemyAt(index)">Remove</button>
          </div>
          <span v-if="enemyById(entry.enemyId)" class="muted small">
            Health {{ enemyById(entry.enemyId)?.health }} each · {{ describeDice(enemyById(entry.enemyId)?.dice ?? []) }}
            · {{ describeWeapon(enemyById(entry.enemyId)!) }}
          </span>
        </li>
      </ul>
      <select v-if="campaign.enemies.length" aria-label="Add an enemy" @change="addEnemy">
        <option value="">Add an enemy…</option>
        <option v-for="enemy in campaign.enemies" :key="enemy.id" :value="enemy.id">{{ enemy.name || 'Unnamed' }}</option>
      </select>
    </div>

    <div class="panel stack">
      <label>
        Notes
        <textarea v-model="draft.notes" rows="4" placeholder="For you: their tactics, what they want, what's to be won" />
      </label>
    </div>

    <div class="row between wrap">
      <button type="submit" class="primary" :disabled="!draft.name.trim() || !unsaved">Save</button>
      <button type="button" class="danger" @click="deleteEncounter">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>
</template>
