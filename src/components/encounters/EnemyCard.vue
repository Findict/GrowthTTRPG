<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import CreatureCard from './CreatureCard.vue'
import SavingThrow from '@/components/shared/SavingThrow.vue'
import { creatureLevel, findCreature } from '@/data/creatures'
import { INCAPACITATED_OVER } from '@/data/rules'
import { signed } from '@/data/spells'
import { findPersonality } from '@/data/personalities'
import { findTrait } from '@/data/traits'
import { describeRoll } from '@/logic/character/dice'
import { STATE_LABELS, strikeText, type Strike } from '@/logic/character/play'
import { bleedingOut, inDanger } from '@/logic/character/wounds'
import { enemyNumbers } from '@/logic/encounters/encounters'
import {
  abilityStatus,
  bringIn,
  changeHealth,
  enemyArmor,
  hitByHand,
  enemyAbilities,
  killEnemy,
  rollFor,
  stateOfEnemy,
  takeStrike,
  undoEnemy,
  useEnemyAbility,
  type EnemyAbility,
  type EnemyEntry,
  type Fight,
  type FightEnemy,
} from '@/logic/encounters/fight'
import { nameOf } from '@/logic/homebrew/homebrew'
import { aimAt, answerShot, withdrawAttack } from '@/logic/lobby/hostFight'
import { hosted } from '@/logic/lobby/hostState'
import { addRoll } from '@/logic/lobby/rolls'

// One enemy in the fight going on (draft), for the GM: its health or its wound, its dice, and what it can do with them.
// What it attacks with can be aimed at a player's character. What players aim at it: see OpenShots.

export interface PlayerStrike {
  key: string
  /** E.g. "Ada: Fireball". */
  name: string
  strike: Strike
}

const props = defineProps<{
  fight: Fight
  enemy: FightEnemy
  /** What the players used this turn that can hit it. */
  strikes: PlayerStrike[]
  /** The characters it can attack. */
  targets: { playerId: string; name: string }[]
}>()
const emit = defineEmits<{ change: [apply: (enemy: FightEnemy, fight: Fight) => void] }>()

const creature = computed(() => findCreature(props.enemy.creature))
const condition = computed(() => props.enemy.condition)
const state = computed(() => stateOfEnemy(props.enemy))
const isUp = computed(() => state.value === 'up')
const personality = computed(() => findPersonality(props.enemy.personality))
const stats = computed(() => (creature.value ? enemyNumbers(creature.value, props.enemy.changes).stats : {}))

// ---------- What hits it ----------

/** The player's attack or spell picked. "": typed in by hand. */
const against = ref('')
const picked = computed(() => props.strikes.find((strike) => strike.key === against.value))
const damage = ref<number | ''>('')
const typedRoll = ref<number | ''>('')
/** Its armor counts against a hit typed in: not for what ignores it. */
const armorCounts = ref(true)
const armor = computed(() => enemyArmor(props.enemy))
const theirRoll = computed(() => picked.value?.strike.roll ?? (Number(typedRoll.value) || null))

function hit() {
  const strike = picked.value
  if (strike) emit('change', (enemy, fight) => takeStrike(fight, enemy, strike.name, strike.strike))
  else if (Number(damage.value) > 0) {
    const by = Math.round(Number(damage.value))
    const roll = Number(typedRoll.value) || 0
    const counts = armorCounts.value
    emit('change', (enemy) => hitByHand(enemy, by, roll, counts))
  } else return
  against.value = ''
  damage.value = ''
  typedRoll.value = ''
  armorCounts.value = true
}

// ---------- What it does ----------

const SHOWN = 5
/** Abilities with more ways to pay than fit, showing all of them. */
const opened = reactive<Record<string, boolean>>({})

const abilities = computed(() =>
  enemyAbilities(props.enemy, props.fight.enemies).map((ability) => {
    const status = abilityStatus(props.fight, props.enemy, ability, theirRoll.value)
    const options = 'options' in status ? status.options : []
    const shown = opened[ability.key] ? options : options.slice(0, SHOWN)
    return { ability, shown, more: options.length - shown.length, why: 'why' in status ? status.why : '' }
  }),
)

