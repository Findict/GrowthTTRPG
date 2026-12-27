<script setup lang="ts">
import { computed } from 'vue'
import type { Campaign } from '@/logic/campaign/campaigns'
import { STATE_LABELS } from '@/logic/character/play'
import { stateOf, type ConditionState } from '@/logic/character/wounds'
import { diceLeft, inFight, stateOfEnemy } from '@/logic/encounters/fight'
import { hosted } from '@/logic/lobby/hostState'
import { characterName } from '@/logic/lobby/rolls'
import type { RolledDie } from '@/types'

// Everyone's energy dice at a glance, for the GM: the players' and the enemies'.

const props = defineProps<{ campaign: Campaign }>()

interface Row {
  id: string
  name: string
  dice: RolledDie[]
  /** The dice they can still do something with. */
  left: number
  /** In place of the dice, or next to them. */
  note: string
}

const noteFor = (state: ConditionState, rolled: boolean) =>
  state !== 'up' ? STATE_LABELS[state] : rolled ? '' : "Hasn't rolled"

const players = computed<Row[]>(() =>
  (hosted.value?.players ?? []).flatMap((player) => {
    const { play } = player
    if (!hosted.value || !player.connected || !player.characterId || play?.characterId !== player.characterId) return []
    const { fight } = props.campaign
    const passed = fight?.initiative.side === 'players' && play.passedAt === fight.initiative.nth
    const note = passed ? 'Passed' : play.resting ? 'Resting' : noteFor(stateOf(play.condition), play.dice.length > 0)
    return [{ id: player.id, name: characterName(hosted.value, player.characterId) || 'Unnamed', dice: play.dice, left: play.diceLeft, note }]
  }),
)

const enemies = computed<Row[]>(() =>
  (props.campaign.fight ? inFight(props.campaign.fight) : []).map((enemy) => ({
    id: enemy.id,
    name: enemy.name,
    dice: enemy.dice,
    left: diceLeft(enemy),
    note: noteFor(stateOfEnemy(enemy), enemy.dice.length > 0),
  })),
)

const sides = computed(() =>
  [
    { key: 'players', title: 'Players', rows: players.value },
    { key: 'enemies', title: 'Enemies', rows: enemies.value },
  ]
    .filter(({ rows }) => rows.length)
    .map((side) => ({ ...side, left: side.rows.reduce((sum, { left }) => sum + left, 0) })),
)
/** Outside a fight, only once somebody rolled or rests. */
const resting = computed(() => (hosted.value?.players ?? []).some(({ connected, play }) => connected && play?.resting))
const shown = computed(() => props.campaign.fight !== null || resting.value || players.value.some(({ dice }) => dice.length))
</script>

<template>
  <div v-if="shown" class="panel energy-overview">
    <h2>Energy dice</h2>
    <section v-for="side in sides" :key="side.key">
      <h3>{{ side.title }} <span class="muted small">{{ side.left }} left</span></h3>
      <ul class="small">
        <li v-for="row in side.rows" :key="row.id">
          <span class="energy-name">{{ row.name }}</span>
          <span class="energy-dice">
            <span v-if="row.note" class="muted">{{ row.note }}</span>
            <span
              v-for="(die, i) in row.dice"
              :key="i"
              class="die-face"
              :class="{ spent: die.spent, bonus: die.bonus }"
              :title="die.locked ? 'Holding a spell' : die.spent ? 'Used' : undefined"
            >
              {{ die.value }}<small>{{ die.locked ? '🔒' : `d${die.size}` }}</small>
            </span>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
