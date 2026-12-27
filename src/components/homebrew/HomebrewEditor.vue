<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import HomebrewEntryForm from './HomebrewEntryForm.vue'
import { newId } from '@/data/ids'
import { armorLabel, usualPoints } from '@/data/armors'
import { describeWeight } from '@/data/items'
import { describeAmounts, isVanilla } from '@/data/load'
import { diceCost } from '@/data/rules'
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
  nameOf,
  readHomebrew,
  readImport,
  sameEntry,
  useHomebrew,
  type HomebrewKind,
  type RawEntry,
} from '@/logic/homebrew/homebrew'
import type { ArmorType, DieSize } from '@/types'

// One homebrew dataset: its weapons and shields, armor, spells, traits, backgrounds, items, creatures and enemy personalities,
// each checked like the game's own. Entries are made or changed in a form (or as JSON), copied from the game's or from
// each other to change them, or imported from a file. Whether they come next to the game's or are used instead is up to
// each campaign that uses it (CampaignView).

const props = defineProps<{ id: string; backLabel: string; startTab?: HomebrewKind }>()
const emit = defineEmits<{ back: [] }>()

const { find, change, saveEntry, removeEntry, importInto } = useHomebrew()
const { campaigns } = useCampaigns()

const dataset = computed(() => find(props.id))
const read = computed(() => (dataset.value ? readHomebrew(dataset.value) : null))
/** Mistakes in entries, and things creatures have that aren't there. */
const problems = computed(() =>
  dataset.value && read.value ? [...read.value.problems, ...crossProblems(dataset.value, read.value)] : [],
)
const usedBy = computed(() => campaigns.value.filter((campaign) => campaign.settings.homebrew === props.id))

const tab = ref<HomebrewKind>(props.startTab ?? 'weapons')
const kindInfo = computed(() => HOMEBREW_KINDS.find((k) => k.kind === tab.value)!)

/**
 * The entry being edited, or a new one (null). `original`: the one it replaces when saved. `copyOf`: the name of the
 * one it was copied from.
 */
const editing = ref<{ entry: RawEntry | null; original?: RawEntry; copyOf?: string } | null>(null)

function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) change(props.id, (d) => (d.name = name))
}

function describe(event: Event) {
  change(props.id, (d) => (d.description = (event.target as HTMLTextAreaElement).value.trim()))
}

// ---------- The entries of the kind shown ----------

const entries = computed(() => dataset.value?.[tab.value] ?? [])

/** Whether the app uses it: one with a mistake that leaves it out doesn't count. */
function isUsed(entry: RawEntry): boolean {
  const list = (read.value?.[tab.value] ?? []) as unknown as RawEntry[]
  return list.some((item) => sameEntry(item, entry))
}

/** "comes with 20 × Arrow" */
function comesWith(bundle: unknown): string {
  if (typeof bundle !== 'object' || bundle === null) return ''
  const items = Object.entries(bundle).map(([id, count]) => `${Number(count) > 1 ? `${count} × ` : ''}${nameOf('items', id)}`)
  return items.length ? `comes with ${items.join(', ')}` : ''
}

