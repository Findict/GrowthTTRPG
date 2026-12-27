<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { computeSheet } from '@/logic/character/character'
import { divideExperience, fightExperience, type Fight } from '@/logic/encounters/fight'
import { sendExperience } from '@/logic/lobby/hostGiving'
import type { LobbyPlayer } from '@/logic/lobby/hostState'
import type { Character } from '@/types'

// The end of a fight, for the GM: experience for the characters in it (Rules/Characters/Proficiencies#Gaining
// experience). Everyone gets as much, divided over the proficiencies the GM ticks for them: what they used.

const props = defineProps<{ fight: Fight; fighters: { player: LobbyPlayer; name: string; character: Character | undefined }[] }>()
const emit = defineEmits<{ end: []; cancel: [] }>()

const usual = fightExperience(props.fight)
const total = ref<number | ''>(usual)
const each = computed(() => Math.min(999, Math.max(0, Math.round(Number(total.value) || 0))))

/** What's ticked, by player. */
const ticked = reactive<Record<string, string[]>>({})
const tickedFor = (id: string) => ticked[id] ?? []

/** Only what they can do already: at 0, it has to be learned first. What they fight with comes first. */
const rows = computed(() =>
  props.fighters.flatMap(({ player, name, character }) => {
    if (!character) return []
    const sheet = computeSheet(character)
    const first = sheet.cards.map(({ card }) => card.proficiency)
    const can = Object.entries(sheet.proficiencies)
      .filter(([, value]) => value > 0)
      .map(([proficiency]) => proficiency)
      .sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)) || a.localeCompare(b))
    return [{ player, name, can }]
  }),
)

function toggle(id: string, proficiency: string) {
  const now = tickedFor(id)
  ticked[id] = now.includes(proficiency) ? now.filter((other) => other !== proficiency) : [...now, proficiency]
}

const shareText = (id: string) =>
  Object.entries(divideExperience(each.value, tickedFor(id))).map(([name, amount]) => `+${amount} ${name}`).join(', ')

const gives = computed(() => each.value > 0 && rows.value.some(({ player }) => player.connected && tickedFor(player.id).length))

function giveAndEnd() {
  for (const { player } of rows.value) {
    const experience = divideExperience(each.value, tickedFor(player.id))
    if (Object.keys(experience).length) sendExperience(player.id, experience)
  }
  emit('end')
}
</script>

<template>
  <div class="fight-choice stack" role="group" aria-label="End the fight">
    <h3>End the fight</h3>
    <p class="small">
      The enemies' health and dice are gone then. The players keep their health and wounds. Tick what each character used:
      their experience is divided over it.
    </p>
    <label class="inline small">
      Experience for each character
      <input v-model.number="total" type="number" min="0" max="999" class="narrow" />
      <span class="muted">{{ usual }} for these enemies</span>
    </label>
    <div v-for="{ player, name, can } in rows" :key="player.id" class="small">
      <strong>{{ name }}</strong>
      <span v-if="!player.connected" class="muted"> · left: can't get any now</span>
      <template v-else>
        <span v-if="shareText(player.id)" class="muted"> · {{ shareText(player.id) }}</span>
        <div class="row wrap experience-ticks">
          <label v-for="proficiency in can" :key="proficiency" class="inline">
            <input type="checkbox" :checked="tickedFor(player.id).includes(proficiency)" @change="toggle(player.id, proficiency)" />
            {{ proficiency }}
          </label>
        </div>
      </template>
    </div>
    <div class="row wrap">
      <button type="button" class="primary" :disabled="!gives" @click="giveAndEnd">Give it, and end the fight</button>
      <button type="button" @click="emit('end')">End without experience</button>
      <button type="button" @click="emit('cancel')">Not yet</button>
    </div>
  </div>
</template>

<style scoped>
.experience-ticks {
  gap: 0.15rem 0.8rem;
}
</style>
