<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

// A "?" in the top right corner of a box. Click it for the explanation; click outside or press Escape to close.
// The box it sits in needs `position: relative` (every .panel has it).
withDefaults(defineProps<{ title: string; wide?: boolean }>(), { wide: false })

const open = ref(false)
const root = ref<HTMLElement | null>(null)

function onPointerDown(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

function stopListening() {
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeyDown)
}

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
  } else {
    stopListening()
  }
})

onBeforeUnmount(stopListening)
</script>

<template>
  <div ref="root" class="help">
    <button
      type="button"
      class="help-button"
      :class="{ open }"
      :aria-expanded="open"
      :aria-label="`About ${title}`"
      :title="`About ${title}`"
      @click="open = !open"
    >
      ?
    </button>
    <div v-if="open" class="help-pop" :class="{ wide }" role="dialog" :aria-label="title">
      <p class="tip-title">{{ title }}</p>
      <slot />
    </div>
  </div>
</template>
