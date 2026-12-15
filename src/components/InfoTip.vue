<script setup lang="ts">
import { ref } from 'vue'

// Shows the #tip slot on hover, or on focus (tap on a phone, or Tab with a keyboard).
withDefaults(
  defineProps<{
    as?: 'div' | 'li' | 'span'
    /** Off when the tip wraps a button: the button takes focus, and the tip still shows. */
    focusable?: boolean
  }>(),
  { as: 'div', focusable: true },
)

/** Widest a tip gets (keep in step with .infotip-bubble max-width): used when it can't be measured. */
const TIP_WIDTH = 280
/** Space between the tip and what it's on (keep in step with .infotip-bubble), and the least room kept to the screen's edge. */
const GAP = 6
const EDGE = 8

const alignRight = ref(false)
const openAbove = ref(false)

/**
 * Keeps the tip on screen: it opens to the left when it would run off the right edge,
 * and above when it would run off the bottom (and there's room above).
 * Measured once the tip shows, just before it's drawn, so it doesn't jump.
 */
function place(event: Event) {
  const host = event.currentTarget as HTMLElement
  requestAnimationFrame(() => {
    const bubble = host.querySelector<HTMLElement>(':scope > .infotip-bubble')
    const box = host.getBoundingClientRect()
    const width = bubble?.offsetWidth || TIP_WIDTH
    const height = bubble?.offsetHeight ?? 0
    const roomRight = window.innerWidth - EDGE - box.left
    alignRight.value = width > roomRight && box.right - EDGE > roomRight
    const roomBelow = window.innerHeight - EDGE - box.bottom - GAP
    openAbove.value = height > roomBelow && box.top - GAP - EDGE >= height
  })
}
</script>

<template>
  <component
    :is="as"
    class="infotip"
    :class="{ 'align-right': alignRight, 'open-above': openAbove }"
    :tabindex="focusable ? 0 : undefined"
    @pointerenter="place"
    @focusin="place"
  >
    <slot />
    <div class="infotip-bubble" role="tooltip">
      <slot name="tip" />
    </div>
  </component>
</template>
