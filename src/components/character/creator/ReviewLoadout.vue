<script setup lang="ts">
import { computed } from 'vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import WeightPill from '@/components/character/WeightPill.vue'
import { describeCasting, describeNeeds, spellEdge } from '@/data/spells'
import { unlockedActions } from '@/data/weapons'
import { describeThing, inventoryOf, thingKey } from '@/logic/character/inventory'
import type { Carried, Character, CharacterSheet } from '@/types'

// The review's short version of the Equipment and Magic steps: names only, hover one for the details.
const props = defineProps<{ character: Character; sheet: CharacterSheet }>()

/** Armor, and what's in the inventory. */
const things = computed(() => {
  const { armor } = props.sheet
  const list: Carried[] = armor ? [{ kind: 'armors', id: armor.id, count: 1 }] : []
  return [...list, ...inventoryOf(props.character)].map((thing) => ({
    key: thingKey(thing),
    count: thing.count,
    ...describeThing(thing),
  }))
})
</script>

<template>
  <div class="two-columns loadout">
    <div class="panel stack">
      <div class="panel-head">
        <h2>Equipment</h2>
        <WeightPill :sheet="sheet" />
      </div>
      <ul class="tile-list">
        <InfoTip v-for="{ card, level } in sheet.cards" :key="card.id" as="li" class="tile card-tile">
          {{ card.name }}
          <template #tip>
            <p class="tip-title">{{ card.name }}</p>
            <p class="tip-muted">
              {{ card.kind === 'shield' ? 'Shield' : `${card.hands}-hand weapon` }} · {{ card.proficiency }}
            </p>
            <p v-if="level === 0">{{ card.proficiency }} 0: you can't use it yet</p>
            <p v-else>
              {{ card.proficiency }} {{ level }}: {{ unlockedActions(card, level).length }} of
              {{ card.actions.length }} actions unlocked
            </p>
          </template>
        </InfoTip>
        <InfoTip v-for="thing in things" :key="thing.key" as="li" class="tile card-tile">
          {{ thing.count > 1 ? `${thing.count} × ` : '' }}{{ thing.name }}
          <template #tip>
            <p class="tip-title">{{ thing.name }}</p>
            <p>{{ thing.description }}</p>
          </template>
        </InfoTip>
      </ul>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Magic</h2>
        <span class="muted small">{{ sheet.spells.length }} of {{ sheet.spellSlots }}</span>
      </div>
      <ul class="tile-list">
        <InfoTip
          v-for="spell in sheet.spells"
          :key="spell.id"
          as="li"
          class="tile crystal-tile"
          :class="spellEdge(spell)"
        >
          {{ spell.name }}
          <template #tip>
            <p class="tip-title">{{ spell.name }}</p>
            <p class="tip-muted">{{ spell.group }}</p>
            <p>{{ spell.description }}</p>
            <p class="tip-muted">Needs {{ describeNeeds(spell) }}</p>
            <p class="tip-muted">Casting: {{ describeCasting(spell) }}</p>
          </template>
        </InfoTip>
      </ul>
      <p v-if="sheet.spells.length === 0" class="muted">No spells.</p>
    </div>
  </div>
</template>
