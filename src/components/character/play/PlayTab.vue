<script setup lang="ts">
// Draft: everything needed at the table during a fight, on one page.
// Kept apart from the rest on purpose, styles included, so it's easy to change or take out. Its parts are in this folder:
// each panel is a component, and what they share is in context (fighter: the character and their turn, playAbilities: what
// they can do, spending: paying for it). To remove it, delete this folder but for IncomingAttacks, and the lines marked
// "Play tab (draft)" in CharacterSheet.vue. The rules are in logic/character, and are used elsewhere too.
import type { Character, CharacterSheet } from '@/types'
import AbilitiesPanel from './AbilitiesPanel.vue'
import ChecksPanel from './ChecksPanel.vue'
import { providePlayTab } from './context'
import HealthPanel from './HealthPanel.vue'
import MagicPanel from './MagicPanel.vue'
import MovementPanel from './MovementPanel.vue'
import PickDice from './PickDice.vue'
import PlayBar from './PlayBar.vue'
import RestPanel from './RestPanel.vue'

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()
const { turn } = providePlayTab(props)
</script>

<template>
  <div class="stack play" role="tabpanel">
    <PlayBar :character="character" :sheet="sheet" />
    <RestPanel v-if="turn.resting" :character="character" :sheet="sheet" />
    <AbilitiesPanel v-else :sheet="sheet" />
    <div class="two-columns play-pair">
      <HealthPanel :character="character" :sheet="sheet" />
      <MovementPanel v-if="!turn.resting" :sheet="sheet" />
    </div>
    <MagicPanel :sheet="sheet" />
    <ChecksPanel :character="character" :sheet="sheet" />
    <PickDice />
  </div>
</template>

<style scoped>
/* With this fourth tab, narrower tab buttons on a phone so they all fit (here, so it goes with the draft) */
@media (max-width: 480px) {
  /* nav.tabs: one step more specific than style.css's .tabs button, which loads after this */
  :global(nav.tabs button) {
    padding: 0.5rem 0.7rem;
  }
}

/* Movement and spells */
.play-pair {
  align-items: start;
}
</style>
