<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import HomebrewEntryForm from './HomebrewEntryForm.vue'
import { describeWeight } from '@/data/items'
import { describeAmounts } from '@/data/load'
import { describeDice } from '@/logic/character/dice'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { download, fileNameFor } from '@/logic/shared/files'
import {
  crossProblems,
  describeImported,
  GAME_FILES,
  gameFileWith,
  HOMEBREW_KINDS,
  homebrewFile,
  readHomebrew,
  readImport,
  sameEntry,
  useHomebrew,
  type HomebrewKind,
  type ImportedData,
  type RawEntry,
} from '@/logic/homebrew/homebrew'
import ImportChoice from './ImportChoice.vue'
import type { DieSize } from '@/types'

// One homebrew dataset: its weapons and shields, spells, traits, backgrounds, items, creatures and enemy personalities,
// each checked like the game's own. Entries are made or changed in a form (or as JSON), copied from the game's to
// change them, or imported from a file. For each kind, they go on top of the game's, or are used instead.

const props = defineProps<{ id: string; backLabel: string; startTab?: HomebrewKind }>()
const emit = defineEmits<{ back: [] }>()

const { find, change, saveEntry, removeEntry, setReplaces, importInto } = useHomebrew()
const { campaigns } = useCampaigns()

const dataset = computed(() => find(props.id))
const read = computed(() => (dataset.value ? readHomebrew(dataset.value) : null))
/** Mistakes in entries, and things creatures name that aren't there. */
const problems = computed(() =>
  dataset.value && read.value ? [...read.value.problems, ...crossProblems(dataset.value, read.value)] : [],
)
const usedBy = computed(() => campaigns.value.filter((campaign) => campaign.settings.homebrew === props.id))

const tab = ref<HomebrewKind>(props.startTab ?? 'weapons')
const kindInfo = computed(() => HOMEBREW_KINDS.find((k) => k.kind === tab.value)!)

/** The entry being edited, or a new one (null). `original`: the one it replaces when saved. */
const editing = ref<{ entry: RawEntry | null; original?: RawEntry } | null>(null)

function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) change(props.id, (d) => (d.name = name))
}

function describe(event: Event) {
  change(props.id, (d) => (d.description = (event.target as HTMLTextAreaElement).value.trim()))
}

/** Whether the kind shown is used instead of the game's. */
const replacing = computed(() => dataset.value?.replaces.includes(tab.value) ?? false)

/** "Items and spells": the kinds used instead of the game's. */
const replacedKinds = computed(() =>
  HOMEBREW_KINDS.filter(({ kind }) => dataset.value?.replaces.includes(kind)).map(({ label }) => label.toLowerCase()),
)

// ---------- The entries of the kind shown ----------

const entries = computed(() => dataset.value?.[tab.value] ?? [])

/** Whether the app uses it: one with a mistake that leaves it out doesn't count. */
function isUsed(entry: RawEntry): boolean {
  const list = (read.value?.[tab.value] ?? []) as unknown as RawEntry[]
  return list.some((item) => sameEntry(tab.value, item, entry))
}

/** Takes the place of one of the game's own. */
const replacesOne = (entry: RawEntry) => GAME_FILES[tab.value].some((game) => sameEntry(tab.value, game, entry))

/** One line about an entry: "Common · +3 Strength", "Swords · 1 hand · 6 actions". */
function summary(entry: RawEntry): string {
  const amounts = (value: unknown) =>
    typeof value === 'object' && value !== null ? describeAmounts(value as Record<string, number>) : ''
  switch (tab.value) {
    case 'weapons': {
      const actions = Array.isArray(entry.actions) ? entry.actions : []
      const hidden = actions.filter((action) => typeof action === 'object' && action !== null && (action as RawEntry).hidden === true)
      return [
        entry.kind,
        entry.proficiency,
        `${entry.hands} ${entry.hands === 1 ? 'hand' : 'hands'}`,
        `${actions.length} ${actions.length === 1 ? 'action' : 'actions'}`,
        hidden.length ? `${hidden.length} hidden until studied` : entry.study ? 'can be studied' : '',
        entry.start === false ? 'only in play' : '',
      ].filter(Boolean).join(' · ')
    }
    case 'spells':
      return [entry.group, amounts(entry.needs) && `needs ${amounts(entry.needs)}`, entry.start === false ? 'only in play' : '']
        .filter(Boolean)
        .join(' · ')
    case 'traits': {
      // An older file's curse was a rarity of its own: it reads as a Common curse.
      const curse = entry.rarity === 'curse' || (Array.isArray(entry.flags) && entry.flags.includes('curse'))
      const rarity = entry.rarity === 'curse' ? 'common' : entry.rarity
      return [curse ? `${rarity} curse` : rarity, entry.effects].filter(Boolean).join(' · ')
    }
    case 'backgrounds':
      return [entry.kind, amounts(entry.mods)].filter(Boolean).join(' · ')
    case 'creatures': {
      const dice = Array.isArray(entry.dice) ? describeDice(entry.dice as DieSize[]) : ''
      const count = Array.isArray(entry.personalities) ? entry.personalities.length : 0
      const draws = count ? `draws from ${count} ${count === 1 ? 'personality' : 'personalities'}` : 'draws from all'
      return [`Health ${entry.health}`, dice, entry.weapon ?? 'no weapon', draws].filter(Boolean).join(' · ')
    }
    case 'items': {
      const study = typeof entry.study === 'object' && entry.study !== null ? (entry.study as RawEntry) : null
      return [
        typeof entry.weight === 'number' ? describeWeight(entry.weight) : '',
        study ? `study: ${String(study.check)} check` : '',
      ].filter(Boolean).join(' · ')
    }
    case 'personalities':
      return typeof entry.description === 'string' ? entry.description : ''
  }
}

