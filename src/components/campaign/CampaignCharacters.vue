<script setup lang="ts">
import { computed } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { describeDice } from '@/logic/character/dice'
import { describeTime } from '@/logic/shared/time'

// A campaign's characters, for the GM: the ready-to-go ones they made, and copies of the ones players brought.

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ createReady: []; viewReady: [characterId: string]; viewCopy: [characterId: string] }>()

const { removeReady, removeCopy } = useCampaigns()

const ready = computed(() => [...props.campaign.ready].sort((a, b) => a.name.localeCompare(b.name)))

/** Newest copies first. */
const copies = computed(() => [...props.campaign.characters].sort((a, b) => b.savedAt.localeCompare(a.savedAt)))

/** Who plays one of the ready characters, from the copies the GM has. */
function playedBy(readyId: string): string[] {
  return props.campaign.characters.filter((c) => c.character.givenBy?.readyId === readyId).map((c) => c.player)
}

function deleteReady(id: string, name: string) {
  if (confirm(`Delete ${name || 'this ready-to-go character'}? Players who got it keep theirs.`))
    removeReady(props.campaign.id, id)
}

function forget(characterId: string, name: string) {
  if (confirm(`Remove your copy of ${name || 'this character'}? The player's own character isn't touched.`))
    removeCopy(props.campaign.id, characterId)
}
</script>

<template>
  <div class="stack">
    <div class="panel stack">
      <div class="panel-head">
        <h2>Ready-to-go characters</h2>
        <span class="muted small">{{ ready.length }}</span>
      </div>
      <HelpButton title="Ready-to-go characters">
        <p>Characters you make for your players, so they can start playing straight away.</p>
        <p>
          Give one to a player from the lobby: they get their own copy, and can say no. Several players can each get
          one of the same. If the campaign doesn't let players bring their own characters, these are what they play.
        </p>
      </HelpButton>
      <p v-if="ready.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="character in ready" :key="character.id" class="row between wrap copy-row">
          <button class="character-link" @click="emit('viewReady', character.id)">
            <strong>{{ character.name || 'Unnamed' }}</strong>
            <span class="muted small">
              {{ character.species || 'No species' }} · {{ describeDice(character.dice) }}
              <template v-if="playedBy(character.id).length"> · played by {{ playedBy(character.id).join(', ') }}</template>
            </span>
          </button>
          <button class="danger small" @click="deleteReady(character.id, character.name)">Delete</button>
        </li>
      </ul>
      <div class="row">
        <button class="primary" @click="emit('createReady')">Make a ready-to-go character</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Players' characters</h2>
        <span class="muted small">{{ copies.length }}</span>
      </div>
      <HelpButton title="Your copies">
        <p>
          Every character brought to this campaign's lobby. Each is your copy: the last version you saw. The player
          keeps the real one on their own device.
        </p>
        <p>If a player loses theirs, open the lobby, and send them your copy from there.</p>
      </HelpButton>
      <p v-if="copies.length === 0" class="muted">None yet. Characters show up here once players bring them to the lobby.</p>
      <ul class="character-list">
        <li v-for="copy in copies" :key="copy.character.id" class="row between wrap copy-row">
          <button class="character-link" @click="emit('viewCopy', copy.character.id)">
            <strong>{{ copy.character.name || 'Unnamed' }}</strong>
            <span class="muted small">
              {{ copy.character.species || 'No species' }} · {{ describeDice(copy.character.dice) }} · played by
              {{ copy.player }} · saved {{ describeTime(copy.savedAt) }}
            </span>
          </button>
          <button class="danger small" @click="forget(copy.character.id, copy.character.name)">Remove copy</button>
        </li>
      </ul>
    </div>
  </div>
</template>
