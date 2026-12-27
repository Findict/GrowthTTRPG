<script setup lang="ts">
import { computed } from 'vue'
import PreparedSpells from '@/components/character/PreparedSpells.vue'
import { REST_HEALTH_TIMES } from '@/data/rules'
import { prepareSpells } from '@/logic/character/character'
import { endRest, restLeft, restOn, restTargets, type RestTarget } from '@/logic/character/rest'
import { changeCharacter } from '@/logic/character/storage'
import type { Character, CharacterSheet, EntryId, RolledDie } from '@/types'
import { usePlayTab } from './context'

// The end of a day, in place of the abilities: the dice go on healing, and the prepared spells can be changed
// (Rules/World Systems/The End of a Day).

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()
const { condition, play, roll, rolled } = usePlayTab()

const targets = computed(() => restTargets(play, props.sheet))
const dice = computed(() => rolled.value.map((die, index) => ({ die, index })).filter(({ die }) => !die.spent))

/** What this die would do there. */
function wouldDo({ value }: RolledDie, target: RestTarget): string {
  if (target === 'health')
    return `Health ${condition.health} → ${Math.min(props.sheet.health, condition.health + value * REST_HEALTH_TIMES)}`
  if (target === 'wound') return `Wound ${condition.wound} → ${Math.max(0, condition.wound - value)}`
  const severity = condition.severe.find((wound) => wound.id === target)?.severity ?? 0
  return value >= severity ? `Severe wound ${severity}: healed` : `Severe wound ${severity} → ${severity - value}`
}

function done() {
  const left = restLeft(play, props.sheet)
  if (left && !confirm(`You can still heal with ${left} ${left === 1 ? 'die' : 'dice'}. Stop resting?`)) return
  endRest(play)
}

const prepare = (spells: EntryId<'spells'>[]) =>
  changeCharacter(props.character.id, (character) => prepareSpells(character, spells))
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>The day is over</h2>
    </div>
    <p class="small muted">
      Roll your energy dice once, and heal with them. A die gives {{ REST_HEALTH_TIMES }}× what it shows in health, or takes
      what it shows off a wound. What you can do once a day is back.
    </p>
    <p v-if="targets.length === 0">Nothing to heal: you're at full health, without wounds.</p>
    <button v-else-if="rolled.length === 0" type="button" class="primary rest-roll" @click="roll">Roll your dice to rest</button>
    <p v-else-if="dice.length === 0">All your dice are used.</p>
    <ul v-else class="rest-dice">
      <li v-for="{ die, index } in dice" :key="index">
        <span class="die-face">{{ die.value }}<small>d{{ die.size }}</small></span>
        <button v-for="target in targets" :key="target" type="button" class="small" @click="restOn(play, sheet, index, target)">
          {{ wouldDo(die, target) }}
        </button>
      </li>
    </ul>
    <div v-if="sheet.spellSlots > 0" class="stack rest-spells">
      <PreparedSpells :character="character" :sheet="sheet" label="Prepare these" @prepare="prepare" />
    </div>
    <div class="row wrap">
      <button type="button" class="primary" @click="done">Done resting</button>
    </div>
  </div>
</template>

<style scoped>
.rest-roll {
  align-self: flex-start;
}

.rest-dice {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rest-dice li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.rest-spells {
  padding-top: 0.6rem;
  border-top: 1px solid var(--line);
}
</style>
