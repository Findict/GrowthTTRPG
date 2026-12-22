<script setup lang="ts">
import { computed } from 'vue'
import CampaignEncyclopedia from '@/components/campaign/CampaignEncyclopedia.vue'
import RulesetList from '@/components/rulesets/RulesetList.vue'
import { isInPlay } from '@/logic/character/character'
import { describeDice } from '@/logic/character/dice'
import { askToBring, canBring, canCopy, joined, mustAsk } from '@/logic/lobby/lobby'
import { findRuleset, isStandard } from '@/logic/rulesets/rulesets'
import type { Character } from '@/types'

// A player's home: make a character, join a game, their characters in play and their drafts, and their rulesets. In
// a campaign's lobby, also the campaign's encyclopedia. There, a character in play in the campaign can be brought; a
// draft made with its rules can't, but a copy of it can, or a new character made starting from it. A draft made with
// other rules, or a character in play in another campaign, comes in when the GM lets it: as a copy, in play there.

export type PlayerTab = 'characters' | 'encyclopedia'

const props = defineProps<{ characters: Character[]; tab: PlayerTab }>()
const emit = defineEmits<{
  create: []
  join: []
  open: [id: string]
  remove: [id: string]
  bring: [id: string]
  'bring-copy': [id: string]
  'start-from': [id: string]
  tab: [tab: PlayerTab]
}>()

/** In a campaign: joined, and the GM has said which. Kept while the connection is lost. */
const campaign = computed(() => (joined.value?.campaign.id ? joined.value.campaign : null))
const inLobby = computed(() => joined.value?.status === 'joined')
const canCreate = computed(() => !campaign.value || campaign.value.ownCharacters)
const shownTab = computed<PlayerTab>(() => (campaign.value ? props.tab : 'characters'))

/** In play: the ones in this campaign first. */
const inPlay = computed(() => {
  const id = campaign.value?.id
  return props.characters
    .filter(isInPlay)
    .sort((a, b) => Number(b.campaign?.id === id) - Number(a.campaign?.id === id))
})
/** Drafts: the ones made with this campaign's rules first. */
const drafts = computed(() =>
  props.characters.filter((c) => !isInPlay(c)).sort((a, b) => Number(canCopy(b)) - Number(canCopy(a))),
)

const anyBringable = computed(() =>
  props.characters.some((character) => canBring(character) || canCopy(character) || mustAsk(character)),
)

/** Why a character can't be brought as it is. */
function whyAsk(character: Character): string {
  return character.campaign
    ? `In play in ${character.campaign.name || 'another campaign'}: your GM can let a copy in.`
    : 'Made with other rules: your GM can let a copy in.'
}

/** "Standard rules", "Sea raiders rules", or the rules forgotten. */
function rulesName(character: Character): string {
  if (isStandard(character.ruleset ?? '')) return 'Standard rules'
  const ruleset = findRuleset(character.ruleset)
  return ruleset ? `${ruleset.name} rules` : "Rules you don't have any more"
}

function confirmRemove(character: Character) {
  if (confirm(`Delete ${character.name || 'this character'}? This can't be undone.`)) {
    emit('remove', character.id)
  }
}
</script>

