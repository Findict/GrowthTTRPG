<script setup lang="ts">
import { computed } from 'vue'
import { describeImported, type ImportedData } from '@/logic/homebrew/homebrew'

// A file read for homebrew, before it's put in: the GM picks whether its entries go on top of the game's data, or are
// used instead of it (for each kind the file has).

const props = defineProps<{ fileName: string; imported: ImportedData }>()
const emit = defineEmits<{ choose: [replace: boolean]; cancel: [] }>()

const contents = computed(() => describeImported(props.imported))
/** A dataset file says what it did itself: that's the first suggestion. */
const fileReplaces = computed(() => 'dataset' in props.imported && props.imported.dataset.replaces.length > 0)
</script>

<template>
  <div class="import-choice stack" role="group" :aria-label="`Importing ${fileName}`">
    <p class="small">
      <strong>{{ fileName }}</strong>: {{ contents }}.
      <template v-if="fileReplaces"> It was made to be used instead of the game's own.</template>
      Put them on top of the game's data, or use them instead of it?
    </p>
    <div class="row wrap">
      <button type="button" :class="{ primary: !fileReplaces }" @click="emit('choose', false)">On top of the game's</button>
      <button type="button" :class="{ primary: fileReplaces }" @click="emit('choose', true)">Instead of the game's</button>
      <button type="button" class="small" @click="emit('cancel')">Cancel</button>
    </div>
    <p class="muted small">
      On top: one with the same name as one of the game's takes its place, and the game's others stay. Instead: for
      each kind in the file, only these are used. You can change it for each kind later.
    </p>
  </div>
</template>
