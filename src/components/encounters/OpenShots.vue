<script setup lang="ts">
import { computed } from 'vue'
import { strikeText } from '@/logic/character/play'
import {
  countersOf,
  defencesOf,
  inFight,
  stopShot,
  takeShot,
  useEnemyAbility,
  type EnemyAbility,
  type Fight,
  type FightEnemy,
  type Shot,
} from '@/logic/encounters/fight'
import { aimAt, answerShot, openAttacks } from '@/logic/lobby/hostFight'
import type { LobbyPlayer } from '@/logic/lobby/hostState'

// What's still open this turn (draft), for the GM, on top of the fight: attacks on enemies that can still stop them,
// enemies that can attack back, and the players who have to answer an enemy's attack or can attack back.

const props = defineProps<{ fight: Fight; fighters: { player: LobbyPlayer; name: string }[] }>()
const emit = defineEmits<{ change: [enemyId: string, apply: (enemy: FightEnemy, fight: Fight) => void] }>()

/** A way to use an ability, for a button. */
const choice = (enemy: FightEnemy, { ability, dice }: { ability: EnemyAbility; dice: number[] }) => ({
  ability,
  dice,
  key: `${ability.key}/${dice.join()}`,
  text: `${ability.name} (${dice.map((i) => enemy.dice[i]?.value ?? '?').join(' + ')})`,
})

const incoming = computed(() =>
  inFight(props.fight).flatMap((enemy) =>
    enemy.incoming.map((shot) => ({
      enemy,
      shot,
      defences: defencesOf(props.fight, enemy, shot.strike).map((defence) => choice(enemy, defence)),
    })),
  ),
)

function answer(enemyId: string, shot: Shot, how: (enemy: FightEnemy, fight: Fight) => string) {
  emit('change', enemyId, (enemy, fight) => answerShot(shot.characterId, shot.id, how(enemy, fight)))
}

// ---------- Attacking back ----------

const SHOWN = 6

const counters = computed(() =>
  inFight(props.fight).flatMap((enemy) => {
    const by = props.fighters.find(({ player }) => player.characterId === enemy.counter?.characterId)
    const choices = countersOf(enemy).map((counter) => choice(enemy, counter))
    return choices.length ? [{ enemy, by, choices: choices.slice(0, SHOWN) }] : []
  }),
)

/** Attacks back at whoever attacked it, if they're still there. */
function counter(enemyId: string, ability: EnemyAbility, dice: number[], by: { player: LobbyPlayer; name: string } | undefined) {
  emit('change', enemyId, (enemy, fight) => {
    const entry = useEnemyAbility(fight, enemy, ability, dice)
    if (by?.player.connected) aimAt(enemy.name, entry, by.player.id, by.name)
  })
}

const playersCounter = computed(() => props.fighters.filter(({ player }) => player.connected && player.play?.mayCounter))
</script>

<template>
  <div v-for="{ enemy, shot, defences } in incoming" :key="shot.id" class="incoming-attack" role="alert">
    <span>
      <strong>{{ shot.name }}</strong> ({{ strikeText(shot.strike) }}) → <strong>{{ enemy.name }}</strong>
    </span>
    <span class="incoming-answers">
      <button
        v-for="{ ability, dice, key, text } in defences"
        :key="key"
        type="button"
        class="small primary"
        :title="ability.effect"
        @click="answer(enemy.id, shot, (e, f) => stopShot(f, e, shot, ability, dice))"
      >
        {{ text }}
      </button>
      <button type="button" class="small" @click="answer(enemy.id, shot, (e, f) => takeShot(f, e, shot))">It lands</button>
    </span>
  </div>
  <div v-for="{ enemy, by, choices } in counters" :key="enemy.id" class="incoming-attack outgoing-attack">
    <span>
      <strong>{{ enemy.name }}</strong> can attack {{ by ? `${by.name} back` : 'back' }}
    </span>
    <span class="incoming-answers">
      <button
        v-for="{ ability, dice, key, text } in choices"
        :key="key"
        type="button"
        class="small primary"
        :title="`${ability.damage} damage`"
        @click="counter(enemy.id, ability, dice, by)"
      >
        {{ text }}
      </button>
      <button type="button" class="small" @click="emit('change', enemy.id, (e) => (e.counter = null))">No</button>
    </span>
  </div>
  <p v-for="sent in openAttacks()" :key="sent.attack.id" class="small fight-due">
    Waiting for {{ sent.who }}: {{ sent.attack.from }}'s {{ sent.attack.name }}
  </p>
  <p v-for="{ player, name } in playersCounter" :key="player.id" class="small fight-due">{{ name }} can attack back</p>
</template>
