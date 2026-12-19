<script setup lang="ts">
import { computed, ref } from 'vue'
import { LORE_KINDS, type SharedLore } from '@/logic/campaign/campaigns'

// A campaign's encyclopedia: the lore the GM shows players, by kind. Players read it in the lobby; the GM can
// preview it.

const props = defineProps<{ entries: SharedLore[]; emptyText?: string }>()

const search = ref('')

const groups = computed(() => {
  const words = search.value.trim().toLowerCase()
  const matches = (entry: SharedLore) =>
    !words || entry.name.toLowerCase().includes(words) || entry.text.toLowerCase().includes(words)
  return LORE_KINDS.map(({ kind, plural }) => ({
    kind,
    plural,
    entries: props.entries
      .filter((entry) => entry.kind === kind && matches(entry))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.entries.length > 0)
})
</script>

<template>
  <div class="stack encyclopedia">
    <p v-if="entries.length === 0" class="muted">
      {{ emptyText ?? "Your GM hasn't shown you anything yet. What they share shows up here." }}
    </p>
    <template v-else>
      <input v-if="entries.length > 6" v-model="search" type="search" placeholder="Search" aria-label="Search the encyclopedia" />
      <p v-if="groups.length === 0" class="muted">Nothing matches.</p>
      <div v-for="group in groups" :key="group.kind" class="panel stack">
        <div class="panel-head">
          <h2>{{ group.plural }}</h2>
          <span class="muted small">{{ group.entries.length }}</span>
        </div>
        <details v-for="entry in group.entries" :key="entry.id" class="lore-entry" :open="group.entries.length === 1">
          <summary>{{ entry.name || 'Untitled' }}</summary>
          <p class="lore-text">{{ entry.text || 'Nothing written yet.' }}</p>
        </details>
      </div>
    </template>
  </div>
</template>
