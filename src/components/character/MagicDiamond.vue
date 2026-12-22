<script setup lang="ts">
import InfoTip from '@/components/shared/InfoTip.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { MAGIC_VALUES, type MagicValue } from '@/data/magic'
import type { MagicName, SourceLine } from '@/types'

// The four magic values as a diamond of diamonds: green on top, blue left, yellow right, black at the bottom
// (Rules/Characters/Stats#Magic values). With `max` it shows charge instead: each diamond fills up as it charges.
const props = withDefaults(
  defineProps<{
    /** The numbers to show: magic values, or the charge held. */
    values: Record<MagicName, number>
    /** For charge: the most each colour can hold, i.e. the magic values. */
    max?: Record<MagicName, number>
    /** Where each magic value comes from. Hover a diamond to see. */
    sources?: Record<string, SourceLine[]>
    size?: 'normal' | 'small'
    /** Shown under the diamond, e.g. "Magic". */
    caption?: string
  }>(),
  { size: 'normal' },
)

const valueOf = (magic: MagicValue) => props.values[magic.name] ?? 0
const maxOf = (magic: MagicValue) => props.max?.[magic.name] ?? 0

/** How full the diamond is, from 0 to 1. Magic values are always full; charge fills up to its maximum. */
function fullness(magic: MagicValue): number {
  if (!props.max) return valueOf(magic) > 0 ? 1 : 0
  return maxOf(magic) > 0 ? Math.min(1, valueOf(magic) / maxOf(magic)) : 0
}

/** Nothing there: a magic value of 0, or a colour you can't charge at all. */
const empty = (magic: MagicValue) => (props.max ? maxOf(magic) === 0 : valueOf(magic) === 0)

function label(magic: MagicValue): string {
  return props.max ? `${magic.name}: ${valueOf(magic)} of ${maxOf(magic)} charge` : `${magic.name} ${valueOf(magic)}`
}
</script>

<template>
  <figure class="magic-diamond-block" :class="[size, { charge: max }]">
    <div class="magic-diamond" role="list" :aria-label="caption ?? (max ? 'Charge' : 'Magic values')">
      <InfoTip
        v-for="magic in MAGIC_VALUES"
        :key="magic.name"
        as="div"
        role="listitem"
        class="gem"
        :class="[magic.color, magic.place, { empty: empty(magic) }]"
        :style="{ '--fill': `${Math.round(fullness(magic) * 100)}%` }"
        :aria-label="label(magic)"
      >
        <span class="gem-edge">
          <span class="gem-face">
            <strong>{{ valueOf(magic) }}</strong>
            <small v-if="max && size === 'normal'" class="gem-max">/{{ maxOf(magic) }}</small>
          </span>
        </span>
        <template #tip>
          <p class="tip-title">{{ magic.name }}</p>
          <template v-if="max">
            <p>{{ valueOf(magic) }} of {{ maxOf(magic) }} {{ magic.short.toLowerCase() }} charge.</p>
            <p v-if="maxOf(magic) === 0" class="tip-muted">
              With {{ magic.name }} 0 you can't charge {{ magic.short.toLowerCase() }}.
            </p>
          </template>
          <template v-else>
            <SourceList v-if="sources" :lines="sources[magic.name] ?? []" :total="valueOf(magic)" />
            <p class="tip-muted">The most {{ magic.short.toLowerCase() }} charge you can hold.</p>
          </template>
        </template>
      </InfoTip>
    </div>
    <figcaption v-if="caption" class="muted small">{{ caption }}</figcaption>
  </figure>
</template>
