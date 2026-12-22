<script setup lang="ts">
import InfoTip from '@/components/shared/InfoTip.vue'
import { describeCasting, describeNeeds, spellEdge } from '@/data/spells'
import { unlockedActions } from '@/data/weapons'
import type { CharacterSheet } from '@/types'

// The review's short version of the Equipment and Magic steps: names only, hover one for the details.
defineProps<{ sheet: CharacterSheet }>()
</script>

<template>
  <div class="two-columns loadout">
    <div class="panel stack">
      <div class="panel-head">
        <h2>Equipment</h2>
      </div>
      <ul class="tile-list">
        <InfoTip v-for="{ card, level } in sheet.cards" :key="card.name" as="li" class="tile card-tile">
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
      </ul>
      <p v-if="sheet.cards.length === 0" class="muted">Nothing equipped.</p>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Magic</h2>
        <span class="muted small">{{ sheet.spells.length }} of {{ sheet.spellSlots }}</span>
      </div>
      <ul class="tile-list">
        <InfoTip
          v-for="spell in sheet.spells"
          :key="spell.name"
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
