<script setup lang="ts">
import { computed } from 'vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { useHomebrew } from '@/logic/homebrew/homebrew'
import { hosted } from '@/logic/lobby/hostState'

// The GM's start: their campaigns, hosting a lobby, and their homebrew.

const emit = defineEmits<{ campaigns: []; host: []; homebrew: []; lobby: []; back: [] }>()

const { campaigns, find } = useCampaigns()
const { datasets } = useHomebrew()

const hostedCampaign = computed(() => (hosted.value ? find(hosted.value.campaignId) : undefined))

/** "1 campaign", "3 datasets" */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Back</button>
    </div>
    <h1>Game master</h1>

    <div v-if="hosted" class="panel row between wrap">
      <span>
        Your lobby for <strong>{{ hostedCampaign?.name ?? 'a campaign' }}</strong> is open: code
        <strong class="lobby-code-inline">{{ hosted.code }}</strong>
      </span>
      <button class="primary" @click="emit('lobby')">Go to the lobby</button>
    </div>

    <div class="action-cards">
      <button type="button" class="panel action-card" @click="emit('campaigns')">
        <strong>Campaigns</strong>
        <span class="muted small">{{ count(campaigns.length, 'campaign', 'campaigns') }}</span>
      </button>
      <button type="button" class="panel action-card" @click="hosted ? emit('lobby') : emit('host')">
        <strong>Host a lobby</strong>
        <span v-if="hosted" class="muted small">Open: {{ hosted.code }}</span>
      </button>
      <button type="button" class="panel action-card" @click="emit('homebrew')">
        <strong>Homebrew</strong>
        <span class="muted small">{{ count(datasets.length, 'dataset', 'datasets') }}</span>
      </button>
    </div>
  </section>
</template>
