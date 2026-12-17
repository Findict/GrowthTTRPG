<script setup lang="ts">
import { computed, ref } from 'vue'
import CampaignCharacters from './CampaignCharacters.vue'
import CampaignDowntime from './CampaignDowntime.vue'
import CampaignEncounters from './CampaignEncounters.vue'
import CampaignLore from './CampaignLore.vue'
import { MAX_LEVELS, MIN_LEVELS } from '../data/rules'
import { MAX_TRAIT_DRAW, useCampaigns, type CampaignSettings } from '../logic/campaigns'
import ImportChoice from './ImportChoice.vue'
import { findHomebrew, readImport, useHomebrew, type HomebrewKind, type ImportedData } from '../logic/homebrew'
import { closeLobby, hosted, hostLobby } from '../logic/lobby'

// One campaign, for the GM, in tabs: its lobby and settings, its characters, its lore, encounters (draft) and
// downtime.

export type CampaignTab = 'overview' | 'characters' | 'lore' | 'encounters' | 'downtime'

const props = defineProps<{ id: string; tab: CampaignTab }>()
const emit = defineEmits<{
  back: []
  lobby: []
  tab: [tab: CampaignTab]
  viewCopy: [characterId: string]
  createReady: []
  viewReady: [characterId: string]
  /** Open a homebrew dataset in the editor, at one kind of entry. */
  homebrew: [datasetId: string, kind?: HomebrewKind]
}>()

const { find, update, setSettings, remove } = useCampaigns()

const campaign = computed(() => find(props.id))
const isHosted = computed(() => hosted.value?.campaignId === props.id)
/** Another campaign's lobby is open: opening this one closes it. */
const otherHosted = computed(() => hosted.value !== null && !isHosted.value)

const TABS = computed<{ id: CampaignTab; label: string; count?: string }[]>(() => [
  { id: 'overview', label: 'Overview' },
  {
    id: 'characters',
    label: 'Characters',
    count: String((campaign.value?.ready.length ?? 0) + (campaign.value?.characters.length ?? 0)),
  },
  { id: 'lore', label: 'Locations & lore', count: String(campaign.value?.lore.length ?? 0) },
  { id: 'encounters', label: 'Encounters', count: 'draft' }, // Encounters (draft)
  {
    id: 'downtime',
    label: 'Downtime',
    count: campaign.value?.downtime.running ? 'going on' : String(campaign.value?.downtime.plans.length ?? 0),
  },
])

function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) update(props.id, { name })
}

function describe(event: Event) {
  update(props.id, { description: (event.target as HTMLTextAreaElement).value.trim() })
}

function setOwnCharacters(event: Event) {
  setSettings(props.id, { ownCharacters: (event.target as HTMLInputElement).checked })
}

function setTraitDraft(event: Event) {
  setSettings(props.id, { traitDraft: (event.target as HTMLInputElement).checked })
}

/** A number setting. Out of range, it's set to the nearest that works, and the field shows that. */
function setNumber(key: 'startingLevels' | 'traitDraw' | 'traitPick', event: Event) {
  const input = event.target as HTMLInputElement
  setSettings(props.id, { [key]: Number(input.value) } as Partial<CampaignSettings>)
  if (campaign.value) input.value = String(campaign.value.settings[key])
}

// ---------- Homebrew ----------

const { datasets, importAsDataset } = useHomebrew()
const homebrew = computed(() => findHomebrew(campaign.value?.settings.homebrew))
const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
/** A file read, waiting for the GM to say whether it goes on top of the game's data or instead of it. */
const pendingImport = ref<{ fileName: string; imported: ImportedData } | null>(null)

function setHomebrew(event: Event) {
  setSettings(props.id, { homebrew: (event.target as HTMLSelectElement).value || null })
}

/** A dataset file, imported into your homebrew and used for this campaign. */
async function onImport(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const imported = readImport(await file.text())
  if ('error' in imported) {
    importError.value = imported.error
    return
  }
  importError.value = ''
  pendingImport.value = { fileName: file.name, imported }
}

function finishImport(replace: boolean) {
  if (!pendingImport.value) return
  const dataset = importAsDataset(pendingImport.value.imported, pendingImport.value.fileName, replace)
  pendingImport.value = null
  setSettings(props.id, { homebrew: dataset.id })
}

function openLobby() {
  if (otherHosted.value && !confirm('Another campaign has a lobby open. Close it, and open one for this campaign?')) return
  hostLobby(props.id)
  emit('lobby')
}

