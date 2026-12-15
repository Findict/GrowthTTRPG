<script setup lang="ts">
import { computed, ref } from 'vue'
import WeaponCard from './WeaponCard.vue'
import { PROFICIENCY_GROUPS } from '../data/proficiencies'
import { DIE_SIZES, MAX_DICE, MAX_PROFICIENCY } from '../data/rules'
import { STATS } from '../data/stats'
import { FISTS, findCard, SHIELD_CARDS, WEAPON_CARDS } from '../data/weapons'
import { useCampaigns, type Campaign } from '../logic/campaigns'
import { newId } from '../logic/character'
import { describeDice } from '../logic/dice'
import { newEnemy, type Enemy } from '../logic/encounters'
import type { DieSize } from '../types'

// Encounters (draft): one enemy, for the GM. A cut-down character: Health, energy dice, stats, the proficiencies it
// has, and a weapon. Its weapon card shows the actions its proficiency unlocks.

const props = defineProps<{ campaign: Campaign; enemyId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const { saveEnemy, removeEnemy } = useCampaigns()

const existing = props.enemyId ? props.campaign.enemies.find((e) => e.id === props.enemyId) : undefined
const draft = ref<Enemy>(existing ? (JSON.parse(JSON.stringify(existing)) as Enemy) : newEnemy(newId()))

const saved = computed(() => props.campaign.enemies.find((e) => e.id === draft.value.id))
const unsaved = computed(() => !saved.value || JSON.stringify(saved.value) !== JSON.stringify(draft.value))

/** Encounters it's in: deleting it takes it out of them. */
const usedIn = computed(() =>
  props.campaign.encounters.filter((encounter) => encounter.enemies.some((e) => e.enemyId === draft.value.id)),
)

// ---------- Dice ----------

function setDie(index: number, event: Event) {
  draft.value.dice[index] = Number((event.target as HTMLSelectElement).value) as DieSize
}
function addDie() {
  if (draft.value.dice.length < MAX_DICE) draft.value.dice.push(4)
}
function removeDie(index: number) {
  draft.value.dice.splice(index, 1)
}

// ---------- Proficiencies ----------

const proficiencyNames = computed(() =>
  Object.keys(draft.value.proficiencies).sort((a, b) => a.localeCompare(b)),
)

function addProficiency(event: Event) {
  const select = event.target as HTMLSelectElement
  if (select.value && !(select.value in draft.value.proficiencies)) draft.value.proficiencies[select.value] = 1
  select.value = ''
}
function removeProficiency(name: string) {
  delete draft.value.proficiencies[name]
}

// ---------- Weapon ----------

const weaponCard = computed(() => findCard(draft.value.weapon ?? FISTS))
const shieldCard = computed(() => findCard(draft.value.shield))
/** A shield goes only with a 1-hand weapon, or none. */
const canHoldShield = computed(() => (weaponCard.value?.hands ?? 1) === 1)

function levelFor(proficiency: string): number {
  return draft.value.proficiencies[proficiency] ?? 0
}

function setWeapon(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  draft.value.weapon = value || null
  if (!canHoldShield.value) draft.value.shield = null
}

// ---------- Saving ----------

function save() {
  draft.value.name = draft.value.name.trim()
  saveEnemy(props.campaign.id, draft.value)
}

function close() {
  if (unsaved.value && !confirm('Leave without saving your changes?')) return
  emit('close')
}

function deleteEnemy() {
  if (saved.value) {
    const also = usedIn.value.length ? ` It's taken out of ${usedIn.value.length} encounter(s).` : ''
    if (!confirm(`Delete ${draft.value.name || 'this enemy'}?${also} This can't be undone.`)) return
    removeEnemy(props.campaign.id, draft.value.id)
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
        <h2>{{ draft.name || 'New enemy' }}</h2>
        <span class="muted small">Health {{ draft.health }} · {{ describeDice(draft.dice) }}</span>
      </div>
      <label>
        Name
        <input v-model="draft.name" maxlength="60" placeholder="Goblin" />
      </label>
      <label>
        Description
        <textarea v-model="draft.description" rows="3" placeholder="What it is, how it looks, how it fights" />
      </label>
      <div class="row wrap">
        <label>
          Health
          <input v-model.number="draft.health" type="number" min="1" max="999" class="narrow" />
        </label>
        <div class="stack enemy-dice">
          <span class="field-label">Energy dice</span>
          <div class="row wrap tight">
            <span v-for="(die, index) in draft.dice" :key="index" class="die-chip">
              <select :value="die" :aria-label="`Die ${index + 1}`" @change="setDie(index, $event)">
                <option v-for="size in DIE_SIZES" :key="size" :value="size">d{{ size }}</option>
              </select>
              <button type="button" class="small" :aria-label="`Remove die ${index + 1}`" @click="removeDie(index)">
                ×
              </button>
            </span>
            <button v-if="draft.dice.length < MAX_DICE" type="button" class="small" @click="addDie">+ Die</button>
          </div>
        </div>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Stats</h2>
      </div>
      <div class="enemy-stats">
        <label v-for="stat in STATS" :key="stat">
          {{ stat }}
          <input v-model.number="draft.stats[stat]" type="number" min="0" :max="MAX_PROFICIENCY" />
        </label>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Proficiencies</h2>
        <span class="muted small">Only the ones it has</span>
      </div>
      <p v-if="proficiencyNames.length === 0" class="muted small">None yet: it's at 0 in everything.</p>
      <ul class="enemy-proficiencies">
        <li v-for="name in proficiencyNames" :key="name" class="row between">
          <span>{{ name }}</span>
          <span class="row tight">
            <input
              v-model.number="draft.proficiencies[name]"
              type="number"
              min="0"
              :max="MAX_PROFICIENCY"
              class="narrow"
              :aria-label="name"
            />
            <button type="button" class="small" :aria-label="`Remove ${name}`" @click="removeProficiency(name)">×</button>
          </span>
        </li>
      </ul>
      <select aria-label="Add a proficiency" @change="addProficiency">
        <option value="">Add a proficiency…</option>
        <optgroup v-for="group in PROFICIENCY_GROUPS" :key="group.name" :label="group.name">
          <option
            v-for="p in group.proficiencies"
            :key="p.name"
            :value="p.name"
            :disabled="p.name in draft.proficiencies"
          >
            {{ p.name }}
          </option>
        </optgroup>
      </select>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Equipment</h2>
      </div>
      <div class="row wrap">
        <label class="grow">
          Weapon
          <select :value="draft.weapon ?? ''" @change="setWeapon">
            <option value="">None: fists or claws</option>
            <option v-for="card in WEAPON_CARDS.filter((c) => c.name !== FISTS)" :key="card.name" :value="card.name">
              {{ card.name }} ({{ card.proficiency }} {{ levelFor(card.proficiency) }})
            </option>
          </select>
        </label>
        <label class="grow">
          Shield
          <select v-model="draft.shield" :disabled="!canHoldShield">
            <option :value="null">{{ canHoldShield ? 'No shield' : 'No shield: 2-hand weapon' }}</option>
            <option v-for="card in SHIELD_CARDS" :key="card.name" :value="card.name">
              {{ card.name }} ({{ card.proficiency }} {{ levelFor(card.proficiency) }})
            </option>
          </select>
        </label>
      </div>
      <p class="muted small">Its proficiency in a card's weapon type unlocks the card's actions, as for characters.</p>
      <div class="card-stack">
        <WeaponCard v-if="weaponCard" :weapon="weaponCard" :level="levelFor(weaponCard.proficiency)" />
        <WeaponCard v-if="shieldCard" :weapon="shieldCard" :level="levelFor(shieldCard.proficiency)" />
      </div>
    </div>

    <div class="panel stack">
      <label>
        Notes
        <textarea v-model="draft.notes" rows="3" placeholder="For you: what it wants, when it runs" />
      </label>
    </div>

    <p v-if="usedIn.length" class="muted small">In: {{ usedIn.map((e) => e.name || 'Untitled').join(', ') }}</p>
    <div class="row between wrap">
      <button type="submit" class="primary" :disabled="!draft.name.trim() || !unsaved">Save</button>
      <button type="button" class="danger" @click="deleteEnemy">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>
</template>
