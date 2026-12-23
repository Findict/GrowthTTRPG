<script setup lang="ts">
import { computed, ref } from 'vue'
import CampaignCharacters from './CampaignCharacters.vue'
import CampaignDowntime from '@/components/downtime/CampaignDowntime.vue'
import CampaignEncounters from '@/components/encounters/CampaignEncounters.vue'
import CampaignLore from './CampaignLore.vue'
import { DEFAULT_LEVELS, MAX_LEVELS, MIN_LEVELS } from '@/data/rules'
import { campaignRuleset, useCampaigns, type CampaignSettings } from '@/logic/campaign/campaigns'
import { campaignFile, campaignFileName, EXPORTS, readExport, type ExportKind } from '@/logic/campaign/exports'
import { download } from '@/logic/shared/files'
import { isStandard, shortHash } from '@/logic/rulesets/rulesets'
import { DEFAULT_TRAIT_RULES } from '@/logic/rulesets/traitRules'
import HelpButton from '@/components/shared/HelpButton.vue'
import TraitRulesEditor from '@/components/rulesets/TraitRulesEditor.vue'
import { findHomebrew, HOMEBREW_KINDS, readImport, useHomebrew, type HomebrewKind } from '@/logic/homebrew/homebrew'
import { closeLobby, hostLobby } from '@/logic/lobby/host'
import { hosted } from '@/logic/lobby/hostState'
import type { TraitRules } from '@/logic/rulesets/traitRules'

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

function setTraitRules(change: Partial<TraitRules>) {
  if (campaign.value) setSettings(props.id, { traits: { ...campaign.value.settings.traits, ...change } })
}

/** A number setting. Out of range, it's set to the nearest that works, and the field shows that. */
function setNumber(key: 'startingLevels', event: Event) {
  const input = event.target as HTMLInputElement
  setSettings(props.id, { [key]: Number(input.value) } as Partial<CampaignSettings>)
  if (campaign.value) input.value = String(campaign.value.settings[key])
}

// ---------- Homebrew ----------

const { datasets, importAsDataset } = useHomebrew()
const homebrew = computed(() => findHomebrew(campaign.value?.settings.homebrew))
const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')

function setHomebrew(event: Event) {
  setSettings(props.id, { homebrew: (event.target as HTMLSelectElement).value || null })
}

/** The kinds the dataset has something of: for the others, there's only the game's own data. */
const homebrewKinds = computed(() => HOMEBREW_KINDS.filter(({ kind }) => homebrew.value?.[kind].length))

/** Whether the game's own data of a kind is there next to the dataset's. */
function setKeep(kind: HomebrewKind, event: Event) {
  if (!campaign.value) return
  const others = campaign.value.settings.replaces.filter((other) => other !== kind)
  setSettings(props.id, { replaces: (event.target as HTMLInputElement).checked ? others : [...others, kind] })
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
  const dataset = importAsDataset(imported, file.name)
  // From another campaign's file: used as it was there.
  setSettings(props.id, { homebrew: dataset.id, replaces: 'replaces' in imported ? imported.replaces : [] })
}

// ---------- The ruleset, files, and loading rules ----------

const ruleset = computed(() => (campaign.value ? campaignRuleset(campaign.value) : null))

function exportFile(kind: ExportKind) {
  if (campaign.value) download(campaignFileName(campaign.value, kind), campaignFile(campaign.value, kind))
}

const { adopt } = useHomebrew()
const rulesInput = ref<HTMLInputElement | null>(null)
const rulesMessage = ref('')
const rulesError = ref('')

const REPLACE_RULES =
  "It sets this campaign's starting levels, how traits are handed out, and its homebrew. Characters made for the old rules need your approval to join, unless they're in play here already."

function useStandard() {
  if (!confirm(`Use the Standard rules? ${REPLACE_RULES}`)) return
  setSettings(props.id, { startingLevels: DEFAULT_LEVELS, traits: DEFAULT_TRAIT_RULES, homebrew: null })
  rulesMessage.value = 'This campaign has the Standard rules now: no homebrew.'
  rulesError.value = ''
}

/** Rules from a ruleset, homebrew or campaign file: its settings for new characters, and its homebrew. */
async function onLoadRules(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const read = readExport(await file.text())
  if ('error' in read) {
    rulesError.value = read.error
    rulesMessage.value = ''
    return
  }
  if (!confirm(`Use the rules from ${read.name}? ${REPLACE_RULES}`)) return
  const dataset = read.dataset ? adopt(read.dataset) : null
  const { startingLevels, traits, replaces } = read.settings
  setSettings(props.id, { startingLevels, traits, homebrew: dataset?.id ?? null, replaces })
  rulesError.value = ''
  const brew = dataset ? ` Its homebrew is in Homebrew as ${dataset.name}: add your creatures and the like there.` : ''
  const changed = read.changed ? ' The file was changed by hand: these are the rules it has now.' : ''
  rulesMessage.value = `This campaign has the rules from ${read.name} now.${brew}${changed}`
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
            <span v-if="campaign.lobbyCode && !isHosted" class="muted small">Last code: {{ campaign.lobbyCode }}</span>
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

          <h3>Traits</h3>
          <TraitRulesEditor :rules="campaign.settings.traits" @change="setTraitRules" />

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
          <p v-if="importError" class="small error">{{ importError }}</p>
          <fieldset v-if="homebrewKinds.length" class="keep-vanilla">
            <legend>Keep vanilla data</legend>
            <HelpButton title="Keep vanilla data">
              <p>
                On: the game's own come next to the ones in your dataset. Off: this campaign only has the ones in your
                dataset.
              </p>
              <p>Fists are always there: they're what you fight with without a weapon.</p>
            </HelpButton>
            <label v-for="k in homebrewKinds" :key="k.kind" class="inline">
              <input type="checkbox" :checked="!campaign.settings.replaces.includes(k.kind)" @change="setKeep(k.kind, $event)" />
              {{ k.label }}
            </label>
          </fieldset>

          <h3>Ruleset</h3>
          <p v-if="ruleset">
            <strong>{{ isStandard(ruleset.hash) ? 'The Standard rules' : 'Its own rules' }}</strong>
            <span class="muted small"> · {{ shortHash(ruleset.hash) }}</span>
          </p>
          <div class="row wrap">
            <button type="button" class="small" @click="useStandard">Use the Standard rules</button>
            <button type="button" class="small" @click="rulesInput?.click()">Load rules from a file</button>
            <input ref="rulesInput" type="file" accept=".json,application/json" hidden @change="onLoadRules" />
          </div>
          <p v-if="rulesMessage" class="small" role="status">{{ rulesMessage }}</p>
          <p v-if="rulesError" class="small error" role="alert">{{ rulesError }}</p>
        </div>

        <div class="panel stack">
          <div class="panel-head">
            <h2>Files</h2>
          </div>
          <ul class="export-list">
            <li v-for="e in EXPORTS" :key="e.kind">
              <button type="button" class="small" @click="exportFile(e.kind)">Download the {{ e.label.toLowerCase() }}</button>
              <span class="muted small">{{ e.help }}</span>
            </li>
          </ul>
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
            <textarea
              :value="campaign.description"
              rows="3"
              placeholder="For you and your players: what it's about"
              @change="describe"
            />
          </label>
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
