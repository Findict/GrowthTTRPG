<script setup lang="ts">
import { computed, ref } from 'vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import FightState from './FightState.vue'
import IncomingAttacks from './IncomingAttacks.vue'
import { describeDice } from '@/logic/character/dice'
import {
  adjustHealth,
  aimedText,
  rerollDie,
  heldName,
  isClosed,
  openDamage,
  STATE_LABELS,
  strikeText,
} from '@/logic/character/play'
import { aim, passTurn } from '@/logic/lobby/joinFight'
import type { Character, CharacterSheet } from '@/types'
import { usePlayTab } from './context'
import PlayHelp from './PlayHelp.vue'

// On top of the Play tab, and stays there while scrolling: this turn's dice, what's been used, and health.

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()
const {
  armor, canReroll, isLucky, isSlowed, luckUsed, rerollCheck,
  canCharge, chargeByName, condition, defencesFor, diceText, dueWounds, enemies, fight, initiative,
  magic, movementFromDice, movementNow, mustRoll, needsSave, onTheirRoll, open, opponentRoll,
  outlined, passed, play, roll, rollSave, rolled, state, stateLabel, stateText, turn, turnLog, undo,
  unspent,
} = usePlayTab()

const healthLow = computed(() => condition.health <= Math.ceil(props.sheet.health / 4))

/** What's still to be aimed: an enemy each, or more for something that hits several. */
const toAim = computed(() => turn.log.filter((entry) => entry.aiming && entry.strike))

const closedCount = computed(() => dueWounds.value.filter((wound) => isClosed(turn, wound)).length)

/** Lucky: the next die clicked is rolled again. */
const rerolling = ref(false)
function clickDie(index: number) {
  const die = rolled.value[index]
  if (!die || die.locked) return
  if (rerolling.value && !die.spent) rerollDie(play, index)
  else die.spent = !die.spent
  rerolling.value = false
}

/** What the die is locked for. */
function lockedFor(dieIndex: number): string {
  const held = magic.held.find((h) => h.dieIndex === dieIndex)
  return held ? heldName(held) : 'a spell'
}
</script>

