<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { MAX_PROFICIENCY, experienceForNextLevel } from '@/data/rules'
import { useCheckable } from './checks'
import type { CharacterSheet, Proficiency } from '@/types'

const props = defineProps<{ sheet: CharacterSheet }>()

const showAll = ref(false)
const checkable = useCheckable()

const value = (p: Proficiency) => props.sheet.proficiencies[p.name]

/** Each group's proficiencies, highest first (equal ones keep the usual order). Empty groups are left out. */
const groups = computed(() =>
  PROFICIENCY_GROUPS.map((group) => ({
    name: group.name,
    items: group.proficiencies
      .filter((p) => showAll.value || value(p) > 0)
      .sort((a, b) => value(b) - value(a)),
  })).filter((group) => group.items.length > 0),
)

function levelPercent(name: string): number {
  return (props.sheet.proficiencies[name] / MAX_PROFICIENCY) * 100
}

/** Experience towards the next level of a proficiency. */
function experience(name: string) {
  const level = props.sheet.proficiencies[name]
  if (level >= MAX_PROFICIENCY) return { current: 0, needed: 0, percent: 100, maxed: true }
  const needed = experienceForNextLevel(level)
  const current = Math.min(props.sheet.experience[name] ?? 0, needed)
  return { current, needed, percent: (current / needed) * 100, maxed: false }
}
</script>

<template>
  <div class="panel">
    <div class="panel-head">
      <h2>Proficiencies</h2>
      <button type="button" class="pill" :class="{ on: showAll }" :aria-pressed="showAll" @click="showAll = !showAll">
        Show all
      </button>
    </div>
    <HelpButton title="Proficiencies">
      <p>Each proficiency goes from 0 to {{ MAX_PROFICIENCY }}. <strong>0 means you can't</strong> do that thing at all: you have to learn it first, through training.</p>
      <p>Each group lists its highest first. The blue fill shows how high it is. The thin light strip along the bottom is experience towards the next point.</p>
      <p>Hover a proficiency to see where its number comes from: your species, your background and your traits.</p>
      <p>On a character sheet, click one to roll a check: a d20, with what your GM says goes onto it. Equal to or under the number passes. Stats work the same.</p>
      <p><strong>Show all</strong> also lists the ones at 0.</p>
    </HelpButton>
    <p v-if="groups.length === 0" class="muted">No proficiencies above 0 yet.</p>
    <div v-for="group in groups" :key="group.name" class="proficiency-group">
      <h3>{{ group.name }}</h3>
      <ul class="proficiency-list">
        <InfoTip
          v-for="p in group.items"
          :key="p.name"
          as="li"
          class="proficiency"
          v-bind="checkable(p.name, sheet.proficiencies[p.name])"
          :class="{ zero: sheet.proficiencies[p.name] === 0 }"
        >
          <!-- Behind the text: the level fills the row, experience is the thin strip along the bottom. -->
          <span class="proficiency-bars" aria-hidden="true">
            <span class="level" :style="{ width: `${levelPercent(p.name)}%` }" />
            <span class="xp"><span :style="{ width: `${experience(p.name).percent}%` }" /></span>
          </span>
          <span class="proficiency-name">{{ p.name }}</span>
          <strong class="proficiency-value">{{ sheet.proficiencies[p.name] }}</strong>
          <template #tip>
            <p class="tip-title">{{ p.name }}</p>
            <p class="tip-muted">{{ p.covers }}</p>
            <SourceList :lines="sheet.sources[p.name]" :total="sheet.proficiencies[p.name]" />
            <p v-if="experience(p.name).maxed">Maximum level.</p>
            <p v-else>
              Experience: {{ experience(p.name).current }} / {{ experience(p.name).needed }} to go up to
              {{ sheet.proficiencies[p.name] + 1 }}
            </p>
          </template>
        </InfoTip>
      </ul>
    </div>
  </div>
</template>
