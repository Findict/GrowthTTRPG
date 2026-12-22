<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import SaveButton, { saveProblem } from '@/components/shared/SaveButton.vue'
import NameChips from '@/components/shared/NameChips.vue'
import { ALL_PROFICIENCIES } from '@/data/proficiencies'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { newId } from '@/logic/character/character'
import { ARMORS } from '@/data/armors'
import { ITEMS } from '@/data/items'
import { labelIn } from '@/data/load'
import { FISTS, WEAPONS } from '@/data/weapons'
import {
  describeLink,
  foundItems,
  fullyExplored,
  linkName,
  newPlace,
  studyKey,
  type ExplorePlace,
  type PlaceItem,
} from '@/logic/downtime/downtime'

// Downtime: one place to explore, for the GM. What players read, the skills that help, the items to find at their
// points, and how far the party got: that's kept, so they can come back to it. An item can be one from the data (an
// item or weapon): one that can be studied, the party can study once they've found it.

const props = defineProps<{ campaign: Campaign; placeId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const { savePlace, removePlace } = useCampaigns()

const existing = props.placeId ? props.campaign.downtime.places.find((p) => p.id === props.placeId) : undefined
const draft = ref<ExplorePlace>(existing ? (JSON.parse(JSON.stringify(existing)) as ExplorePlace) : newPlace(newId()))

const saved = computed(() => props.campaign.downtime.places.find((p) => p.id === draft.value.id))
const unsaved = computed(() => !saved.value || JSON.stringify(saved.value) !== JSON.stringify(draft.value))

const locations = computed(() =>
  props.campaign.lore.filter((entry) => entry.kind === 'location').sort((a, b) => a.name.localeCompare(b.name)),
)
const SKILLS = ALL_PROFICIENCIES.map((p) => p.name)

const sortedItems = computed(() => [...draft.value.items].sort((a, b) => a.points - b.points))
const found = computed(() => foundItems(draft.value))
const done = computed(() => fullyExplored(draft.value))

function addItem() {
  const most = Math.max(0, ...draft.value.items.map((item) => item.points))
  draft.value.items.push({ id: newId(), name: '', points: most + 10, description: '', link: null })
}

/** What can be found: the items, weapons and armor in the data. Fists aren't something to find. */
const itemChoices = computed(() => [...ITEMS].sort((a, b) => a.name.localeCompare(b.name)))
const weaponChoices = computed(() =>
  WEAPONS.filter((card) => card.id !== FISTS).sort((a, b) => a.name.localeCompare(b.name)),
)
const armorChoices = computed(() => [...ARMORS].sort((a, b) => a.name.localeCompare(b.name)))
/** A linked item, weapon or armor that's no longer in the data. */
const isGone = (link: string) =>
  ![
    ...itemChoices.value.map((i) => studyKey('item', i.id)),
    ...weaponChoices.value.map((c) => studyKey('weapon', c.id)),
    ...armorChoices.value.map((a) => studyKey('armor', a.id)),
  ].includes(link)

/** Ties an item to one from the data: its name comes along, if the item has none of its own yet. */
function link(item: PlaceItem, event: Event) {
  const key = (event.target as HTMLSelectElement).value || null
  const before = item.link && linkName(item.link)
  item.link = key
  const name = key && linkName(key)
  if (name && (!item.name.trim() || item.name === before)) item.name = name
}

/** Everything's there again: also what was taken. */
function startOver() {
  draft.value.progress = 0
  draft.value.items = draft.value.items.map(({ takenBy: _takenBy, ...item }) => item)
}

function removeItem(id: string) {
  draft.value.items = draft.value.items.filter((item) => item.id !== id)
}

function save() {
  draft.value.name = draft.value.name.trim()
  draft.value.items = draft.value.items.map((item) => ({
    ...item,
    name: item.name.trim(),
    points: Math.max(0, Math.round(Number(item.points) || 0)),
  }))
  draft.value.progress = Math.max(0, Math.round(Number(draft.value.progress) || 0))
  savePlace(props.campaign.id, draft.value)
}

function close() {
  if (unsaved.value && !confirm('Leave without saving your changes?')) return
  emit('close')
}

function deletePlace() {
  if (saved.value) {
    if (!confirm(`Delete ${draft.value.name || 'this place'}, and the progress made there? This can't be undone.`)) return
    removePlace(props.campaign.id, draft.value.id)
  }
  emit('close')
}
</script>

<template>
  <form class="stack" @submit.prevent="save">
    <div class="row between wrap">
      <button type="button" @click="close">← Downtime</button>
      <span class="muted small">{{ unsaved ? 'Not saved' : 'Saved' }}</span>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>{{ draft.name || 'New place to explore' }}</h2>
      </div>
      <HelpButton title="Places to explore">
        <p>
          In downtime, players explore a place for a time unit at a time: they roll their energy dice and add the best
          of its skills they have. That's progress for the whole party. Each item is found once progress reaches its
          points; with all of them found, the place is fully explored. Whoever takes one has it in their inventory.
        </p>
        <p>Progress is kept, so the party can come back another time and go on where they left off.</p>
      </HelpButton>
      <div class="row wrap">
        <label class="grow">
          Name
          <input v-model="draft.name" maxlength="80" placeholder="Abandoned forest hut" />
        </label>
        <label class="grow">
          Location
          <select v-model="draft.locationId">
            <option :value="null">{{ locations.length ? 'No location' : 'No locations written yet' }}</option>
            <option v-for="entry in locations" :key="entry.id" :value="entry.id">{{ entry.name || 'Untitled' }}</option>
          </select>
        </label>
      </div>
      <label>
        What players read
        <textarea v-model="draft.description" rows="3" placeholder="What it looks like, what might be there" />
      </label>
      <NameChips v-model="draft.skills" :names="SKILLS" label="Skills that help" placeholder="Add a proficiency…" />
      <label>
        Only for you
        <textarea v-model="draft.secret" rows="2" placeholder="What's really there, what could go wrong" />
      </label>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Items to find</h2>
        <span class="muted small">{{ found.length }} of {{ draft.items.length }} found</span>
      </div>
      <p v-if="draft.items.length === 0" class="muted small">None yet.</p>
      <div v-for="item in sortedItems" :key="item.id" class="stack place-item" :class="{ found: item.points <= draft.progress }">
        <div class="row wrap">
          <label class="grow">
            Item
            <input v-model="item.name" maxlength="80" placeholder="Short bow" />
          </label>
          <label>
            Found at
            <input v-model.number="item.points" type="number" min="0" class="narrow" />
          </label>
          <button type="button" class="small" :aria-label="`Take ${item.name || 'this item'} off`" @click="removeItem(item.id)">
            ✕
          </button>
        </div>
        <label>
          What it is
          <select :value="item.link ?? ''" @change="link(item, $event)">
            <option value="">Just this name and text</option>
            <optgroup label="Items">
              <option v-for="thing in itemChoices" :key="thing.id" :value="studyKey('item', thing.id)">
                {{ labelIn(thing, ITEMS) }}{{ thing.study ? ' (can be studied)' : '' }}
              </option>
            </optgroup>
            <optgroup label="Weapons and shields">
              <option v-for="card in weaponChoices" :key="card.id" :value="studyKey('weapon', card.id)">
                {{ labelIn(card, WEAPONS) }}{{ card.study ? ' (can be studied)' : '' }}
              </option>
            </optgroup>
            <optgroup label="Armor">
              <option v-for="armor in armorChoices" :key="armor.id" :value="studyKey('armor', armor.id)">
                {{ labelIn(armor, ARMORS) }}
              </option>
            </optgroup>
            <option v-if="item.link && isGone(item.link)" :value="item.link">{{ describeLink(item.link) }}</option>
          </select>
        </label>
        <input v-model="item.description" maxlength="300" placeholder="What players read when they find it (optional)" />
        <p v-if="item.takenBy" class="muted small">{{ item.takenBy }} has it</p>
      </div>
      <div class="row">
        <button type="button" @click="addItem">Add an item</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Progress</h2>
        <span class="muted small">{{ done ? 'Fully explored' : `${draft.progress} points` }}</span>
      </div>
      <div class="row wrap">
        <label>
          Points so far
          <input v-model.number="draft.progress" type="number" min="0" class="narrow" />
        </label>
        <button type="button" :disabled="draft.progress === 0" @click="startOver">Start over</button>
      </div>
    </div>

    <div class="row between wrap">
      <SaveButton :why="saveProblem(draft.name, unsaved)" />
      <button type="button" class="danger" @click="deletePlace">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>
</template>