<template>
  <div class="panel play-bar">
    <PlayHelp />

    <div class="play-bar-top">
      <div class="play-title">
        <h2>Energy dice</h2>
        <span class="muted small">
          {{ describeDice(character.dice) }}<span v-if="sheet.bonusDice.length"> + {{ describeDice(sheet.bonusDice) }}</span>
        </span>
      </div>
      <div class="play-vitals">
        <div class="play-movement-now" :title="`${sheet.movement} from your species, + ${movementFromDice} from dice${isSlowed ? ', halved' : ''}`">
          <span class="muted small">Movement</span>
          <strong>{{ movementNow }}</strong>
        </div>
        <div
          v-if="dueWounds.length && state !== 'dead'"
          class="play-movement-now"
          title="Severe wounds kept closed this turn"
        >
          <span class="muted small">Wounds closed</span>
          <strong :class="{ open: closedCount < dueWounds.length }">{{ closedCount }}/{{ dueWounds.length }}</strong>
        </div>
        <div v-if="sheet.armor" class="play-movement-now" title="Taken off the damage of an attack that hits you, but at least 1 gets through">
          <span class="muted small">Armor</span>
          <strong>{{ armor }}</strong>
        </div>
        <div v-if="state === 'up'" class="play-health" :class="{ low: healthLow, zero: condition.health === 0 }">
          <span class="muted small">Health</span>
          <button type="button" class="small" aria-label="Lose 1 health" @click="adjustHealth(play, sheet.health, -1)">−</button>
          <strong>{{ condition.health }}</strong>
          <span class="muted small">/ {{ sheet.health }}</span>
          <button
            type="button"
            class="small"
            aria-label="Heal 1"
            :disabled="condition.health >= sheet.health"
            @click="adjustHealth(play, sheet.health, 1)"
          >
            +
          </button>
        </div>
        <div v-else class="play-health zero" :title="stateText">
          <span class="play-state" :class="`is-${state}`">{{ stateLabel }}</span>
          <template v-if="state !== 'dead'">
            <span class="muted small">Wound</span>
            <strong>{{ condition.wound }}</strong>
          </template>
        </div>
        <span v-if="open.length" class="small play-todo">
          {{ open.length > 1 ? `${open.length} open wounds` : 'Open wound' }}: {{ openDamage(open) }} damage when this turn ends
        </span>
        <button v-if="needsSave" type="button" class="small play-alert" @click="rollSave">
          Roll your Constitution check
        </button>
        <MagicDiamond v-if="canCharge" class="play-charge" :values="chargeByName" :max="sheet.magic" size="small" />
      </div>
    </div>

    <FightState :character="character" />
    <IncomingAttacks :character-id="character.id" :defences="defencesFor" />

    <!-- An attack or a spell, in the GM's fight: at whom? -->
    <div v-for="entry in toAim" :key="entry.id" class="incoming-attack outgoing-attack">
      <span>
        <strong>{{ entry.name }}</strong><template v-if="entry.strike"> ({{ strikeText(entry.strike) }})</template>
      </span>
      <span class="incoming-answers">
        <button
          v-for="enemy in enemies"
          :key="enemy.id"
          type="button"
          class="small"
          :class="{ primary: enemy.state === 'up' }"
          @click="aim(play, entry, enemy.id)"
        >
          → {{ enemy.name }}<template v-if="enemy.state !== 'up'"> ({{ STATE_LABELS[enemy.state].toLowerCase() }})</template>
        </button>
        <button type="button" class="small" @click="entry.aiming = false">
          {{ entry.aimed?.length ? 'Nobody else' : 'Something else' }}
        </button>
      </span>
    </div>

    <div class="play-dice-row">
      <button v-if="mustRoll" type="button" class="play-alert" @click="roll">Turn {{ fight?.turn }}: roll your dice</button>
      <strong v-else-if="fight">Turn {{ fight.turn }}</strong>
      <strong v-else-if="turn.resting">Resting</strong>
      <button v-else type="button" class="primary" @click="roll">{{ rolled.length ? 'New turn' : 'Roll energy dice' }}</button>
      <ul v-if="rolled.length" class="dice">
        <li v-for="(die, i) in rolled" :key="i">
          <button
            type="button"
            class="die-face rolled"
            :class="{
              spent: die.spent,
              bonus: die.bonus,
              locked: die.locked,
              planned: outlined.green.includes(i),
              possible: outlined.orange.includes(i),
            }"
            :title="
              die.locked
                ? `Locked: holding ${lockedFor(i)}. Let go of it under Magic`
                : die.spent
                  ? 'Used. Click to take it back'
                  : rerolling
                    ? 'Click to roll it again'
                    : 'Click to mark it used'
            "
            @click="clickDie(i)"
          >
            <span v-if="die.locked" class="play-lock" aria-hidden="true">🔒</span>{{ die.value }}<small>d{{ die.size }}</small>
          </button>
        </li>
      </ul>
      <span v-if="rolled.length" class="play-left" :class="{ none: unspent.length === 0 }">
        {{ unspent.length }} of {{ rolled.length }} left
      </span>
      <template v-if="isLucky">
        <span v-if="luckUsed" class="muted small" title="Your reroll is back at the end of the day">Lucky: used today</span>
        <button v-else-if="canReroll" type="button" class="small" @click="rerollCheck">Lucky: roll that check again</button>
        <button v-else-if="unspent.length" type="button" class="small" :class="{ active: rerolling }" @click="rerolling = !rerolling">
          {{ rerolling ? 'Click the die to roll again' : 'Lucky: reroll a die' }}
        </button>
      </template>
      <span v-if="initiative && !mustRoll" class="play-initiative" :class="`is-${initiative.tone}`" role="status">
        {{ initiative.text }}
        <button v-if="initiative.tone === 'ours' && unspent.length" type="button" class="small" @click="passTurn(play, true)">Pass</button>
        <button v-else-if="passed && !fight?.over" type="button" class="small" @click="passTurn(play, false)">Not yet</button>
        <button v-else-if="initiative.tone === 'counter'" type="button" class="small" @click="turn.mayCounter = false">No</button>
      </span>
    </div>

    <div v-if="rolled.length || turnLog.length" class="play-turn-row">
      <label v-if="!turn.resting" class="inline small">
        Their roll
        <input class="narrow" type="number" min="1" :value="opponentRoll ?? ''" @input="onTheirRoll" />
      </label>
      <p class="small play-log">
        <span class="muted">{{ turn.resting ? 'This rest:' : 'This turn:' }}</span>
        <template v-if="turnLog.length">
          <span v-for="(entry, n) in turnLog" :key="n" class="play-log-entry">{{ entry.name }}<template v-if="entry.dice.length && !entry.key.startsWith('spell/')"> ({{ diceText(entry.dice) }})</template><span v-if="entry.note" class="play-log-note">: {{ entry.note }}</span><span v-for="at in entry.aimed" :key="at.id" class="play-log-note">{{ ` ${aimedText(at)}` }}</span></span>
        </template>
        <span v-else class="muted">nothing used yet</span>
      </p>
      <button type="button" class="small" :disabled="turnLog.length === 0" @click="undo">Undo last</button>
    </div>
  </div>
