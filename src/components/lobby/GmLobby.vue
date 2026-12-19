<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { CampaignTab } from '@/components/campaign/CampaignView.vue'
import DowntimeHost from '@/components/downtime/DowntimeHost.vue'
import GiveMenu from './GiveMenu.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import TraitChips from '@/components/character/TraitChips.vue'
import { findTrait } from '@/data/traits'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { describeDice } from '@/logic/character/dice'
import { findHomebrew } from '@/logic/homebrew/homebrew'
import { answerEnter, answerReroll, closeLobby, hosted, joinLink, sendCharacter, type OfferKind } from '@/logic/lobby/lobby'
import { describeRemoved, fitFor } from '@/logic/rulesets/rulesets'
import { describeTime } from '@/logic/shared/time'
import type { Character, Trait } from '@/types'

// The GM's open lobby: its code, who's in, the characters they brought, and giving them characters: a ready-to-go
// one, or the GM's copy of one, to help them recover it. Also giving the characters they brought traits in play,
// answering a player who asks for a reroll of their traits, and one who asks to bring a character made with other
// rules, or in play in another campaign.

const emit = defineEmits<{
  back: []
  campaign: [id: string, tab?: CampaignTab]
  view: [campaignId: string, characterId: string]
}>()

const { find, setSettings } = useCampaigns()

const campaign = computed(() => (hosted.value ? find(hosted.value.campaignId) : undefined))
const link = computed(() => (hosted.value ? joinLink(hosted.value.code) : ''))

const copyOf = (characterId: string | null) =>
  characterId ? campaign.value?.characters.find((c) => c.character.id === characterId) : undefined

const connectedCount = computed(() => hosted.value?.players.filter((p) => p.connected).length ?? 0)

const statusText = computed(() => {
  switch (hosted.value?.status) {
    case 'starting':
      return 'Opening…'
    case 'open':
      return 'Open'
    case 'reconnecting':
      return 'Reconnecting to the connection service…'
    default:
      return "Couldn't open"
  }
})

// Copying the code or the link.
const copied = ref('')
async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = what
  } catch {
    copied.value = `Couldn't copy: select the ${what} and copy it yourself.`
  }
  setTimeout(() => (copied.value = ''), 2500)
}

// Giving a player a character, by player. Picked as "ready:<id>" or "copy:<id>".
const toSend = reactive<Record<string, string>>({})
const sent = reactive<Record<string, string>>({})

function pick(playerId: string, event: Event) {
  toSend[playerId] = (event.target as HTMLSelectElement).value
  delete sent[playerId]
}

function send(playerId: string) {
  const [kind, characterId] = (toSend[playerId] ?? '').split(':') as [OfferKind, string]
  if (!characterId) return
  const name =
    (kind === 'ready'
      ? campaign.value?.ready.find((c) => c.id === characterId)?.name
      : copyOf(characterId)?.character.name) || 'the character'
  sent[playerId] = sendCharacter(playerId, kind, characterId)
    ? `Sent ${name}: they choose whether to save it.`
    : "Couldn't send it: they're not connected."
}

/** The give menu, open for these players. */
const giving = reactive<Record<string, boolean>>({})

/** The traits a player asking for a reroll drew. */
const drawnTraits = (names: string[]) => names.map(findTrait).filter((trait): trait is Trait => trait !== undefined)

/** A character a player asks to bring: why it needs a yes, and what its copy would lose. */
function entering(character: Character) {
  const { removed } = fitFor(character, findHomebrew(campaign.value?.settings.homebrew))
  return {
    why: character.campaign ? `in play in ${character.campaign.name || 'another campaign'}` : 'made with other rules',
    taken: describeRemoved(removed),
  }
}

function setOwnCharacters(event: Event) {
  if (hosted.value) setSettings(hosted.value.campaignId, { ownCharacters: (event.target as HTMLInputElement).checked })
}

