<script setup lang="ts">
import { computed } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import { BACKGROUND_KINDS, BACKGROUNDS } from '@/data/backgrounds'
import type { BackgroundKind } from '@/types'

const props = defineProps<{ kind: BackgroundKind }>()
const picked = defineModel<string>({ required: true })

const info = computed(() => BACKGROUND_KINDS.find((k) => k.kind === props.kind) ?? BACKGROUND_KINDS[0])

// The backgrounds of this kind, by name. Names only: hover one for what it gives.
const choices = computed(() =>
  BACKGROUNDS.filter((background) => background.kind === props.kind).sort((a, b) => a.name.localeCompare(b.name)),
)
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>{{ info.label }}</h2>
      <span class="muted small">{{ picked || 'None picked yet' }}</span>
    </div>
    <HelpButton :title="info.label">
      <template v-if="kind === 'childhood'">
        <p>Where you grew up. Pick one.</p>
        <p>
          It adds a little to a lot of proficiencies: {{ info.points }} points in total, +1 or +2 at a time. That's on
          top of what your species starts with.
        </p>
      </template>
      <template v-else>
        <p>What you spent your time on once you were old enough: a job, or a hobby. Pick one.</p>
        <p>
          It adds a lot to a few proficiencies: {{ info.points }} points in total, with one at +4 or +5. Many include a
          weapon proficiency.
        </p>
      </template>
      <p>Hover a background to see what it gives.</p>
    </HelpButton>

    <ul class="name-grid">
      <InfoTip v-for="background in choices" :key="background.name" as="li" :focusable="false">
        <button
          class="name-pick"
          :class="{ selected: picked === background.name }"
          :aria-pressed="picked === background.name"
          @click="picked = picked === background.name ? '' : background.name"
        >
          {{ background.name }}
        </button>
        <template #tip>
          <p class="tip-title">{{ background.name }}</p>
          <p class="tip-muted">{{ info.label }}. {{ background.description }}</p>
          <p>{{ background.effects }}</p>
        </template>
      </InfoTip>
    </ul>
  </div>
</template>
