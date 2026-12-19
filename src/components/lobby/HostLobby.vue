<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { findHomebrew } from '@/logic/homebrew/homebrew'
import { hostLobby } from '@/logic/lobby/lobby'
import { describeTraitRules, modeLabel } from '@/logic/rulesets/traitRules'

// Hosting a lobby: pick the campaign to run, and open it. (One that's open already goes straight to the lobby.)

const emit = defineEmits<{ lobby: []; campaigns: []; back: [] }>()

const { campaigns } = useCampaigns()

/** Most recently changed first. */
const sorted = computed(() => [...campaigns.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

/** Which campaign to run: the most recent one unless picked. */
const toHost = ref('')
watch(
  sorted,
  (list) => {
    if (!list.some((campaign) => campaign.id === toHost.value)) toHost.value = list[0]?.id ?? ''
  },
  { immediate: true },
)

const picked = computed(() => campaigns.value.find((campaign) => campaign.id === toHost.value))

/** What players get, in short: "Own characters · 2 levels · traits: random draft, draw 10 … · homebrew: Sea Raiders". */
const summary = computed(() => {
  const s = picked.value?.settings
  if (!s) return ''
  const parts = [
    s.ownCharacters ? 'own characters allowed' : 'only the characters you give them',
    `new characters start at ${s.startingLevels} levels`,
    `traits: ${modeLabel(s.traits.mode).toLowerCase()}, ${describeTraitRules(s.traits)}`,
  ]
  if (s.homebrew) parts.push(`homebrew: ${findHomebrew(s.homebrew)?.name ?? 'missing'}`)
  return parts.join(' · ')
})

function openLobby() {
  if (!toHost.value) return
  hostLobby(toHost.value)
  emit('lobby')
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Game master</button>
    </div>
    <h1>Host a lobby</h1>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Open a lobby</h2>
      </div>
      <HelpButton title="Lobbies">
        <p>
          A lobby lets your players join from their own devices. Open one for the campaign you're running, and give
          them its code or link.
        </p>
        <p>
          It runs in this browser: keep this tab open while you play. Each player's character stays on their own
          device, and the campaign keeps a copy of it, in case they lose theirs.
        </p>
      </HelpButton>
      <template v-if="campaigns.length === 0">
        <p class="muted">Make a campaign first: a lobby runs one campaign.</p>
        <div class="row"><button class="primary" @click="emit('campaigns')">Go to campaigns</button></div>
      </template>
      <template v-else>
        <div class="row wrap">
          <label class="grow">
            Campaign to run
            <select v-model="toHost">
              <option v-for="campaign in sorted" :key="campaign.id" :value="campaign.id">{{ campaign.name }}</option>
            </select>
          </label>
          <button class="primary align-end" :disabled="!toHost" @click="openLobby">Open lobby</button>
        </div>
        <p v-if="summary" class="muted small">{{ summary }}</p>
      </template>
    </div>
  </section>
</template>
