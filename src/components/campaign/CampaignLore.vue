<script setup lang="ts">
import { computed, ref } from 'vue'
import CampaignEncyclopedia from './CampaignEncyclopedia.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { LORE_KINDS, sharedLore, useCampaigns, type Campaign, type LoreEntry, type LoreKind } from '@/logic/campaign/campaigns'
import { newId } from '@/logic/character/character'

// A campaign's locations and other lore, for the GM. Each entry is the GM's alone until they show it to players:
// then players in the lobby read it in their encyclopedia. The secret part is never shown.

const props = defineProps<{ campaign: Campaign }>()

const { saveLore, removeLore } = useCampaigns()

/** The entry being written: a copy, saved with Save. */
const draft = ref<LoreEntry | null>(null)
/** What players see, instead of the list. */
const preview = ref(false)

const saved = computed(() => (draft.value ? props.campaign.lore.find((e) => e.id === draft.value?.id) : undefined))
const unsaved = computed(() => {
  if (!draft.value) return false
  if (!saved.value) return true
  const { updatedAt: _a, ...a } = draft.value
  const { updatedAt: _b, ...b } = saved.value
  return JSON.stringify(a) !== JSON.stringify(b)
})

const groups = computed(() =>
  LORE_KINDS.map(({ kind, plural }) => ({
    kind,
    plural,
    entries: props.campaign.lore.filter((e) => e.kind === kind).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.entries.length > 0),
)
const sharedCount = computed(() => props.campaign.lore.filter((e) => e.shared).length)

function kindLabel(kind: LoreKind): string {
  return LORE_KINDS.find((k) => k.kind === kind)?.label ?? 'Other'
}

/** The first line, for the list. */
function firstLine(text: string): string {
  return text.trim().split('\n')[0] ?? ''
}

function startNew(kind: LoreKind) {
  draft.value = { id: newId(), kind, name: '', text: '', secret: '', shared: false, updatedAt: '' }
}

function open(entry: LoreEntry) {
  draft.value = JSON.parse(JSON.stringify(entry)) as LoreEntry
}

function save() {
  if (!draft.value) return
  draft.value.name = draft.value.name.trim()
  saveLore(props.campaign.id, draft.value)
  draft.value = JSON.parse(JSON.stringify(props.campaign.lore.find((e) => e.id === draft.value?.id))) as LoreEntry
}

function close() {
  if (unsaved.value && !confirm('Leave without saving your changes?')) return
  draft.value = null
}

function deleteEntry() {
  if (!draft.value) return
  if (saved.value && !confirm(`Delete ${draft.value.name || 'this entry'}? This can't be undone.`)) return
  if (saved.value) removeLore(props.campaign.id, draft.value.id)
  draft.value = null
}
</script>

<template>
  <!-- Writing one entry -->
  <form v-if="draft" class="stack" @submit.prevent="save">
    <div class="row between wrap">
      <button type="button" @click="close">← Locations & lore</button>
      <span class="muted small">{{ unsaved ? 'Not saved' : 'Saved' }}</span>
    </div>

    <div class="panel stack">
      <div class="row wrap">
        <label class="grow">
          Name
          <input v-model="draft.name" maxlength="80" :placeholder="draft.kind === 'location' ? 'The Drowned Mill' : 'Name'" />
        </label>
        <label>
          Kind
          <select v-model="draft.kind">
            <option v-for="k in LORE_KINDS" :key="k.kind" :value="k.kind">{{ k.label }}</option>
          </select>
        </label>
      </div>
      <label class="inline share-toggle">
        <input v-model="draft.shared" type="checkbox" />
        Show players: it's in their encyclopedia while they're in the lobby
      </label>
      <label>
        What players can read
        <textarea
          v-model="draft.text"
          rows="9"
          placeholder="What it looks like, who lives there, what people say about it"
        />
      </label>
      <label>
        Secret: for you only
        <textarea v-model="draft.secret" rows="5" placeholder="What's really going on. Never shown to players." />
      </label>
    </div>

    <div class="row between wrap">
      <button type="submit" class="primary" :disabled="!draft.name.trim() || !unsaved">Save</button>
      <button type="button" class="danger" @click="deleteEntry">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>

  <!-- All entries -->
  <div v-else class="stack">
    <div class="panel stack">
      <div class="panel-head">
        <h2>Locations & lore</h2>
        <span class="muted small">{{ campaign.lore.length }} · {{ sharedCount }} shown to players</span>
      </div>
      <HelpButton title="Locations and lore">
        <p>
          Write about the places, people and history of your campaign. Each entry is yours alone until you tick "Show
          players": then players read it in their encyclopedia while they're in the lobby.
        </p>
        <p>The secret part of an entry is never shown to players.</p>
      </HelpButton>
      <div class="row wrap">
        <button class="primary" @click="startNew('location')">New location</button>
        <button @click="startNew('person')">New entry</button>
        <label class="inline small push-right">
          <input v-model="preview" type="checkbox" />
          What players see
        </label>
      </div>
    </div>

    <CampaignEncyclopedia
      v-if="preview"
      :entries="sharedLore(campaign)"
      empty-text="Nothing is shown to players yet."
    />

    <template v-else>
      <p v-if="campaign.lore.length === 0" class="muted">Nothing written yet.</p>
      <div v-for="group in groups" :key="group.kind" class="panel stack">
        <div class="panel-head">
          <h2>{{ group.plural }}</h2>
          <span class="muted small">{{ group.entries.length }}</span>
        </div>
        <ul class="character-list lore-list">
          <li v-for="entry in group.entries" :key="entry.id" class="copy-row">
            <button class="character-link" @click="open(entry)">
              <strong>
                {{ entry.name || 'Untitled' }}
                <span v-if="entry.shared" class="shared-tag">Shown to players</span>
              </strong>
              <span class="muted small lore-first-line">{{ firstLine(entry.text) || kindLabel(entry.kind) }}</span>
            </button>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