<template>
  <section class="stack">
    <h1>{{ campaign ? campaign.name : 'Your characters' }}</h1>
    <p v-if="campaign?.description" class="campaign-description">{{ campaign.description }}</p>

    <div class="action-cards">
      <button type="button" class="panel action-card" :disabled="!canCreate" @click="emit('create')">
        <strong>Make a character</strong>
        <span>
          {{ canCreate ? 'Build a new one, step by step.' : 'Your GM hands out the characters in this campaign.' }}
        </span>
      </button>
      <button v-if="!joined" type="button" class="panel action-card" @click="emit('join')">
        <strong>Join a game</strong>
        <span>Type the code your GM gives you, and bring a character.</span>
      </button>
    </div>

    <nav v-if="campaign" class="tabs" role="tablist" aria-label="Your campaign">
      <button
        role="tab"
        :aria-selected="shownTab === 'characters'"
        :class="{ active: shownTab === 'characters' }"
        @click="emit('tab', 'characters')"
      >
        Characters
      </button>
      <button
        role="tab"
        :aria-selected="shownTab === 'encyclopedia'"
        :class="{ active: shownTab === 'encyclopedia' }"
        @click="emit('tab', 'encyclopedia')"
      >
        Encyclopedia <span class="tab-count">{{ campaign.lore.length }}</span>
      </button>
    </nav>

    <div v-if="shownTab === 'encyclopedia' && campaign" role="tabpanel">
      <CampaignEncyclopedia :entries="campaign.lore" />
    </div>

    <div v-else class="stack" role="tabpanel">

      <template v-if="inLobby && !joined?.characterId">
        <p v-if="anyBringable" class="lobby-pick">
          Pick the character you bring to <strong>{{ campaign?.name || 'the lobby' }}</strong
          >{{ canCreate ? ', or make a new one.' : '.' }}
        </p>
        <p v-else-if="!canCreate" class="lobby-pick">
          Your GM hands out the characters in this campaign: wait for them to send you one.
        </p>
      </template>

      <p v-if="characters.length === 0" class="muted">No characters yet.</p>

      <template v-else>
        <h2 class="section-title">In play</h2>
        <p v-if="inPlay.length === 0" class="muted small">
          None yet. In a campaign's lobby, bring a copy of a draft, or make a character there.
        </p>
        <ul class="character-list">
          <li
            v-for="character in inPlay"
            :key="character.id"
            class="panel row between"
            :class="{ brought: inLobby && joined?.characterId === character.id }"
          >
            <button class="character-link" @click="emit('open', character.id)">
              <strong>{{ character.name || 'Unnamed' }}</strong>
              <span class="muted">
                {{ character.species || 'No species' }} · {{ describeDice(character.dice) }}
              </span>
              <span class="muted small">
                In play: {{ character.campaign?.name || 'a campaign' }}<template v-if="character.givenBy"
                  >, ready-to-go from the GM</template
                >
              </span>
              <span v-if="inLobby && mustAsk(character)" class="muted small">{{ whyAsk(character) }}</span>
            </button>
            <div class="row">
              <template v-if="inLobby">
                <span v-if="joined?.characterId === character.id" class="brought-tag">Bringing</span>
                <button v-else-if="canBring(character)" class="small primary" @click="emit('bring', character.id)">
                  Bring
                </button>
                <template v-else-if="mustAsk(character)">
                  <span v-if="joined?.asking === character.id" class="muted small" role="status">Asked your GM…</span>
                  <button v-else class="small" @click="askToBring(character.id)">Ask your GM</button>
                </template>
                <span v-else class="muted small">Not for this campaign</span>
              </template>
              <button class="danger small" @click="confirmRemove(character)">Delete</button>
            </div>
          </li>
        </ul>

        <h2 class="section-title">Drafts</h2>
        <p class="muted small">
          Templates, not in play: change them as you like. In the lobby of a campaign with the same rules, bring a copy
          of one, or start a new character from it. A character you make in a lobby is kept as a draft too.
        </p>
        <p v-if="drafts.length === 0" class="muted small">No drafts yet.</p>
        <ul class="character-list">
          <li v-for="character in drafts" :key="character.id" class="panel row between draft">
            <button class="character-link" @click="emit('open', character.id)">
              <strong>{{ character.name || 'Unnamed' }}</strong>
              <span class="muted">
                {{ character.species || 'No species' }} · {{ describeDice(character.dice) }}
              </span>
              <span class="muted small">Draft · {{ rulesName(character) }}</span>
              <span v-if="inLobby && mustAsk(character)" class="muted small">{{ whyAsk(character) }}</span>
            </button>
            <div class="row wrap">
              <template v-if="inLobby">
                <template v-if="canCopy(character)">
                  <button class="small primary" @click="emit('bring-copy', character.id)">Bring a copy</button>
                  <button class="small" @click="emit('start-from', character.id)">Start from it</button>
                </template>
                <template v-else-if="mustAsk(character)">
                  <span v-if="joined?.asking === character.id" class="muted small" role="status">Asked your GM…</span>
                  <button v-else class="small" @click="askToBring(character.id)">Ask your GM</button>
                </template>
                <span v-else class="muted small">Not for this campaign</span>
              </template>
              <button class="danger small" @click="confirmRemove(character)">Delete</button>
            </div>
          </li>
        </ul>
      </template>

      <RulesetList v-if="!campaign" />
    </div>
  </section>
</template>