</template>

<style scoped src="./shared.css"></style>

<style scoped>
/* Kept in this file, so the draft comes out in one piece. */
/* The bar on top: stays in view while scrolling, except on a phone, where it would take up a third of the screen */
.play-bar {
  position: sticky;
  top: 0.4rem;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.8rem 1rem;
}

@media (max-width: 699px) {
  .play-bar {
    position: relative;
    top: auto;
  }
}

.play-bar-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-right: 2.2rem;
}

.play-title {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
}

.play-title h2 {
  margin: 0;
}

.play-vitals {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1.4rem;
}

.play-health,
.play-movement-now {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.play-health strong,
.play-movement-now strong {
  font-family: Georgia, 'Palatino Linotype', serif;
  font-size: 1.5rem;
  min-width: 2ch;
  text-align: right;
}

.play-health button {
  min-width: 2rem;
}

.play-health.low strong {
  color: var(--warn);
}

.play-health.zero strong {
  color: var(--bad);
}

/* Severe wounds not all kept closed yet this turn */
.play-movement-now strong.open {
  color: var(--warn);
}

.play-dice-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.9rem;
}

.play-dice-row .die-face {
  cursor: pointer;
}

/* Green: the dice the hovered ability will take. Orange: dice it could take, when there's a choice. */
.play-dice-row .die-face.planned {
  outline: 3px solid #3f8a3a;
  outline-offset: 2px;
}

.play-dice-row .die-face.possible {
  outline: 3px solid #e07b1a;
  outline-offset: 2px;
}

.play-left {
  font-weight: 600;
  color: var(--ink);
}

.play-left.none {
  color: var(--bad);
}

/* Who has the initiative: green when they can act */
.play-initiative {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-left: auto;
  font-weight: 600;
  color: var(--muted);
}

.play-initiative.is-ours,
.play-initiative.is-counter {
  color: #2f6b2a;
}

.play-turn-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--line);
}

.play-log {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.7rem;
}

.play-log-entry {
  font-weight: 600;
}

.play-log-note {
  font-weight: normal;
}

/* Magic: the charge diamond in the bar, locked dice, the charge cards and the Magic panel */
.play-charge {
  margin-left: auto;
}

/* Locked for a held spell: not spent this turn, but not yours to spend either */
.play-dice-row .die-face.locked {
  position: relative;
  opacity: 1;
  text-decoration: none;
  cursor: help;
  border-color: var(--mixed-magic);
  background: #ece6f6;
  color: #3b2f5c;
}

.play-lock {
  position: absolute;
  top: -0.55rem;
  right: -0.5rem;
  font-size: 0.8rem;
}
</style>