function onSave(entry: RawEntry) {
  saveEntry(props.id, tab.value, entry, editing.value?.original)
  editing.value = null
}

function onRemove(entry: RawEntry) {
  if (!confirm(`Take ${String(entry.name)} out of ${dataset.value?.name}?`)) return
  removeEntry(props.id, tab.value, entry)
}

/** The game's own entries of this kind, to start from. */
const gameEntries = computed(() => GAME_FILES[tab.value])

function copyFromGame(event: Event) {
  const select = event.target as HTMLSelectElement
  const game = gameEntries.value[Number(select.value)]
  select.value = ''
  if (game) editing.value = { entry: JSON.parse(JSON.stringify(game)) as RawEntry }
}

// ---------- Importing into this dataset ----------

const fileInput = ref<HTMLInputElement | null>(null)
const importNote = ref<{ text: string; error: boolean } | null>(null)

/** A file read, waiting for the GM to say whether it goes on top of the game's data or instead of it. */
const pending = ref<{ fileName: string; imported: ImportedData } | null>(null)

/** A dataset file (all its entries), or one of the game's files (e.g. traits.json). */
async function onImport(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const imported = readImport(await file.text())
  if ('error' in imported) {
    importNote.value = { text: imported.error, error: true }
    return
  }
  importNote.value = null
  pending.value = { fileName: file.name, imported }
}

/** Each entry in place of one with the same name here, or added. */
function finishImport(replace: boolean) {
  if (!pending.value) return
  const { fileName, imported } = pending.value
  importInto(props.id, imported, replace)
  if ('kind' in imported) tab.value = imported.kind
  const how = replace ? "instead of the game's" : "on top of the game's"
  importNote.value = { text: `Imported from ${fileName}: ${describeImported(imported)}, ${how}.`, error: false }
  pending.value = null
}

// ---------- Exporting ----------

function downloadDataset() {
  if (dataset.value) download(`${fileNameFor(dataset.value.name)}.json`, homebrewFile(dataset.value))
}

