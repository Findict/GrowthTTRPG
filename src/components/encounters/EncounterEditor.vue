<script setup lang="ts">
import { computed, ref } from 'vue'
import AmountsEditor from '@/components/shared/AmountsEditor.vue'
import CreatureCard from './CreatureCard.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import SaveButton, { saveProblem } from '@/components/shared/SaveButton.vue'
import { creatureLevel, CREATURES, findCreature } from '@/data/creatures'
import { describeAmounts, labelIn } from '@/data/load'
import { findPersonality, PERSONALITIES } from '@/data/personalities'
import { FISTS, findCard, unlockedActions } from '@/data/weapons'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { newId } from '@/logic/character/character'
import { describeDice } from '@/logic/character/dice'
import { nameOf } from '@/logic/homebrew/homebrew'
import {
  CHANGE_NAMES,
  drawPersonality,
  enemyNumber,
  enemyNumbers,
  namesFor,
  newEncounter,
  newEncounterEnemy,
  type Encounter,
  type EncounterEnemy,
} from '@/logic/encounters/encounters'
import type { Creature, EntryId } from '@/types'

// Encounters (draft): one encounter, for the GM. Where it is, what happens, and its enemies. Each enemy is one of the
// campaign's creatures, with its own name or number, its own personality (picked, or drawn from the creature's list) and
// its own changes.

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

// ---------- The enemies, by creature ----------

interface Group {
  id: EntryId<'creatures'>
  name: string
  /** Undefined: it isn't in the campaign's data (any more). */
  creature: Creature | undefined
  enemies: EncounterEnemy[]
}

/** Each creature in it, with its enemies, in the order they were added. */
const groups = computed(() => {
  const list: Group[] = []
  for (const enemy of draft.value.enemies) {
    const id = enemy.creature
    let group = list.find((g) => g.id === id)
    if (!group) list.push((group = { id, name: nameOf('creatures', id), creature: findCreature(id), enemies: [] }))
    group.enemies.push(enemy)
  }
  return list
})

const totalHealth = computed(() =>
  draft.value.enemies.reduce((sum, enemy) => {
    const creature = findCreature(enemy.creature)
    return creature ? sum + enemyNumbers(creature, enemy.changes).health : sum
  }, 0),
)

const totalLevels = computed(() =>
  draft.value.enemies.reduce((sum, enemy) => sum + creatureLevel(findCreature(enemy.creature) ?? { dice: [] }), 0),
)

const sortedCreatures = computed(() => [...CREATURES].sort((a, b) => a.name.localeCompare(b.name)))
const toAdd = ref<EntryId<'creatures'> | ''>('')
const nameToAdd = ref('')
const howMany = ref(1)
/** What the next one goes by without a name. */
const nextNumber = computed(() => {
  const creature = toAdd.value
  if (!creature) return ''
  return enemyNumber(nameOf('creatures', creature), draft.value.enemies.filter((enemy) => enemy.creature === creature).length)
})

function addEnemies() {
  const creature = toAdd.value
  if (!creature) return
  const count = Math.min(99, Math.max(1, Math.round(Number(howMany.value) || 1)))
  const names = namesFor(nameToAdd.value, count, draft.value.enemies)
  draft.value.enemies.push(...names.map((name) => newEncounterEnemy(creature, name)))
  nameToAdd.value = ''
  howMany.value = 1
}

function addOneMore(creature: EntryId<'creatures'>) {
  // Right after the others of its kind.
  const last = draft.value.enemies.map((e) => e.creature).lastIndexOf(creature)
  draft.value.enemies.splice(last + 1, 0, newEncounterEnemy(creature))
}

function removeEnemy(enemy: EncounterEnemy) {
  draft.value.enemies = draft.value.enemies.filter((e) => e.id !== enemy.id)
}

function removeGroup(creature: EntryId<'creatures'>) {
  draft.value.enemies = draft.value.enemies.filter((e) => e.creature !== creature)
}

// ---------- Personalities ----------

function setPersonality(enemy: EncounterEnemy, event: Event) {
  enemy.personality = ((event.target as HTMLSelectElement).value as EntryId<'personalities'>) || null
}

function draw(enemy: EncounterEnemy) {
  enemy.personality = drawPersonality(findCreature(enemy.creature))
}

function drawAll(enemies: EncounterEnemy[]) {
  for (const enemy of enemies) draw(enemy)
}

/** For a creature's select: the personalities it can draw first, then the rest. */
function choicesFor(creature: Creature | undefined) {
  const own = creature?.personalities ?? []
  return {
    own: PERSONALITIES.filter((p) => own.includes(p.id)),
    others: PERSONALITIES.filter((p) => !own.includes(p.id)),
  }
}

// ---------- One enemy's numbers ----------

/** "Level 2 · Health 10 · 2d4 · Short sword (Swords 3): Slash, Stab" */
function describeEnemy(creature: Creature, enemy: EncounterEnemy): string {
  const numbers = enemyNumbers(creature, enemy.changes)
  const card = findCard(creature.weapon ?? FISTS)
  let weapon = creature.weapon ? `${nameOf('weapons', creature.weapon)} (not there)` : 'No weapon'
  if (card) {
    const level = numbers.proficiencies[card.proficiency] ?? 0
    const actions = unlockedActions(card, level).map((action) => action.name)
    weapon = `${card.name} (${card.proficiency} ${level})${actions.length ? `: ${actions.join(', ')}` : ''}`
  }
  return [`Level ${creatureLevel(creature)}`, `Health ${numbers.health}`, describeDice(creature.dice), weapon].join(' · ')
}

// ---------- Saving ----------