/** One line about an entry: "Common · +3 Strength", "Swords · 1 hand · 6 actions". */
function summary(entry: RawEntry): string {
  const amounts = (value: unknown) =>
    typeof value === 'object' && value !== null ? describeAmounts(value as Record<string, number>) : ''
  const weight = typeof entry.weight === 'number' && entry.weight > 0 ? describeWeight(entry.weight).toLowerCase() : ''
  switch (tab.value) {
    case 'weapons': {
      const actions = Array.isArray(entry.actions) ? entry.actions : []
      const hidden = actions.filter((action) => typeof action === 'object' && action !== null && (action as RawEntry).hidden === true)
      return [
        entry.kind,
        entry.proficiency,
        `${entry.hands} ${entry.hands === 1 ? 'hand' : 'hands'}`,
        weight,
        `${actions.length} ${actions.length === 1 ? 'action' : 'actions'}`,
        comesWith(entry.bundle),
        hidden.length ? `${hidden.length} hidden until studied` : entry.study ? 'can be studied' : '',
        entry.start === false ? 'only in play' : '',
      ].filter(Boolean).join(' · ')
    }
    case 'armors':
      return [
        armorLabel(entry.type as ArmorType),
        `stops ${entry.points ?? usualPoints(String(entry.id), entry.type as ArmorType)}`,
        weight,
        entry.start === false ? 'only in play' : '',
      ].filter(Boolean).join(' · ')
    case 'spells': {
      const save = typeof entry.save === 'object' && entry.save !== null ? (entry.save as RawEntry) : null
      return [
        entry.group,
        amounts(entry.needs) && `needs ${amounts(entry.needs)}`,
        entry.damage ? `damage ${entry.damage}` : '',
        save ? `${save.stat} save` : '',
        entry.start === false ? 'only in play' : '',
      ].filter(Boolean).join(' · ')
    }
    case 'traits': {
      // An older file's curse was a rarity of its own: it reads as a Common curse.
      const curse = entry.rarity === 'curse' || (Array.isArray(entry.flags) && entry.flags.includes('curse'))
      const rarity = entry.rarity === 'curse' ? 'common' : entry.rarity
      return [curse ? `${rarity} curse` : rarity, entry.effects].filter(Boolean).join(' · ')
    }
    case 'backgrounds':
      return [entry.kind, amounts(entry.mods)].filter(Boolean).join(' · ')
    case 'creatures': {
      const dice = Array.isArray(entry.dice)
        ? `level ${diceCost(entry.dice as DieSize[])}: ${describeDice(entry.dice as DieSize[])}`
        : ''
      const count = Array.isArray(entry.personalities) ? entry.personalities.length : 0
      const draws = count ? `draws from ${count} ${count === 1 ? 'personality' : 'personalities'}` : 'draws from all'
      const weapon = entry.weapon ? nameOf('weapons', String(entry.weapon)) : 'no weapon'
      return [`Health ${entry.health}`, dice, weapon, draws].filter(Boolean).join(' · ')
    }
    case 'items': {
      const study = typeof entry.study === 'object' && entry.study !== null ? (entry.study as RawEntry) : null
      return [
        weight,
        entry.medicine ? `one Medicine check ${String(entry.medicine)} easier` : '',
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

/** A new entry starting as a copy of another one, with an id of its own. It keeps the name if that's free in this dataset. */
function startCopy(source: RawEntry) {
  const name = String(source.name ?? '')
  const copy: RawEntry = { ...(JSON.parse(JSON.stringify(source)) as RawEntry), id: newId() }
  for (let n = 1; entries.value.some((entry) => entry.name === copy.name && entry.kind === copy.kind); n++) {
    copy.name = `${name} (copy${n > 1 ? ` ${n}` : ''})`
  }
  editing.value = { entry: copy, copyOf: name }
}

function copyFromGame(event: Event) {
  const select = event.target as HTMLSelectElement
  const game = gameEntries.value[Number(select.value)]
  select.value = ''
  if (game) startCopy(game)
}

// ---------- Importing into this dataset ----------

const fileInput = ref<HTMLInputElement | null>(null)
const importNote = ref<{ text: string; error: boolean } | null>(null)

/** A dataset file (all its entries), or one of the game's files (e.g. traits.json): each in place of the same one here, or added. */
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
  importInto(props.id, imported)
  if ('kind' in imported) tab.value = imported.kind
  importNote.value = { text: `Imported from ${file.name}: ${describeImported(imported)}.`, error: false }
}

// ---------- Exporting ----------

function downloadDataset() {
  if (dataset.value) download(`${fileNameFor(dataset.value.name)}.json`, homebrewFile(dataset.value))
}

/** Whether the game's files are downloaded with the game's own entries in them too. */
const keepVanilla = ref(true)

async function downloadGameFile(kind: HomebrewKind, file: string) {
  if (dataset.value) download(file, await gameFileWith(dataset.value, kind, !keepVanilla.value))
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
            A dataset holds your own weapons, shields and armor, spells, traits and backgrounds, items, and creatures and
            enemy personalities for encounters. A campaign that uses it sends it to the players, and the characters made for
            that campaign use it. Creatures and personalities stay with you: players don't get them.
          </p>
          <p>
            Each entry is checked like the game's own data. One with a mistake is left out, and the mistake is listed.
          </p>
          <p>
            In a campaign, these come next to the game's own. Its settings can leave the game's out:
            <strong>Keep vanilla data</strong>.
          </p>
          <p>
            A copy of one of the game's is an entry of its own. To change the game's own instead, start a dataset from a
            copy of all its data: what you change there takes the place of the original.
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
      </div>

      <div v-if="problems.length" class="panel data-problems" role="alert">
        <h2>Mistakes</h2>
        <ul class="small">
          <li v-for="problem in problems" :key="problem">{{ problem }}</li>
        </ul>
      </div>

      <nav class="tabs kind-tabs" role="tablist" aria-label="Kind">
        <button
          v-for="k in HOMEBREW_KINDS"
          :key="k.kind"
          role="tab"
          :aria-selected="tab === k.kind"
          :class="{ active: tab === k.kind }"
          @click="(tab = k.kind), (editing = null)"
        >
          <span class="tab-icon" aria-hidden="true">{{ k.icon }}</span>{{ k.label }}<span class="tab-count">{{ dataset[k.kind].length }}</span>
        </button>
      </nav>

      <HomebrewEntryForm
        v-if="editing"
        :key="`${tab}/${String(editing.entry?.id ?? '')}`"
        :kind="tab"
        :entry="editing.entry"
        :original="editing.original"
        :copy-of="editing.copyOf"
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
        <p v-if="entries.length === 0" class="muted">No {{ kindInfo.label.toLowerCase() }} in this dataset yet.</p>
        <ul class="homebrew-entries">
          <li v-for="entry in entries" :key="String(entry.id)">
            <div class="grow">
              <strong>{{ entry.name }}</strong>
              <span v-if="!isUsed(entry)" class="shared-tag left-out">Left out: see Mistakes</span>
              <span v-else-if="isVanilla(String(entry.id))" class="shared-tag">Vanilla override</span>
              <span class="muted small homebrew-summary">{{ summary(entry) }}</span>
            </div>
            <div class="row">
              <button type="button" class="small" @click="editing = { entry, original: entry }">Edit</button>
              <button type="button" class="small" @click="startCopy(entry)">Copy</button>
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
        <p v-if="importNote" class="small" :class="{ error: importNote.error }">{{ importNote.text }}</p>
        <h3>As the game's own files</h3>
        <label class="inline">
          <input v-model="keepVanilla" type="checkbox" />
          Keep vanilla data
        </label>
        <div class="row wrap">
          <button v-for="k in HOMEBREW_KINDS" :key="k.kind" type="button" class="small" @click="downloadGameFile(k.kind, k.file)">
            {{ k.file }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
