<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import type { CampaignTab } from '@/components/campaign/CampaignView.vue'
import DowntimeHost from '@/components/downtime/DowntimeHost.vue'
import FightHost from '@/components/encounters/FightHost.vue'
import EnergyOverview from '@/components/encounters/EnergyOverview.vue'
import GiveMenu from './GiveMenu.vue'
import RollLog from './RollLog.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import TraitChips from '@/components/character/TraitChips.vue'
import { tooManyDice } from '@/data/rules'
import { findTrait } from '@/data/traits'
import { campaignHomebrew, useCampaigns } from '@/logic/campaign/campaigns'
import { describeDice } from '@/logic/character/dice'
import { closeLobby } from '@/logic/lobby/host'
import { cantEndDay, endTheDay } from '@/logic/lobby/hostDay'
import { answerEnter, answerReroll, sendCharacter } from '@/logic/lobby/hostGiving'
import { hosted, type LobbyPlayer } from '@/logic/lobby/hostState'
import { joinLink, type OfferKind } from '@/logic/lobby/protocol'
import { describeRemoved, fitFor } from '@/logic/rulesets/rulesets'
import { describeTime } from '@/logic/shared/time'
import type { EntryId, Trait } from '@/types'

// The GM's open lobby: its code, who's in, the characters they brought, and giving them characters: a ready-to-go
// one, or the GM's copy of one, to help them recover it. Also giving the characters they brought things and traits in play,
// answering a player who asks for a reroll of their traits, and one who asks to bring a character made with other
// rules, or in play in another campaign. Fights and downtimes are run from here too: a fight going on comes first. On a
// wide screen, everyone's energy dice and a log of every roll are next to it.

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

// Room for the dice and the rolls next to the lobby: as in lobby.css.
const wideScreen = matchMedia('(min-width: 1100px)')
const isWide = ref(wideScreen.matches)
const onWidth = () => (isWide.value = wideScreen.matches)
wideScreen.addEventListener('change', onWidth)
onBeforeUnmount(() => wideScreen.removeEventListener('change', onWidth))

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
const drawnTraits = (ids: EntryId<'traits'>[]) => ids.map(findTrait).filter((trait): trait is Trait => trait !== undefined)

/** A character a player asks to bring: why it needs a yes, and the traits its copy would have and what it would lose. */
function entering({ character, names }: NonNullable<LobbyPlayer['entering']>) {
  const fitted = fitFor(character, campaign.value ? campaignHomebrew(campaign.value) : null, names)
  return {
    why: character.campaign ? `in play in ${character.campaign.name || 'another campaign'}` : 'made with other rules',
    traits: drawnTraits(fitted.character.traits),
    taken: describeRemoved(fitted.removed),
  }
}

function setOwnCharacters(event: Event) {
  if (hosted.value) setSettings(hosted.value.campaignId, { ownCharacters: (event.target as HTMLInputElement).checked })
}

const noDayEnd = computed(() => (hosted.value ? cantEndDay(hosted.value.campaignId) : null))
function endDay() {
  if (confirm('End the day? Everyone rests.')) endTheDay()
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

      <div class="lobby-layout">
        <aside v-if="campaign" class="lobby-side">
          <EnergyOverview :campaign="campaign" />
          <RollLog :open="isWide" />
        </aside>
        <div class="stack lobby-main">
          <FightHost v-if="campaign?.fight" :campaign="campaign" @prepare="emit('campaign', hosted.campaignId, 'encounters')" />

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
            <p v-if="hosted.players.length === 0" class="muted">Nobody yet.</p>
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
                    <strong>{{ player.entering.character.name || 'a character' }}</strong>
                    ({{ player.entering.character.species || 'no species' }} · {{ describeDice(player.entering.character.dice) }}),
                    {{ entering(player.entering).why }}.
                  </p>
                  <TraitChips :traits="entering(player.entering).traits" />
                  <p v-if="tooManyDice(player.entering.character.dice.length, player.entering.character.levels)" class="small error">
                    {{ tooManyDice(player.entering.character.dice.length, player.entering.character.levels) }}.
                  </p>
                  <p v-if="entering(player.entering).taken" class="small">
                    This campaign doesn't have {{ entering(player.entering).taken }}: they're taken off the copy they get.
                  </p>
                  <div class="row wrap">
                    <button type="button" class="small primary" @click="answerEnter(player.id, true)">Allow it</button>
                    <button type="button" class="small" @click="answerEnter(player.id, false)">Say no</button>
                  </div>
                </div>
                <template v-if="player.connected && copyOf(player.characterId)">
                  <div class="row wrap">
                    <button type="button" class="small" :aria-expanded="!!giving[player.id]" @click="giving[player.id] = !giving[player.id]">
                      {{ giving[player.id] ? 'Done giving' : 'Give things or traits…' }}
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

          <FightHost
            v-if="campaign && !campaign.fight"
            :campaign="campaign"
            @prepare="emit('campaign', hosted.campaignId, 'encounters')"
          />
          <DowntimeHost v-if="campaign" :campaign="campaign" @prepare="emit('campaign', hosted.campaignId, 'downtime')" />

          <div class="panel stack">
            <div class="panel-head">
              <h2>The end of a day</h2>
              <span v-if="campaign?.lastDay" class="muted small">Last one: {{ describeTime(campaign.lastDay.at) }}</span>
            </div>
            <p class="small muted">
              Everyone rests: they roll their energy dice once to heal with, can change their prepared spells, and what they
              can do once a day is back. Characters who aren't here now rest when they're back.
            </p>
            <div class="row wrap">
              <button type="button" :disabled="!!noDayEnd" :title="noDayEnd ?? undefined" @click="endDay">End the day</button>
              <span v-if="noDayEnd" class="muted small">{{ noDayEnd }}</span>
            </div>
          </div>

          <div class="row between wrap">
            <button type="button" @click="emit('campaign', hosted.campaignId)">Campaign</button>
            <button type="button" class="danger" @click="close">Close lobby</button>
          </div>
        </div>
      </div>
    </template>

    <p v-else class="muted">No lobby open. Open one from a campaign.</p>
  </section>
</template>
