<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { describeTime } from '@/logic/shared/time'
import { download, fileNameFor } from '@/logic/shared/files'
import ImportChoice from './ImportChoice.vue'
import { HOMEBREW_KINDS, homebrewFile, readImport, useHomebrew, type Homebrew, type ImportedData } from '@/logic/homebrew/homebrew'

// The GM's homebrew datasets: make one, import one, export one. Each is opened in the editor.

const emit = defineEmits<{ open: [id: string]; back: [] }>()

const { datasets, create, remove, importAsDataset } = useHomebrew()
const { campaigns, setSettings } = useCampaigns()

/** Most recently changed first. */
const sorted = computed(() => [...datasets.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

/** "3 weapons and shields, 2 traits" */
function contents(dataset: Homebrew): string {
  const parts = HOMEBREW_KINDS.filter(({ kind }) => dataset[kind].length > 0).map(
    ({ kind, label }) => `${dataset[kind].length} ${label.toLowerCase()}`,
  )
  return parts.length ? parts.join(', ') : 'Empty'
}

const usedBy = (id: string) => campaigns.value.filter((campaign) => campaign.settings.homebrew === id)

// A new one: empty, or a copy of all the game's data.
const newName = ref('')
const fromGame = ref(false)

function make() {
  const name = newName.value.trim()
  if (!name) return
  const dataset = create(name, fromGame.value)
  newName.value = ''
  fromGame.value = false
  emit('open', dataset.id)
}

// Importing a file as a new dataset: once the GM says whether it goes on top of the game's data or instead of it.
const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const pending = ref<{ fileName: string; imported: ImportedData } | null>(null)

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
  pending.value = { fileName: file.name, imported }
}

function finishImport(replace: boolean) {
  if (!pending.value) return
  const dataset = importAsDataset(pending.value.imported, pending.value.fileName, replace)
  pending.value = null
  emit('open', dataset.id)
}

function onRemove(dataset: Homebrew) {
  const users = usedBy(dataset.id)
  const using = users.length ? ` ${users.map((c) => c.name).join(', ')} will use the game's own data again.` : ''
  if (!confirm(`Delete ${dataset.name}?${using} This can't be undone: download it first to keep a copy.`)) return
  for (const campaign of users) setSettings(campaign.id, { homebrew: null })
  remove(dataset.id)
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Game master</button>
    </div>
    <h1>Homebrew</h1>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Your datasets</h2>
        <span class="muted small">{{ datasets.length }}</span>
      </div>
      <HelpButton title="Homebrew">
        <p>
          A dataset is your own weapons and shields, spells, traits, backgrounds, items, creatures and enemy personalities,
          all in one JSON file. Pick one for a campaign in its settings: players get it with the campaign, and their
          characters for it use it. The creatures and personalities are for the campaign's encounters, and stay with
          you.
        </p>
        <p>
          You can also use it to change the game's own data: start from a copy of it, change what you like, and
          download the changed files for <code>src/data/json</code>.
        </p>
      </HelpButton>
      <p v-if="datasets.length === 0" class="muted">No homebrew yet.</p>
      <ul class="homebrew-entries">
        <li v-for="dataset in sorted" :key="dataset.id">
          <button class="character-link grow" @click="emit('open', dataset.id)">
            <strong>{{ dataset.name }}</strong>
            <span v-if="dataset.description" class="muted small campaign-blurb">{{ dataset.description }}</span>
            <span class="muted small">
              {{ contents(dataset) }} · changed {{ describeTime(dataset.updatedAt) }}
              <template v-if="usedBy(dataset.id).length">
                · used by {{ usedBy(dataset.id).map((c) => c.name).join(', ') }}
              </template>
            </span>
          </button>
          <div class="row">
            <button
              type="button"
              class="small"
              @click="download(`${fileNameFor(dataset.name)}.json`, homebrewFile(dataset))"
            >
              Download
            </button>
            <button type="button" class="small" @click="onRemove(dataset)">Delete</button>
          </div>
        </li>
      </ul>
    </div>

    <form class="panel stack" @submit.prevent="make">
      <div class="panel-head">
        <h2>New dataset</h2>
      </div>
      <label>
        Name
        <input v-model="newName" maxlength="80" placeholder="Sea raiders" />
      </label>
      <label class="inline">
        <input v-model="fromGame" type="checkbox" />
        Start from a copy of all the game's data
      </label>
      <div class="row wrap">
        <button type="submit" class="primary" :disabled="!newName.trim()">Make dataset</button>
        <button type="button" @click="fileInput?.click()">Import a file</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onImport" />
      </div>
      <ImportChoice
        v-if="pending"
        :file-name="pending.fileName"
        :imported="pending.imported"
        @choose="finishImport"
        @cancel="pending = null"
      />
      <p v-if="importError" class="small error">{{ importError }}</p>
      <p class="muted small">Import a dataset, or one of the game's files like traits.json.</p>
    </form>
  </section>
</template>