function close() {
  if (connectedCount.value > 0 && !confirm('Close the lobby? Everyone in it is disconnected.')) return
  closeLobby()
  emit('back')
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Game master</button>
    </div>

    <template v-if="hosted">
      <h1>Lobby: {{ campaign?.name ?? 'campaign' }}</h1>

      <div class="panel stack" :class="`lobby-host is-${hosted.status}`">
        <div class="panel-head">
          <h2>Code</h2>
          <span class="lobby-status small"><span class="status-dot" />{{ statusText }}</span>
        </div>
        <HelpButton title="Inviting players">
          <p>Players open this app, choose Player, and type the code. Or send them the link: it fills the code in.</p>
          <p>
            The lobby runs in this browser tab: keep it open while you play. If it closes, open the lobby again from
            the campaign: it comes back under the same code when it can, and players can rejoin.
          </p>
        </HelpButton>
        <p v-if="hosted.status === 'error'" class="error" role="alert">{{ hosted.error }}</p>
        <template v-else>
          <div class="lobby-code" aria-label="Lobby code">{{ hosted.code }}</div>
          <div class="row wrap">
            <button type="button" @click="copyText(hosted.code, 'code')">Copy code</button>
            <button type="button" @click="copyText(link, 'link')">Copy link</button>
            <span class="muted small lobby-link">{{ link }}</span>
          </div>
          <p v-if="copied" class="small" role="status">
            {{ copied === 'code' || copied === 'link' ? `Copied the ${copied}.` : copied }}
          </p>
        </template>
      </div>

      <div class="panel stack">
        <div class="panel-head">
          <h2>Players</h2>
          <span class="muted small">{{ connectedCount }} connected</span>
        </div>
        <label v-if="campaign" class="inline small">
          <input type="checkbox" :checked="campaign.settings.ownCharacters" @change="setOwnCharacters" />
          Players can bring their own characters, and make new ones
        </label>
        <p v-if="hosted.players.length === 0" class="muted">Nobody yet. Share the code or the link.</p>
        <ul class="character-list player-list">
          <li v-for="player in hosted.players" :key="player.id" class="stack player-row" :class="{ gone: !player.connected }">
            <div class="row between wrap">
              <span class="lobby-status">
                <span class="status-dot" :class="{ on: player.connected }" />
                <strong>{{ player.name }}</strong>
                <span v-if="!player.connected" class="muted small">left</span>
              </span>
              <button
                v-if="copyOf(player.characterId)"
                class="character-link player-character"
                @click="emit('view', hosted.campaignId, player.characterId ?? '')"
              >
                <strong>{{ copyOf(player.characterId)?.character.name || 'Unnamed' }}</strong>
                <span v-if="copyOf(player.characterId)?.character.givenBy" class="muted small">Ready-to-go</span>
                <span class="muted small">
                  {{ copyOf(player.characterId)?.character.species || 'No species' }} ·
                  {{ describeDice(copyOf(player.characterId)?.character.dice ?? []) }}
                </span>
              </button>
              <span v-else class="muted small">No character yet</span>
            </div>
            <div v-if="player.connected && player.reroll" class="reroll-request stack">
              <p class="small">
                <strong>{{ player.name }}</strong> asks for a reroll of the traits they drew:
              </p>
              <TraitChips :traits="drawnTraits(player.reroll)" />
              <div class="row wrap">
                <button type="button" class="small primary" @click="answerReroll(player.id, true)">Allow a reroll</button>
                <button type="button" class="small" @click="answerReroll(player.id, false)">Say no</button>
              </div>
            </div>
            <div v-if="player.connected && player.entering" class="reroll-request stack">
              <p class="small">
                <strong>{{ player.name }}</strong> asks to bring
                <strong>{{ player.entering.name || 'a character' }}</strong>
                ({{ player.entering.species || 'no species' }} · {{ describeDice(player.entering.dice) }}),
                {{ entering(player.entering).why }}.
              </p>
              <TraitChips :traits="drawnTraits(player.entering.traits)" />
              <p class="small">
                If you allow it, they get a copy of it, in play in this campaign.
                <template v-if="entering(player.entering).taken">
                  This campaign doesn't have {{ entering(player.entering).taken }}: they're taken off the copy. You can
                  give them something else instead.
                </template>
                <template v-else>It has nothing this campaign doesn't.</template>
              </p>
              <div class="row wrap">
                <button type="button" class="small primary" @click="answerEnter(player.id, true)">Allow it</button>
                <button type="button" class="small" @click="answerEnter(player.id, false)">Say no</button>
              </div>
            </div>
            <template v-if="player.connected && copyOf(player.characterId)">
              <div class="row wrap">
                <button type="button" class="small" :aria-expanded="!!giving[player.id]" @click="giving[player.id] = !giving[player.id]">
                  {{ giving[player.id] ? 'Done giving' : 'Give traits…' }}
                </button>
              </div>
              <GiveMenu
                v-if="giving[player.id]"
                :player-id="player.id"
                :character="copyOf(player.characterId)!.character"
              />
            </template>
            <div
              v-if="player.connected && campaign && (campaign.ready.length || campaign.characters.length)"
              class="row wrap send-copy"
            >
              <label class="inline small">
                Give them
                <select :value="toSend[player.id] ?? ''" @change="pick(player.id, $event)">
                  <option value="">Pick a character</option>
                  <optgroup v-if="campaign.ready.length" label="Ready-to-go characters">
                    <option v-for="character in campaign.ready" :key="character.id" :value="`ready:${character.id}`">
                      {{ character.name || 'Unnamed' }}
                    </option>
                  </optgroup>
                  <optgroup v-if="campaign.characters.length" label="Your copies, to recover one">
                    <option v-for="copy in campaign.characters" :key="copy.character.id" :value="`copy:${copy.character.id}`">
                      {{ copy.character.name || 'Unnamed' }} ({{ copy.player }}, {{ describeTime(copy.savedAt) }})
                    </option>
                  </optgroup>
                </select>
              </label>
              <button type="button" class="small" :disabled="!toSend[player.id]" @click="send(player.id)">Send</button>
              <span v-if="sent[player.id]" class="muted small" role="status">{{ sent[player.id] }}</span>
            </div>
          </li>
        </ul>
      </div>

      <DowntimeHost v-if="campaign" :campaign="campaign" @prepare="emit('campaign', hosted.campaignId, 'downtime')" />

      <div class="row between wrap">
        <button type="button" @click="emit('campaign', hosted.campaignId)">Campaign</button>
        <button type="button" class="danger" @click="close">Close lobby</button>
      </div>
    </template>

    <p v-else class="muted">No lobby open. Open one from a campaign.</p>
  </section>
</template>
