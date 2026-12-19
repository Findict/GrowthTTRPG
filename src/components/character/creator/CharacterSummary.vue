<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { STATS } from '@/data/stats'
import { balanceColumns, useColumnCount } from '@/logic/shared/columns'
import type { CharacterSheet, Proficiency } from '@/types'

// A compact view of the numbers so far, shown above every creator step but the review.
const props = defineProps<{ sheet: CharacterSheet }>()

const value = (p: Proficiency) => props.sheet.proficiencies[p.name]

/** Highest first; equal values keep the usual order. */
const byValue = (list: Proficiency[]) => [...list].sort((a, b) => value(b) - value(a))

/** Each group's proficiencies above 0, highest first. Empty groups are left out. */
const groups = computed(() =>
  PROFICIENCY_GROUPS.map((group) => ({
    name: group.name,
    items: byValue(group.proficiencies.filter((p) => value(p) > 0)),
  })).filter((group) => group.items.length > 0),
)

/**
 * The groups in balanced columns, so the box stays short. Worked out here rather than with CSS columns:
 * those re-balance when a hover tip opens, which moves everything under the mouse.
 */
const groupsEl = ref<HTMLElement | null>(null)
const columnCount = useColumnCount(groupsEl, 140, 21)
/** Heights in quarter rows: four for each proficiency, five for the group's heading. */
const columns = computed(() =>
  balanceColumns(groups.value, columnCount.value, (group) => group.items.length * 4 + 5),
)

const best = computed(() => byValue(groups.value.flatMap((group) => group.items)).slice(0, 3))
const highest = computed(() => (best.value[0] ? value(best.value[0]) : 0))

/** 1 to 4: how strong a proficiency is next to the character's best one. Darker is stronger. */
function tier(p: Proficiency): number {
  return highest.value ? Math.max(1, Math.ceil((value(p) / highest.value) * 4)) : 1
}
</script>

<template>
  <div class="panel summary">
    <HelpButton title="Your numbers so far">
      <p>Your health, stats and proficiencies so far. Everything starts at 0: your species sets the starting values, then your background and traits add to them.</p>
      <p>A <span class="zero">red 0</span> may be a problem for your character, or exactly what you want.</p>
      <p>
        Proficiencies above 0 are listed by group, highest first. The darker the number, the closer it is to what
        you're best at. Hover any number to see where it comes from.
      </p>
    </HelpButton>
    <div class="stats-and-magic summary-numbers">
      <ul class="summary-stats">
        <InfoTip as="li" class="mini-stat">
          <span>Health</span>
          <strong :class="{ zero: sheet.health === 0 }">{{ sheet.health }}</strong>
          <template #tip>
            <p class="tip-title">Health</p>
            <SourceList :lines="sheet.sources.Health" :total="sheet.health" />
          </template>
        </InfoTip>
        <InfoTip v-for="stat in STATS" :key="stat" as="li" class="mini-stat">
          <span>{{ stat }}</span>
          <strong :class="{ zero: sheet.stats[stat] === 0 }">{{ sheet.stats[stat] }}</strong>
          <template #tip>
            <p class="tip-title">{{ stat }}</p>
            <SourceList :lines="sheet.sources[stat]" :total="sheet.stats[stat]" />
          </template>
        </InfoTip>
      </ul>
      <MagicDiamond :values="sheet.magic" :sources="sheet.sources" size="small" />
    </div>

    <template v-if="groups.length">
      <p class="best-at">
        <span class="muted">Best at</span>
        <span v-for="p in best" :key="p.name" class="best-item">
          {{ p.name }} <strong>{{ value(p) }}</strong>
        </span>
      </p>
      <div ref="groupsEl" class="summary-groups" :style="{ '--columns': columnCount }">
        <div v-for="(column, i) in columns" :key="i" class="summary-column">
          <section v-for="group in column" :key="group.name" class="summary-group">
            <h3>{{ group.name }}</h3>
            <ul>
              <InfoTip v-for="p in group.items" :key="p.name" as="li" class="mini-proficiency">
                <span>{{ p.name }}</span>
                <strong :class="`tier-${tier(p)}`">{{ value(p) }}</strong>
                <template #tip>
                  <p class="tip-title">{{ p.name }}</p>
                  <p class="tip-muted">{{ p.covers }}</p>
                  <SourceList :lines="sheet.sources[p.name]" :total="value(p)" />
                </template>
              </InfoTip>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
