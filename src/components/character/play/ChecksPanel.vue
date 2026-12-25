<script setup lang="ts">
import { computed, ref } from 'vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import SourceList from '@/components/shared/SourceList.vue'
import SavingThrow from '@/components/shared/SavingThrow.vue'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { balanceColumns, useColumnCount } from '@/logic/shared/columns'
import { useCheckable } from '@/components/character/checks'
import { tellCheck } from '@/logic/lobby/rolls'
import type { Character, CharacterSheet, Proficiency } from '@/types'

// Checks on the Play tab: d20, equal to or under the number passes. Proficiencies above 0, highest first.

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()

const checkable = useCheckable()
const value = (p: Proficiency) => props.sheet.proficiencies[p.name] ?? 0

const checkGroups = computed(() =>
  PROFICIENCY_GROUPS.map((group) => ({
    name: group.name,
    items: group.proficiencies.filter((p) => value(p) > 0).sort((a, b) => value(b) - value(a)),
  })).filter((group) => group.items.length > 0),
)

const checksEl = ref<HTMLElement | null>(null)
const checkColumnCount = useColumnCount(checksEl, 140, 21)

const checkColumns = computed(() =>
  balanceColumns(checkGroups.value, checkColumnCount.value, (group) => group.items.length * 4 + 5),
)

const highest = computed(() => Math.max(0, ...checkGroups.value.flatMap((group) => group.items.map(value))))

/** 1 to 4: how close to their best. Darker is stronger (the same shading as the creator's summary). */
function tier(p: Proficiency): number {
  return highest.value ? Math.max(1, Math.ceil((value(p) / highest.value) * 4)) : 1
}
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Checks</h2>
      <span class="muted small">Click one to roll: d20, equal or under passes</span>
    </div>
    <SavingThrow :stats="sheet.stats" @rolled="(text, passed) => tellCheck(character.id, `Saving throw: ${text}`, passed)" />
    <p v-if="checkGroups.length === 0" class="muted small">No proficiencies above 0.</p>
    <div v-else ref="checksEl" class="summary-groups" :style="{ '--columns': checkColumnCount }">
      <div v-for="(column, i) in checkColumns" :key="i" class="summary-column">
        <section v-for="group in column" :key="group.name" class="summary-group">
          <h3>{{ group.name }}</h3>
          <ul>
            <InfoTip v-for="p in group.items" :key="p.name" as="li" class="mini-proficiency" v-bind="checkable(p.name, value(p))">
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
  </div>
</template>
