<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { headingId } from '@/logic/rules/markdown'
import { folderNote, HOME, noteAt, renderNote, searchNotes, type RulesNote } from '@/logic/rules/rulesDocs'

// The rules, to read in the app: the notes from Documentation/Rules, with their links. It starts at the Overview.

const props = defineProps<{ path: string; heading?: string | null; backLabel: string }>()
const emit = defineEmits<{ open: [path: string, heading: string | null]; back: []; close: [] }>()

const note = computed<RulesNote | undefined>(() => noteAt(props.path) ?? noteAt(HOME))
const html = computed(() => (note.value ? renderNote(note.value) : ''))

/** Rules › Combat › Attacking: each folder, linked to its own note where it has one. */
const crumbs = computed(() => {
  const folders = note.value?.folders ?? []
  return folders.map((name, n) => ({ name, note: folderNote(folders.slice(0, n + 1)) }))
})

// ---------- Searching ----------

const query = ref('')
const results = computed(() => searchNotes(query.value))

function openResult(path: string) {
  query.value = ''
  emit('open', path, null)
}

// ---------- Links and headings ----------

/** A link to another note opens it here; one to a heading in this note scrolls to it. */
function onClick(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest('a.rules-link') as HTMLAnchorElement | null
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  const path = link.dataset.note ?? HOME
  const heading = link.dataset.heading ?? null
  if (path === note.value?.path && heading) scrollTo(heading)
  else emit('open', path, heading)
}

function scrollTo(heading: string | null | undefined) {
  if (!heading) {
    window.scrollTo({ top: 0 })
    return
  }
  document.getElementById(headingId(heading))?.scrollIntoView({ block: 'start' })
}

// A new note: to its heading, or the top.
watch(
  () => [props.path, props.heading],
  () => void nextTick(() => scrollTo(props.heading)),
  { immediate: true },
)
</script>

<template>
  <section class="stack rules-view">
    <div class="row between wrap">
      <button @click="emit('back')">← {{ backLabel }}</button>
      <label class="rules-search">
        <span class="visually-hidden">Search the rules</span>
        <input v-model="query" type="search" placeholder="Search the rules" />
      </label>
    </div>

    <div v-if="query.trim()" class="panel stack">
      <div class="panel-head">
        <h2>Search</h2>
        <span class="muted small">{{ results.length }} {{ results.length === 1 ? 'note' : 'notes' }}</span>
      </div>
      <p v-if="results.length === 0" class="muted">Nothing found.</p>
      <ul class="rules-results">
        <li v-for="result in results" :key="result.note.path">
          <button type="button" class="character-link" @click="openResult(result.note.path)">
            <strong>{{ result.note.title }}</strong>
            <span class="muted small">{{ result.note.folders.join(' › ') || 'Rules' }}</span>
            <span class="small">{{ result.snippet }}</span>
          </button>
        </li>
      </ul>
    </div>

    <article v-else-if="note" class="panel rules-note">
      <nav class="rules-crumbs small" aria-label="Where in the rules">
        <button v-if="note.path !== HOME" type="button" class="link-button" @click="emit('open', HOME, null)">Rules</button>
        <template v-for="crumb in crumbs" :key="crumb.name">
          <span aria-hidden="true">›</span>
          <button
            v-if="crumb.note && crumb.note.path !== note.path"
            type="button"
            class="link-button"
            @click="emit('open', crumb.note.path, null)"
          >
            {{ crumb.name }}
          </button>
          <span v-else>{{ crumb.name }}</span>
        </template>
      </nav>
      <h1>{{ note.path === HOME ? 'Rules' : note.title }}</h1>
      <!-- Made by logic/rules/markdown: everything from the notes is escaped. -->
      <div class="rules-body" @click="onClick" v-html="html" />
    </article>

    <div class="row">
      <button type="button" class="link-button small" @click="emit('close')">Close the rules</button>
    </div>
  </section>
</template>