function rollText({ roll, exact }: EnemyAbility): string {
  if (!roll) return '🎲 any die'
  return exact ? '🎲🎲 exactly their roll' : describeRoll(roll)
}

const diceText = (dice: number[]) => dice.map((i) => props.enemy.dice[i]?.value ?? '?').join(' + ')

function toggleDie(index: number) {
  emit('change', (enemy) => {
    enemy.dice[index].spent = !enemy.dice[index].spent
  })
}

// ---------- Aiming an attack at a player ----------

const sentTo = (entry: EnemyEntry) => hosted.value?.attacks[entry.id]
function answerText(entry: EnemyEntry): string {
  const sent = sentTo(entry)
  if (!sent) return ''
  return `→ ${sent.who}: ${sent.answer === null ? 'waiting…' : sent.answer === 'hit' ? 'it lands' : 'defended'}`
}

function undo() {
  const last = props.enemy.log.at(-1)
  if (last) withdrawAttack(last.id)
  if (last?.shot) answerShot(last.shot.characterId, last.shot.id, null)
  emit('change', (enemy, fight) => undoEnemy(fight, enemy))
}
</script>

<template>
  <li class="panel stack fight-card enemy-card" :class="{ 'at-zero': state === 'incapacitated' || state === 'dead' }">
    <div class="row between wrap">
      <h3>{{ enemy.name }}</h3>
      <span class="muted small">
        {{ nameOf('creatures', enemy.creature) }}<template v-if="creature"> · level {{ creatureLevel(creature) }}</template>
      </span>
    </div>
    <p v-if="personality" class="personality small">
      <strong class="personality-name">{{ personality.name }}</strong>: {{ personality.description }}
    </p>
    <p v-if="!creature" class="small error">Not one of this campaign's creatures any more: only its health is left.</p>

    <p v-for="curse in enemy.curses" :key="curse" class="small row wrap">
      <span class="chip curse" :title="findTrait(curse)?.effects">{{ nameOf('traits', curse) }}</span>
      <button type="button" class="small" @click="emit('change', (e) => (e.curses = e.curses.filter((other) => other !== curse)))">
        Lift the curse
      </button>
    </p>

    <div class="row between wrap">
      <span class="fight-health" :class="{ zero: !isUp }">
        <template v-if="isUp">
          <button
            type="button"
            class="small"
            :aria-label="`Take 1 health from ${enemy.name}`"
            @click="emit('change', (e) => changeHealth(e, -1))"
          >
            −
          </button>
          <strong>{{ condition.health }}</strong><span class="muted small">/ {{ enemy.maxHealth }} health<template v-if="armor || enemy.marks.armorLess"> · armor {{ armor }}</template></span>
          <button
            type="button"
            class="small"
            :aria-label="`Give ${enemy.name} 1 health`"
            :disabled="condition.health >= enemy.maxHealth"
            @click="emit('change', (e) => changeHealth(e, 1))"
          >
            +
          </button>
        </template>
        <template v-else>
          <span class="fight-state" :class="`is-${state}`">{{ STATE_LABELS[state] }}</span>
          <template v-if="state !== 'dead'">
            <span class="muted small">Wound</span> <strong>{{ condition.wound }}</strong>
            <span v-if="state === 'down'" class="muted small">incapacitated above {{ INCAPACITATED_OVER }}</span>
          </template>
        </template>
      </span>
      <ul v-if="enemy.dice.length" class="dice fight-dice">
        <li v-for="(die, i) in enemy.dice" :key="i">
          <button
            type="button"
            class="die-face"
            :class="{ spent: die.spent }"
            :title="die.spent ? 'Used. Click to give it back' : 'Click to mark it used'"
            @click="toggleDie(i)"
          >
            {{ die.value }}<small>d{{ die.size }}</small>
          </button>
        </li>
      </ul>
      <button v-else-if="creature && state !== 'dead'" type="button" class="small" @click="emit('change', (e) => rollFor(e))">
        Roll its dice
      </button>
    </div>

    <form v-if="state !== 'dead'" class="fight-form small" @submit.prevent="hit">
      <select v-if="strikes.length" v-model="against" :aria-label="`What hits ${enemy.name}`">
        <option value="">Hit by…</option>
        <option v-for="strike in strikes" :key="strike.key" :value="strike.key">
          {{ strike.name }} ({{ strikeText(strike.strike) }})
        </option>
      </select>
      <template v-if="!picked">
        <label class="inline">
          Hit for
          <input v-model.number="damage" type="number" min="1" class="narrow" />
        </label>
        <label class="inline">
          Their roll
          <input v-model.number="typedRoll" type="number" min="1" class="narrow" />
        </label>
        <label v-if="armor" class="inline" title="Not for an attack that ignores armor">
          <input v-model="armorCounts" type="checkbox" />
          Armor counts
        </label>
      </template>
      <button type="submit" class="small" :disabled="!picked && !(Number(damage) > 0)">
        {{ picked?.strike.save ? `Roll its ${picked.strike.save.stat} save ${signed(picked.strike.save.modifier)}` : 'Take the hit' }}
      </button>
    </form>

    <ul class="enemy-abilities">
      <li v-for="{ ability, shown, more, why } in abilities" :key="ability.key" :class="{ ready: shown.length }">
        <span :title="ability.effect">
          <span aria-hidden="true">{{ ability.type === 'action' ? '➡️' : '↩️' }}</span>
          <strong>{{ ability.name }}</strong>
          <span class="muted small">
            {{ rollText(ability) }}<template v-if="ability.damage !== null"> · {{ ability.damage }} damage</template>
          </span>
        </span>
        <span v-if="shown.length" class="enemy-options">
          <button
            v-for="option in shown"
            :key="option.join()"
            type="button"
            class="small"
            :title="`${ability.name} with ${diceText(option)}`"
            @click="emit('change', (e, f) => useEnemyAbility(f, e, ability, option))"
          >
            {{ diceText(option) }}
          </button>
          <button v-if="more" type="button" class="small link-button" @click="opened[ability.key] = true">{{ more }} more</button>
        </span>
        <span v-else class="muted small">{{ why }}</span>
      </li>
    </ul>

    <ul v-if="enemy.log.length" class="fight-log small">
      <li v-for="entry in enemy.log" :key="entry.id">
        <strong>{{ entry.name }}</strong><template v-if="entry.note">: {{ entry.note }}</template>
        <span v-if="sentTo(entry)" class="fight-answer" :class="`is-${sentTo(entry)?.answer ?? 'waiting'}`">{{ answerText(entry) }}</span>
        <span v-else-if="entry.strike && targets.length" class="fight-aim">
          <button
            v-for="target in targets"
            :key="target.playerId"
            type="button"
            class="small"
            @click="aimAt(enemy.name, entry, target.playerId, target.name)"
          >
            → {{ target.name }}
          </button>
        </span>
      </li>
    </ul>

    <div class="row wrap">
      <button v-if="enemy.log.length" type="button" class="small" @click="undo">Undo: {{ enemy.log.at(-1)?.name }}</button>
      <label v-if="bleedingOut(condition)" class="inline small" title="A Constitution check each turn, or it dies">
        <input
          type="checkbox"
          :checked="condition.hurting"
          @change="emit('change', (e) => (e.condition.hurting = !e.condition.hurting))"
        />
        Bleeding, poisoned…
      </label>
      <button v-if="inDanger(condition)" type="button" class="small danger" @click="emit('change', (e) => killEnemy(e))">
        Killing blow
      </button>
      <button type="button" class="small" title="It ran, or it isn't needed: you can bring it back" @click="emit('change', (e) => bringIn(e, false))">
        Out of the fight
      </button>
    </div>
    <details v-if="creature" class="small">
      <summary>Numbers and saving throws</summary>
      <SavingThrow :stats="stats" @rolled="(text, passed) => addRoll(enemy.name, 'enemies', 'Saving throw', text, passed)" />
      <CreatureCard :creature="creature" :changes="enemy.changes" />
    </details>
  </li>
</template>
