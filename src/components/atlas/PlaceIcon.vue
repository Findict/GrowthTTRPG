<script setup lang="ts">
import type { PlaceIcon } from '@/data/atlas'

// The small drawings on the pins of the globe, in one colour: whatever the text around it has.

defineProps<{ icon: PlaceIcon }>()

/** Each is drawn in a square of 24 by 24. */
const DRAWINGS: Record<PlaceIcon, string> = {
  capital: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5zM5 19.5h14V21H5z',
  city: 'M3 21V11l4-4 4 4v2h2V6l3.5-3L20 6v15h-5v-4h-2v4z',
  port: 'M12 2a3 3 0 0 1 1.3 5.7V9H17v2h-3.700v7.800c2.500-.4 4.400-2 5-4.300L16.500 15l3.500-4 1.500 5-1.400-.6C19.200 19.300 16 22 12 22s-7.200-2.700-8.100-6.600L2.500 16 4 11l3.500 4-1.800-.5c.6 2.300 2.500 3.900 5 4.300V11H7V9h3.700V7.700A3 3 0 0 1 12 2zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  village: 'M12 4l9 8h-2.500v8H14v-5h-4v5H5.500v-8H3z',
  peak: 'M2 20L9 7l3 5 3-7 7 15zM9 10.500L7.200 14l1.800-.8 1.500 1.200z',
  waterfall: 'M2 4h7v2H4v2H2zM10 4h2v11h-2zM13.500 4h2v11h-2zM17 4h5v2h-3v9h-2zM6 18.500c1.700-1.700 3.300-1.700 5 0s3.300 1.700 5 0 3.300-1.700 5 0V21c-1.700-1.700-3.300-1.700-5 0s-3.300 1.700-5 0-3.300-1.700-5 0z',
  lake: 'M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0v2.500c-2-2-4-2-6 0s-4 2-6 0-4-2-6 0zM3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0v2.500c-2-2-4-2-6 0s-4 2-6 0-4-2-6 0z',
  island: 'M11 13c0-3 .3-5 1-6.500C10 5.500 8 6 6.500 8 6.500 5 9 3 12 4.500 14.500 2.500 18 3.500 18.500 7c-1.500-1.500-3.300-1.700-5-1-.6 2-.7 4-.6 7 3 .3 5.500 1.700 7.100 4H4c1.600-2.300 4-3.700 7-4zM3 18.500h18V20H3z',
  castle: 'M4 21V6h3v2.500h2.500V6h5v2.500H17V6h3v15h-5.500v-4a2.500 2.500 0 0 0-5 0v4z',
  ruin: 'M4 21v-2h1.500V8H4V5.500h6V8H8.500v11h7v-7l1.500-2 1.500 1.500V19H20v2zM13 8l2-2 1 2.500-1.500 1z',
  temple: 'M12 3l9 5v2H3V8zM5 11.500h2.500V18H5zm5.700 0h2.600V18h-2.600zm5.800 0H19V18h-2.500zM3 19.500h18V21.500H3z',
  cave: 'M2 20c0-9 4-15 10-15s10 6 10 15h-5.500c0-5-1.500-8-4.500-8s-4.500 3-4.500 8z',
  lighthouse: 'M9.500 9h5L16 21H8zM9 5.500L12 3l3 2.500V8H9zM2 5l5 1.200v1L2 8.500zm20 0l-5 1.200v1l5 1.300z',
  camp: 'M11 5l-1-2h1.500l.7 1.200L13 3h1.500l-1.200 2L22 21h-7l-3-7-3 7H2z',
}
</script>

<template>
  <svg class="place-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="DRAWINGS[icon]" fill="currentColor" fill-rule="evenodd" /></svg>
</template>
