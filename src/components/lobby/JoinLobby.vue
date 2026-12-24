<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { joinLobby, leaveLobby } from '@/logic/lobby/join'
import { joined } from '@/logic/lobby/joinState'
import { CODE_LENGTH, isLobbyCode, normalizeCode } from '@/logic/lobby/protocol'

// A player joins the GM's lobby: their name and the lobby code.

const props = defineProps<{ code?: string }>()
const emit = defineEmits<{ joined: []; back: [] }>()

const NAME_KEY = 'growth.player-name'

const name = ref(localStorage.getItem(NAME_KEY) ?? '')
const code = ref(normalizeCode(props.code ?? joined.value?.code ?? ''))

const cleanCode = computed(() => normalizeCode(code.value))
const canJoin = computed(() => name.value.trim() !== '' && isLobbyCode(cleanCode.value))
const connecting = computed(() => joined.value?.status === 'connecting')
const problem = computed(() =>
  joined.value && (joined.value.status === 'error' || joined.value.status === 'refused') ? joined.value.error : '',
)

function join() {
  if (!canJoin.value) return
  localStorage.setItem(NAME_KEY, name.value.trim())
  joinLobby(cleanCode.value, name.value.trim())
}

function cancel() {
  leaveLobby()
}

watch(
  () => joined.value?.status,
  (status) => {
    if (status === 'joined') emit('joined')
  },
)
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Your characters</button>
    </div>
    <h1>Join a game</h1>

    <form class="panel stack join-form" @submit.prevent="join">
      <div class="panel-head">
        <h2>Your GM's lobby</h2>
      </div>
      <HelpButton title="Joining a lobby">
        <p>Your GM opens a lobby and gives you its code, or a link with the code in it.</p>
        <p>
          Once you're in, pick the character you bring, or make a new one (unless your GM hands them out). Your GM
          sees it, and every change you make to it. It stays on this device: your GM keeps a copy, in case you ever
          lose yours.
        </p>
      </HelpButton>
      <label>
        Your name
        <input v-model="name" maxlength="40" autocomplete="nickname" placeholder="What your GM calls you" />
      </label>
      <label>
        Lobby code
        <input
          v-model="code"
          class="code-input"
          :maxlength="CODE_LENGTH + 2"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="ABCDE"
        />
      </label>
      <p v-if="problem" class="error small" role="alert">{{ problem }}</p>
      <div class="row">
        <button v-if="!connecting" type="submit" class="primary" :disabled="!canJoin">Join</button>
        <template v-else>
          <span class="muted">Connecting to {{ joined?.code }}…</span>
          <button type="button" @click="cancel">Cancel</button>
        </template>
      </div>
    </form>
  </section>
</template>
