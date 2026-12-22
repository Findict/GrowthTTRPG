<script lang="ts">
/** Why something with a name can't be saved, for the editors: '' when it can. */
export const saveProblem = (name: string, unsaved: boolean): string =>
  !name.trim() ? 'Needs a name' : unsaved ? '' : 'No changes'
</script>

<script setup lang="ts">
// Saves a form, with the reason next to it when it can't be saved now.

defineProps<{
  /** Why it can't be saved. Empty: it can. */
  why: string
}>()
</script>

<template>
  <span class="row tight">
    <button type="submit" class="primary" :disabled="why !== ''"><slot>Save</slot></button>
    <span v-if="why" class="muted small" role="status">{{ why }}</span>
  </span>
</template>
