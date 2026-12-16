<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCampaigns } from '../logic/campaigns'
import { findHomebrew } from '../logic/homebrew'
import { hosted } from '../logic/lobby'

// The GM's campaigns: open one to change it, or make a new one.

const emit = defineEmits<{ campaign: [id: string]; back: [] }>()

const { campaigns, create } = useCampaigns()

/** Most recently changed first. */
const sorted = computed(() => [...campaigns.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

const newName = ref('')
const newDescription = ref('')

function createCampaign() {
  const name = newName.value.trim()
  if (!name) return
  const campaign = create(name, newDescription.value.trim())
  newName.value = ''
  newDescription.value = ''
  emit('campaign', campaign.id)
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Game master</button>
    </div>
    <h1>Campaigns</h1>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Your campaigns</h2>
        <span class="muted small">{{ campaigns.length }}</span>
      </div>
      <p v-if="campaigns.length === 0" class="muted">No campaigns yet.</p>
      <ul class="character-list campaign-list">
        <li v-for="campaign in sorted" :key="campaign.id">
          <button class="character-link" @click="emit('campaign', campaign.id)">
            <strong>{{ campaign.name }}</strong>
            <span v-if="campaign.description" class="muted small campaign-blurb">{{ campaign.description }}</span>
            <span class="muted small">
              {{ campaign.characters.length }} {{ campaign.characters.length === 1 ? 'character' : 'characters' }}
              <template v-if="campaign.settings.homebrew">
                · homebrew: {{ findHomebrew(campaign.settings.homebrew)?.name ?? 'missing' }}
              </template>
              <template v-if="hosted?.campaignId === campaign.id"> · lobby open</template>
            </span>
          </button>
        </li>
      </ul>
    </div>

    <form class="panel stack" @submit.prevent="createCampaign">
      <div class="panel-head">
        <h2>New campaign</h2>
      </div>
      <label>
        Name
        <input v-model="newName" maxlength="80" placeholder="The Sunken Library" />
      </label>
      <label>
        Description
        <textarea v-model="newDescription" rows="3" placeholder="For you and your players: what it's about" />
      </label>
      <p class="muted small">Its settings, like homebrew, starting levels and draft mode, are in the campaign once it's made.</p>
      <div class="row">
        <button type="submit" class="primary" :disabled="!newName.trim()">Make campaign</button>
      </div>
    </form>
  </section>
</template>
