<script setup lang="ts">
import { computed } from 'vue'
import IncomingAttacks from '@/components/character/play/IncomingAttacks.vue'
import { leaveLobby, rejoinLobby } from '@/logic/lobby/join'
import { joined } from '@/logic/lobby/joinState'
import { acceptOffer, declineOffer, dismissNews } from '@/logic/lobby/receiving'
import { playShown, useTurn } from '@/logic/character/play'
import { useCharacters } from '@/logic/character/storage'
import { describeTime } from '@/logic/shared/time'

// A player in a lobby: where they are, the character they bring, characters the GM sent, and what the GM changed on
// their characters, like a trait given.

const emit = defineEmits<{ pick: []; encyclopedia: []; downtime: []; fight: [characterId: string]; left: [] }>()

const { find } = useCharacters()

const brought = computed(() => (joined.value?.characterId ? find(joined.value.characterId) : undefined))

const resting = computed(() => brought.value !== undefined && playShown.id !== brought.value.id && useTurn(brought.value.id).resting)

const statusText = computed(() => {
  switch (joined.value?.status) {
    case 'connecting':
      return 'Connecting…'
    case 'joined':
      return 'Connected'
    case 'lost':
      return joined.value.rejoining ? 'Connection lost, trying again…' : 'Connection lost'
    default:
      return "Couldn't join"
  }
})

function leave() {
  leaveLobby()
  emit('left')
}
</script>

<template>
  <div v-if="joined" class="lobby-bar" :class="`is-${joined.status}`">
    <div class="lobby-bar-main">
      <span class="lobby-status"><span class="status-dot" />{{ statusText }}</span>
      <span>
        Lobby <strong class="lobby-code-inline">{{ joined.code }}</strong>
        <template v-if="joined.campaign.name"> · {{ joined.campaign.name }}</template>
      </span>
      <span v-if="joined.status === 'joined'" class="muted">
        Bringing:
        <strong v-if="brought">{{ brought.name || 'Unnamed' }}</strong>
        <template v-else>no character yet</template>
      </span>
      <span class="lobby-bar-actions">
        <button v-if="joined.status === 'joined'" type="button" class="small" @click="emit('pick')">
          {{ brought ? 'Change character' : 'Pick a character' }}
        </button>
        <button v-if="joined.campaign.id" type="button" class="small" @click="emit('encyclopedia')">
          Encyclopedia
        </button>
        <!-- A fight started while they're somewhere else in the app -->
        <button
          v-if="joined.fight && brought && playShown.id !== brought.id"
          type="button"
          class="small primary"
          @click="emit('fight', brought.id)"
        >
          Fight: turn {{ joined.fight.turn }}
        </button>
        <!-- The day ended while they're somewhere else in the app -->
        <button v-if="!joined.fight && resting && brought" type="button" class="small primary" @click="emit('fight', brought.id)">
          Rest
        </button>
        <button v-if="joined.downtime" type="button" class="small primary" @click="emit('downtime')">
          Downtime<template v-if="joined.downtime.characterId">: {{ joined.downtime.left }} left</template>
        </button>
        <button v-if="joined.status !== 'joined' && joined.status !== 'connecting'" type="button" class="small" @click="rejoinLobby">
          Rejoin
        </button>
        <button type="button" class="small" @click="leave">Leave</button>
      </span>
    </div>
    <p v-if="joined.error && joined.status !== 'joined'" class="small lobby-bar-error">{{ joined.error }}</p>
    <p v-if="joined.status === 'lost' && !joined.rejoining" class="small lobby-bar-error">
      The GM's lobby closed, or the connection dropped. Rejoin when the GM is back.
    </p>

    <!-- An enemy's attack: here when their Play tab, which has it too, isn't on screen -->
    <IncomingAttacks v-if="brought && playShown.id !== brought.id" :character-id="brought.id" />

    <!-- What the GM changed: a trait given or taken, a curse lifted -->
    <div v-for="(text, index) in joined.news" :key="`${index}-${text}`" class="lobby-offer" role="status">
      <span>{{ text }}</span>
      <span class="lobby-bar-actions">
        <button type="button" class="small" @click="dismissNews(index)">OK</button>
      </span>
    </div>

    <!-- Characters the GM sent: a ready-to-go one, or their copy of one, to recover it -->
    <div v-for="(offer, index) in joined.offers" :key="`${offer.character.id}-${offer.savedAt}`" class="lobby-offer">
      <span v-if="offer.kind === 'ready'">
        Your GM gave you <strong>{{ offer.character.name || 'a character' }}</strong>, a ready-to-go character.
      </span>
      <span v-else>
        Your GM sent their copy of <strong>{{ offer.character.name || 'a character' }}</strong>, from
        {{ describeTime(offer.savedAt) }}.
        <template v-if="find(offer.character.id)">
          Saving it replaces your {{ find(offer.character.id)?.name || 'character' }} on this device.
        </template>
      </span>
      <span class="lobby-bar-actions">
        <button type="button" class="small primary" @click="acceptOffer(index)">
          {{ offer.kind === 'ready' ? 'Save and bring it' : 'Save it' }}
        </button>
        <button type="button" class="small" @click="declineOffer(index)">No thanks</button>
      </span>
    </div>
  </div>
</template>
