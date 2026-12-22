<script setup lang="ts">
import { computed, ref } from 'vue'
import CreatureCard from './CreatureCard.vue'
import EncounterEditor from './EncounterEditor.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { creatureDiceProblem, creatureLevel, CREATURES } from '@/data/creatures'
import { PERSONALITIES } from '@/data/personalities'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { describeDice } from '@/logic/character/dice'
import type { Encounter } from '@/logic/encounters/encounters'
import { findHomebrew, nameOf, useHomebrew, type HomebrewKind } from '@/logic/homebrew/homebrew'

// Encounters (draft): a campaign's encounters, and the creatures and personalities its enemies are made from, for the
// GM. Kept in its own components (this one, EncounterEditor, CreatureCard and logic/encounters/encounters.ts) so it's easy to
// change or remove. Creatures and personalities are data: the game's, and the campaign's homebrew.

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ homebrew: [datasetId: string, kind: HomebrewKind] }>()

const { setSettings, moveEncounter } = useCampaigns()
const { create } = useHomebrew()

/** What's open: the list, or one encounter (null id: a new one). */
const open = ref<{ id: string | null } | null>(null)

/** In the GM's own order. */
const encounters = computed(() => props.campaign.encounters)
const creatures = computed(() => [...CREATURES].sort((a, b) => a.name.localeCompare(b.name)))
const personalities = computed(() => [...PERSONALITIES].sort((a, b) => a.name.localeCompare(b.name)))

const homebrew = computed(() => findHomebrew(props.campaign.settings.homebrew))
/** Whether it comes from the campaign's homebrew, rather than the game. */
const isHomebrew = (kind: HomebrewKind, id: string) => homebrew.value?.[kind].some((entry) => entry.id === id)

/** Opens the campaign's homebrew to make or change some: a new dataset for it, if it has none. */
function editHomebrew(kind: HomebrewKind) {
  let id = homebrew.value?.id
  if (!id) {
    id = create(`${props.campaign.name} homebrew`).id
    setSettings(props.campaign.id, { homebrew: id })
  }
  emit('homebrew', id, kind)
}

function locationName(encounter: Encounter): string {
  return props.campaign.lore.find((entry) => entry.id === encounter.locationId)?.name ?? ''
}

/** "3 × Goblin, 1 × Goblin chief" */
function describeLineup(encounter: Encounter): string {
  const counts = new Map<string, number>()
  for (const enemy of encounter.enemies) counts.set(enemy.creature, (counts.get(enemy.creature) ?? 0) + 1)
  const parts = [...counts].map(([creature, count]) => `${count} × ${nameOf('creatures', creature)}`)
  return parts.length ? parts.join(', ') : 'No enemies'
}

/** The creature whose numbers are shown, by id. */
const shownCreature = ref<string | null>(null)
</script>

<template>
  <EncounterEditor
    v-if="open"
    :key="`encounter-${open.id}`"
    :campaign="campaign"
    :encounter-id="open.id"
    @close="open = null"
  />

  <div v-else class="stack">
    <div class="panel stack">
      <div class="panel-head">
        <h2>Encounters</h2>
        <span class="muted small">{{ encounters.length }}</span>
      </div>
      <HelpButton title="Encounters">
        <p>
          Prepare the fights and meetings of your campaign: where they happen, what happens, and which enemies are in
          them, each with its own personality. Only you see them.
        </p>
      </HelpButton>
      <p v-if="encounters.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="(encounter, n) in encounters" :key="encounter.id" class="copy-row row between">
          <button class="character-link" @click="open = { id: encounter.id }">
            <strong>{{ encounter.name || 'Untitled' }}</strong>
            <span class="muted small">
              <template v-if="locationName(encounter)">{{ locationName(encounter) }} · </template>
              {{ describeLineup(encounter) }}
            </span>
          </button>
          <span v-if="encounters.length > 1" class="row tight">
            <button
              type="button"
              class="small"
              :disabled="n === 0"
              :aria-label="`Move ${encounter.name || 'Untitled'} up`"
              @click="moveEncounter(campaign.id, encounter.id, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="small"
              :disabled="n === encounters.length - 1"
              :aria-label="`Move ${encounter.name || 'Untitled'} down`"
              @click="moveEncounter(campaign.id, encounter.id, 1)"
            >
              ↓
            </button>
          </span>
        </li>
      </ul>
      <div class="row">
        <button class="primary" @click="open = { id: null }">New encounter</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Creatures</h2>
        <span class="muted small">{{ creatures.length }}</span>
      </div>
      <HelpButton title="Creatures">
        <p>
          What enemies are made from: like a character cut down, with its Health, energy dice, stats, proficiencies and
          weapon set straight, and the personalities it can draw. These are the game's, and the ones in this campaign's
          homebrew.
        </p>
      </HelpButton>
      <p v-if="creatures.length === 0" class="muted">None in the data.</p>
      <ul class="character-list">
        <li v-for="creature in creatures" :key="creature.id" class="copy-row stack">
          <button
            class="character-link"
            :aria-expanded="shownCreature === creature.id"
            @click="shownCreature = shownCreature === creature.id ? null : creature.id"
          >
            <strong>
              {{ creature.name }}
              <span v-if="isHomebrew('creatures', creature.id)" class="shared-tag">Homebrew</span>
            </strong>
            <span class="muted small">
              Level {{ creatureLevel(creature) }} · Health {{ creature.health }} · {{ describeDice(creature.dice) }} ·
              {{ creature.weapon ? nameOf('weapons', creature.weapon) : 'no weapon' }}
            </span>
            <span v-if="creatureDiceProblem(creature)" class="small error">{{ creatureDiceProblem(creature) }}</span>
          </button>
          <CreatureCard v-if="shownCreature === creature.id" :creature="creature" />
        </li>
      </ul>
      <div class="row">
        <button type="button" @click="editHomebrew('creatures')">
          {{ homebrew ? `Make or change creatures in ${homebrew.name}` : 'Make your own, in a homebrew dataset' }}
        </button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Enemy personalities</h2>
        <span class="muted small">{{ personalities.length }}</span>
      </div>
      <HelpButton title="Enemy personalities">
        <p>
          How to play one enemy: a guide, not a rule. Give one to each enemy in an encounter, or draw one from those its
          creature can draw. In odd situations, decide yourself, with its personality in mind.
        </p>
      </HelpButton>
      <details>
        <summary>All {{ personalities.length }}</summary>
        <dl class="personality-list small">
          <template v-for="p in personalities" :key="p.id">
            <dt>
              <strong class="personality-name">{{ p.name }}</strong>
              <span v-if="isHomebrew('personalities', p.id)" class="shared-tag">Homebrew</span>
            </dt>
            <dd>{{ p.description }}</dd>
          </template>
        </dl>
      </details>
      <div class="row">
        <button type="button" @click="editHomebrew('personalities')">
          {{ homebrew ? `Make or change personalities in ${homebrew.name}` : 'Make your own, in a homebrew dataset' }}
        </button>
      </div>
    </div>
  </div>
</template>