function deleteCampaign() {
  if (!campaign.value) return
  if (
    !confirm(
      `Delete ${campaign.value.name}, with its characters, lore and encounters? Players keep their own characters. This can't be undone.`,
    )
  )
    return
  if (isHosted.value) closeLobby()
  remove(props.id)
  emit('back')
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Campaigns</button>
      <button v-if="isHosted" class="primary" @click="emit('lobby')">Lobby: {{ hosted?.code }}</button>
    </div>

    <p v-if="!campaign" class="muted">This campaign doesn't exist any more.</p>
    <template v-else>
      <h1>{{ campaign.name }}</h1>

      <nav class="tabs" role="tablist" aria-label="Campaign">
        <button
          v-for="t in TABS"
          :key="t.id"
          role="tab"
          :aria-selected="tab === t.id"
          :class="{ active: tab === t.id }"
          @click="emit('tab', t.id)"
        >
          {{ t.label }}<span v-if="t.count" class="tab-count">{{ t.count }}</span>
        </button>
      </nav>

      <div v-if="tab === 'overview'" class="stack" role="tabpanel">
        <div class="panel stack">
          <div class="panel-head">
            <h2>Lobby</h2>
            <span v-if="isHosted" class="muted small">Open: code {{ hosted?.code }}</span>
          </div>
          <div class="row wrap">
            <button v-if="isHosted" class="primary" @click="emit('lobby')">Go to the lobby</button>
            <button v-else class="primary" @click="openLobby">Open a lobby for this campaign</button>
            <span v-if="campaign.lobbyCode && !isHosted" class="muted small">
              It opens under code {{ campaign.lobbyCode }} again if that's free, so players can rejoin with it.
            </span>
          </div>
        </div>

        <div class="panel stack">
          <div class="panel-head">
            <h2>Settings</h2>
          </div>
          <label class="inline">
            <input type="checkbox" :checked="campaign.settings.ownCharacters" @change="setOwnCharacters" />
            Players can bring their own characters, and make new ones
          </label>
          <p class="muted small">
            {{
              campaign.settings.ownCharacters
                ? 'You can still give them ready-to-go characters from the lobby.'
                : 'Players play the ready-to-go characters you give them from the lobby.'
            }}
          </p>

          <h3>New characters</h3>
          <label class="inline">
            Start at
            <input
              class="narrow"
              type="number"
              :min="MIN_LEVELS"
              :max="MAX_LEVELS"
              :value="campaign.settings.startingLevels"
              @change="setNumber('startingLevels', $event)"
            />
            levels
          </label>
          <p class="muted small">
            A normal campaign starts at 2 (2d4 or 1d6), some at 3. Players can't change it when they make a character.
          </p>
          <label class="inline">
            <input type="checkbox" :checked="campaign.settings.traitDraft" @change="setTraitDraft" />
            Draft mode: players draw random traits, once, and pick from those
          </label>
          <div class="row wrap">
            <label class="inline">
              Draw
              <input
                class="narrow"
                type="number"
                min="1"
                :max="MAX_TRAIT_DRAW"
                :value="campaign.settings.traitDraw"
                @change="setNumber('traitDraw', $event)"
              />
            </label>
            <label class="inline">
              pick
              <input
                class="narrow"
                type="number"
                min="0"
                :max="campaign.settings.traitDraw"
                :value="campaign.settings.traitPick"
                @change="setNumber('traitPick', $event)"
              />
              traits
            </label>
          </div>
          <p class="muted small">
            {{
              campaign.settings.traitDraft
                ? `Players draw ${campaign.settings.traitDraw} traits once, and pick ${campaign.settings.traitPick} of them.`
                : `Players pick ${campaign.settings.traitPick} traits. Drawing ${campaign.settings.traitDraw} is recommended to them, but they can also pick from all traits.`
            }}
          </p>

          <h3>Homebrew</h3>
          <label>
            Homebrew dataset
            <select :value="campaign.settings.homebrew ?? ''" @change="setHomebrew">
              <option value="">None: the game's own data</option>
              <option v-for="dataset in datasets" :key="dataset.id" :value="dataset.id">{{ dataset.name }}</option>
              <option v-if="campaign.settings.homebrew && !homebrew" :value="campaign.settings.homebrew">
                (deleted)
              </option>
            </select>
          </label>
          <div class="row wrap">
            <button type="button" class="small" @click="fileInput?.click()">Import a file</button>
            <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onImport" />
            <button v-if="homebrew" type="button" class="small" @click="emit('homebrew', homebrew.id)">
              Edit {{ homebrew.name }}
            </button>
          </div>
          <ImportChoice
            v-if="pendingImport"
            :file-name="pendingImport.fileName"
            :imported="pendingImport.imported"
            @choose="finishImport"
            @cancel="pendingImport = null"
          />
          <p v-if="importError" class="small error">{{ importError }}</p>
          <p class="muted small">
            Its weapons, spells, traits, backgrounds, items, creatures and enemy personalities go on top of the game's
            own, or are used instead of them: that's set for each kind in the dataset.
            Players get it with the campaign (but for the creatures and personalities), and the characters they make for
            it use it. Make and change datasets in Homebrew, from the GM menu.
          </p>
        </div>

        <div class="panel stack">
          <div class="panel-head">
            <h2>About</h2>
          </div>
          <label>
            Name
            <input :value="campaign.name" maxlength="80" @change="rename" />
          </label>
          <label>
            Description
            <textarea :value="campaign.description" rows="3" @change="describe" />
          </label>
          <p class="muted small">Players see the name and description when they join.</p>
        </div>

        <div class="row">
          <button class="danger" @click="deleteCampaign">Delete campaign</button>
        </div>
      </div>

      <CampaignCharacters
        v-else-if="tab === 'characters'"
        :campaign="campaign"
        role="tabpanel"
        @create-ready="emit('createReady')"
        @view-ready="(id) => emit('viewReady', id)"
        @view-copy="(id) => emit('viewCopy', id)"
      />
      <CampaignLore v-else-if="tab === 'lore'" :campaign="campaign" role="tabpanel" />
      <!-- Encounters (draft) -->
      <CampaignEncounters
        v-else-if="tab === 'encounters'"
        :campaign="campaign"
        role="tabpanel"
        @homebrew="(id, kind) => emit('homebrew', id, kind)"
      />
      <CampaignDowntime
        v-else-if="tab === 'downtime'"
        :campaign="campaign"
        role="tabpanel"
        @lobby="isHosted ? emit('lobby') : openLobby()"
        @homebrew="(id, kind) => emit('homebrew', id, kind)"
      />
    </template>
  </section>
</template>