function save() {
  draft.value.name = draft.value.name.trim()
  for (const enemy of draft.value.enemies) enemy.name = enemy.name.trim()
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
        <span class="muted small">
          {{ draft.enemies.length }} · {{ totalLevels }} levels ·
          {{ totalHealth }} health in all
        </span>
      </div>
      <HelpButton title="Enemies and their personalities">
        <p>
          Each enemy is one of the campaign's creatures: the game's, and its homebrew's. Change one enemy's numbers
          under "Changes for this one", e.g. a goblin with +2 Health.
        </p>
        <p>
          A personality tells you how to play that enemy, e.g. Cowardly. Pick one, or draw one at random from the
          personalities its creature can draw. It's a guide, not a rule: in odd situations, decide yourself, with it in
          mind.
        </p>
        <p>
          Not all of them have to fight: you pick who's in it when you start the fight, and can bring in the others later.
        </p>
      </HelpButton>

      <div v-for="group in groups" :key="group.id" class="stack encounter-group">
        <div class="row between wrap">
          <h3>{{ group.enemies.length }} × {{ labelIn(group, CREATURES) }}</h3>
          <span v-if="group.creature" class="row tight wrap">
            <button type="button" class="small" @click="drawAll(group.enemies)">
              🎲 Draw for {{ group.enemies.length === 1 ? 'it' : `all ${group.enemies.length}` }}
            </button>
            <button type="button" class="small" @click="addOneMore(group.id)">+ One more</button>
          </span>
        </div>

        <template v-if="group.creature">
          <details class="small">
            <summary>Its numbers</summary>
            <CreatureCard :creature="group.creature" />
          </details>
          <ul class="encounter-enemies">
            <li v-for="(enemy, n) in group.enemies" :key="enemy.id" class="stack">
              <div class="row between wrap">
                <input
                  v-model="enemy.name"
                  class="enemy-name"
                  maxlength="60"
                  :placeholder="enemyNumber(group.name, n)"
                  :aria-label="`Name of ${enemyNumber(group.name, n)}`"
                />
                <span class="row tight wrap">
                  <select
                    class="personality-select"
                    :value="enemy.personality ?? ''"
                    :aria-label="`Personality of ${enemy.name || enemyNumber(group.name, n)}`"
                    @change="setPersonality(enemy, $event)"
                  >
                    <option value="">No personality</option>
                    <optgroup v-if="choicesFor(group.creature).own.length" :label="`${group.name} can draw`">
                      <option v-for="p in choicesFor(group.creature).own" :key="p.id" :value="p.id">
                        {{ labelIn(p, PERSONALITIES) }}
                      </option>
                    </optgroup>
                    <optgroup :label="choicesFor(group.creature).own.length ? 'Others' : 'All'">
                      <option v-for="p in choicesFor(group.creature).others" :key="p.id" :value="p.id">
                        {{ labelIn(p, PERSONALITIES) }}
                      </option>
                    </optgroup>
                    <option v-if="enemy.personality && !findPersonality(enemy.personality)" :value="enemy.personality">
                      {{ nameOf('personalities', enemy.personality) }} (not there)
                    </option>
                  </select>
                  <button
                    type="button"
                    class="small"
                    :aria-label="`Draw a personality for ${enemy.name || enemyNumber(group.name, n)}`"
                    @click="draw(enemy)"
                  >
                    🎲 Draw
                  </button>
                  <button type="button" class="small" @click="removeEnemy(enemy)">Remove</button>
                </span>
              </div>
              <p v-if="findPersonality(enemy.personality)" class="personality small">
                <strong class="personality-name">{{ findPersonality(enemy.personality)?.name }}</strong>:
                {{ findPersonality(enemy.personality)?.description }}
              </p>
              <p v-else-if="enemy.personality" class="small error">
                Not one of this campaign's personalities any more: {{ nameOf('personalities', enemy.personality) }}.
              </p>
              <span class="muted small">{{ describeEnemy(group.creature, enemy) }}</span>
              <details class="small">
                <summary>
                  Changes for this one{{ Object.keys(enemy.changes).length ? `: ${describeAmounts(enemy.changes)}` : '' }}
                </summary>
                <AmountsEditor v-model="enemy.changes" :names="CHANGE_NAMES" label="Changes (+ or −)" />
              </details>
            </li>
          </ul>
        </template>
        <div v-else class="row between wrap">
          <p class="small error">
            Not one of this campaign's creatures any more: it was in its homebrew, or the game's data.
          </p>
          <button type="button" class="small" @click="removeGroup(group.id)">Remove them</button>
        </div>
      </div>

      <p v-if="draft.enemies.length === 0" class="muted small">No enemies yet.</p>
      <div class="row wrap encounter-add">
        <label class="grow">
          Creature
          <select v-model="toAdd">
            <option value="">{{ sortedCreatures.length ? 'Pick a creature…' : 'No creatures in the data' }}</option>
            <option v-for="creature in sortedCreatures" :key="creature.id" :value="creature.id">
              {{ labelIn(creature, CREATURES) }}
            </option>
          </select>
        </label>
        <label class="grow">
          Name
          <input v-model="nameToAdd" maxlength="50" :placeholder="nextNumber" @keydown.enter.prevent="addEnemies" />
        </label>
        <label>
          How many
          <input v-model.number="howMany" type="number" min="1" max="99" class="narrow" @keydown.enter.prevent="addEnemies" />
        </label>
        <button type="button" :disabled="!toAdd" @click="addEnemies">Add</button>
      </div>
    </div>

    <div class="panel stack">
      <label>
        Notes
        <textarea v-model="draft.notes" rows="4" placeholder="For you: their tactics, what they want, what's to be won" />
      </label>
    </div>

    <div class="row between wrap">
      <SaveButton :why="saveProblem(draft.name, unsaved)" />
      <button type="button" class="danger" @click="deleteEncounter">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>
</template>