async function downloadGameFile(kind: HomebrewKind, file: string) {
  if (dataset.value) download(file, await gameFileWith(dataset.value, kind))
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← {{ backLabel }}</button>
    </div>

    <p v-if="!dataset" class="muted">This dataset doesn't exist any more.</p>
    <template v-else>
      <h1>{{ dataset.name }}</h1>

      <div class="panel stack">
        <div class="panel-head">
          <h2>About</h2>
          <span v-if="usedBy.length" class="muted small">Used by {{ usedBy.map((c) => c.name).join(', ') }}</span>
        </div>
        <HelpButton title="Homebrew">
          <p>
            A dataset holds your own weapons and shields, spells, traits and backgrounds, items, and creatures and
            enemy personalities for encounters. A campaign that uses it sends it to the players, and the characters made for
            that campaign use it. Creatures and personalities stay with you: players don't get them.
          </p>
          <p>
            Each entry is checked like the game's own data. One with a mistake is left out, and the mistake is listed.
          </p>
          <p>
            To change one of the game's own, copy it here and change it: an entry with the same name takes its place.
          </p>
        </HelpButton>
        <label>
          Name
          <input :value="dataset.name" maxlength="80" @change="rename" />
        </label>
        <label>
          Description
          <textarea :value="dataset.description" rows="2" @change="describe" />
        </label>
        <p class="muted small">
          {{
            replacedKinds.length
              ? `Used instead of the game's: ${replacedKinds.join(', ')}. The rest go on top of the game's.`
              : "All go on top of the game's own: an entry with the same name as one of the game's takes its place."
          }}
          Change it for each kind under its tab.
        </p>
      </div>

      <div v-if="problems.length" class="panel data-problems" role="alert">
        <h2>Mistakes</h2>
        <ul class="small">
          <li v-for="problem in problems" :key="problem">{{ problem }}</li>
        </ul>
      </div>

      <nav class="tabs" role="tablist" aria-label="Kind">
        <button
          v-for="k in HOMEBREW_KINDS"
          :key="k.kind"
          role="tab"
          :aria-selected="tab === k.kind"
          :class="{ active: tab === k.kind }"
          @click="(tab = k.kind), (editing = null)"
        >
          {{ k.label }}<span class="tab-count">{{ dataset[k.kind].length }}</span>
        </button>
      </nav>

      <HomebrewEntryForm
        v-if="editing"
        :key="`${tab}/${String(editing.entry?.name ?? '')}`"
        :kind="tab"
        :entry="editing.entry"
        :dataset="dataset"
        @save="onSave"
        @cancel="editing = null"
      />

      <div v-else class="panel stack" role="tabpanel">
        <div class="row wrap">
          <button type="button" class="primary" @click="editing = { entry: null }">New {{ kindInfo.one }}</button>
          <select value="" :aria-label="`Copy one of the game's ${kindInfo.label.toLowerCase()}`" @change="copyFromGame">
            <option value="">Copy one of the game's…</option>
            <option v-for="(game, n) in gameEntries" :key="n" :value="n">
              {{ game.name }}{{ tab === 'backgrounds' ? ` (${game.kind})` : '' }}
            </option>
          </select>
        </div>
        <label class="inline">
          <input type="checkbox" :checked="replacing" @change="setReplaces(id, tab, ($event.target as HTMLInputElement).checked)" />
          Use these instead of the game's {{ kindInfo.label.toLowerCase() }}
        </label>
        <p class="muted small">
          {{
            replacing
              ? `Only this dataset's ${kindInfo.label.toLowerCase()} are used, while it has any: the game's are left out.${tab === 'weapons' ? ' Fists are always there.' : ''}`
              : `These go on top of the game's ${kindInfo.label.toLowerCase()}: one with the same name as one of the game's takes its place.`
          }}
        </p>
        <p v-if="entries.length === 0" class="muted">No {{ kindInfo.label.toLowerCase() }} in this dataset yet.</p>
        <ul class="homebrew-entries">
          <li v-for="entry in entries" :key="`${String(entry.name)}/${String(entry.kind ?? '')}`">
            <div class="grow">
              <strong>{{ entry.name }}</strong>
              <span v-if="!isUsed(entry)" class="shared-tag left-out">Left out: see Mistakes</span>
              <span v-else-if="replacesOne(entry)" class="shared-tag">Replaces the game's</span>
              <span class="muted small homebrew-summary">{{ summary(entry) }}</span>
            </div>
            <div class="row">
              <button type="button" class="small" @click="editing = { entry, original: entry }">Edit</button>
              <button type="button" class="small" @click="onRemove(entry)">Delete</button>
            </div>
          </li>
        </ul>
      </div>

      <div class="panel stack">
        <div class="panel-head">
          <h2>Import and export</h2>
        </div>
        <div class="row wrap">
          <button type="button" @click="fileInput?.click()">Import a file into this dataset</button>
          <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onImport" />
          <button type="button" @click="downloadDataset">Download the dataset</button>
        </div>
        <ImportChoice
          v-if="pending"
          :file-name="pending.fileName"
          :imported="pending.imported"
          @choose="finishImport"
          @cancel="pending = null"
        />
        <p v-if="importNote" class="small" :class="{ error: importNote.error }">{{ importNote.text }}</p>
        <p class="muted small">
          Import a dataset, or one of the game's files like traits.json: each entry takes the place of one with the
          same name here, or is added. You choose whether they go on top of the game's, or instead of it.
        </p>
        <h3>As the game's own files</h3>
        <p class="muted small">
          The game's data with this dataset on top, written like the files in <code>src/data/json</code>. Put one
          there to make the change part of the game.
        </p>
        <div class="row wrap">
          <button v-for="k in HOMEBREW_KINDS" :key="k.kind" type="button" class="small" @click="downloadGameFile(k.kind, k.file)">
            {{ k.file }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
