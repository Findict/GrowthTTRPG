<script setup lang="ts">
import InfoTip from '@/components/shared/InfoTip.vue'
import { spellColor } from '@/data/magic'
import { signed } from '@/data/spells'
import { describeRange } from '@/data/ranges'
import { MOVE } from '@/logic/character/abilities'
import { ALL_ARMOR } from '@/logic/character/cardText'
import { addCharge } from '@/logic/character/magic'
import type { CharacterSheet, MagicColor, Spell } from '@/types'
import type { Ability } from './playAbilities'
import { strikeOf } from './spending'
import { usePlayTab } from './context'

// The abilities on the Play tab: click one you can use. Green: you can pay for it now. Grey: you can't.

defineProps<{ sheet: CharacterSheet }>()
const {
  cardNotes, cards, chargeDie, chargeMax, columns, diceText, hovered, hoveredDice, magic,
  backInHand, fight, freeMoves, isSlowed, moveFree, moveWith, movementFromDice, movementNow, ownWeapon,
  rollText, rolled, status, tooMuch, unspent, use, weaponState,
} = usePlayTab()

const readyCount = (abilities: Ability[]) => abilities.filter((a) => status(a).kind === 'ready').length

function statusText(ability: Ability): string {
  const s = status(ability)
  switch (s.kind) {
    case 'ready': {
      if (ability.key === MOVE.key || ability.charge) return 'Pick a die to add'
      if (ability.spell) {
        const uses = `Uses ${ability.spell.cost} ${spellColor(ability.spell)} charge`
        if (!ability.spell.concentration) return uses
        return s.options.length === 1 ? `${uses}, and locks your ${diceText(s.options[0])}` : `${uses}, and locks a die you pick`
      }
      const how = s.options.length === 1 ? `Uses ${diceText(s.options[0])}` : `Pick your dice: ${s.options.length} ways`
      const left = s.left !== null ? ` · ${s.left} left` : ''
      return `${how}${left}`
    }
    case 'short':
    case 'used':
    case 'done':
    case 'cant':
      return s.text
    case 'their-roll':
      return 'Type their roll first'
    case 'not-rolled':
      return 'Roll first'
    case 'undecided':
      return 'Cost not decided yet'
  }
}

const perTurnText = (ability: Ability) =>
  ability.perTurn === 'unlimited' ? 'no limit' : `${ability.perTurn}× per turn`

/** The roll, in the hover tip: Move and charging also say what the die does. */
const tipRoll = (ability: Ability) =>
  ability.key === MOVE.key || ability.charge ? '🎲 any die: + what it shows' : rollText(ability)

/** What it takes to resist a spell: "Dexterity save −6: passes on a d20 of their Dexterity + 6 or lower". */
function saveText(spell: Spell): string {
  const save = strikeOf(spell).save
  if (!save) return ''
  const { stat, modifier, half } = save
  const upTo = modifier === 0 ? '' : modifier < 0 ? ` + ${-modifier}` : ` − ${modifier}`
  return `${stat} save ${signed(modifier)}: passes on a d20 of their ${stat}${upTo} or lower${half ? ', for half the damage' : ''}`
}

/** "Spend this 4: blue 3 → 6, 1 lost" */
function chargeTitle(color: MagicColor, value: number): string {
  const have = magic.charge[color]
  const { to, lost } = addCharge(have, value, chargeMax(color))
  return `Spend this ${value}: ${color} ${have} → ${to}${lost ? `, ${lost} lost` : ''}`
}
</script>

<template>
  <div class="panel">
    <div class="panel-head">
      <h2>Abilities</h2>
    </div>
    <p v-if="cards.length === 0" class="muted small">No weapon or shield.</p>
    <p v-for="note in cardNotes" :key="note" class="muted small play-unlocks">{{ note }}</p>
    <div v-if="ownWeapon || freeMoves.length" class="row wrap play-drop">
      <span v-if="ownWeapon && weaponState !== 'hand'" class="muted small">{{ ownWeapon.name }}: {{ weaponState }}</span>
      <button
        v-for="move in freeMoves"
        :key="move.key"
        type="button"
        class="small"
        :title="move.effect"
        :disabled="tooMuch > 0 && move.to !== 'dropped'"
        @click="moveFree(move)"
      >
        {{ move.name }}
      </button>
      <button v-if="ownWeapon && weaponState !== 'hand' && !fight" type="button" class="small link-button" @click="backInHand">
        Outside a fight: back in your hands
      </button>
    </div>
    <div class="play-columns">
      <section v-for="column in columns" :key="column.title">
        <h3 class="play-column-head">
          <span :title="column.hint">{{ column.icon }} {{ column.title }}</span>
          <span v-if="rolled.length" class="play-ready-count">{{ readyCount(column.abilities) }} ready</span>
        </h3>
        <p v-if="column.abilities.length === 0" class="muted small">None on your cards.</p>
        <ul class="play-abilities">
          <!-- Each ability is one line: its name and what it needs. The rest shows on hover. -->
          <InfoTip v-for="ability in column.abilities" :key="ability.key" as="li" :focusable="false">
            <!-- Move: no roll to reach, any die will do, so you pick which -->
            <div
              v-if="ability.key === MOVE.key"
              class="play-ability play-move"
              :class="`is-${status(ability).kind}`"
              @pointerenter="hovered = ability.key"
              @pointerleave="hovered = null"
            >
              <span class="play-ability-head">
                <strong>{{ ability.name }}</strong>
                <span class="play-roll">🎲 any die</span>
              </span>
              <span v-if="status(ability).kind === 'ready'" class="play-move-dice">
                <button
                  v-for="die in unspent"
                  :key="die.index"
                  type="button"
                  class="small"
                  :title="`Spend this ${die.value} to move ${die.value} further`"
                  @click="moveWith(die.index)"
                  @pointerenter="hoveredDice = [die.index]"
                  @pointerleave="hoveredDice = null"
                  @focus="hoveredDice = [die.index]"
                  @blur="hoveredDice = null"
                >
                  +{{ die.value }}
                </button>
              </span>
            </div>
            <!-- Charging: like Move, any die will do. What's over the magic value is lost. -->
            <div
              v-else-if="ability.charge"
              class="play-ability play-move play-charge-card"
              :class="[`is-${status(ability).kind}`, ability.charge]"
              @pointerenter="hovered = ability.key"
              @pointerleave="hovered = null"
            >
              <span class="play-ability-head">
                <strong>{{ ability.name }}</strong>
                <span class="play-roll">🎲 any die</span>
              </span>
              <span v-if="status(ability).kind === 'ready'" class="play-move-dice">
                <button
                  v-for="die in unspent"
                  :key="die.index"
                  type="button"
                  class="small"
                  :title="chargeTitle(ability.charge, die.value)"
                  @click="chargeDie(ability, die.index)"
                  @pointerenter="hoveredDice = [die.index]"
                  @pointerleave="hoveredDice = null"
                  @focus="hoveredDice = [die.index]"
                  @blur="hoveredDice = null"
                >
                  +{{ die.value }}
                </button>
              </span>
            </div>
            <button
              v-else
              type="button"
              class="play-ability"
              :class="`is-${status(ability).kind}`"
              :disabled="status(ability).kind !== 'ready'"
              @click="use(ability)"
              @pointerenter="hovered = ability.key"
              @pointerleave="hovered = null"
              @focus="hovered = ability.key"
              @blur="hovered = null"
            >
              <span class="play-ability-head">
                <strong>{{ ability.name }}</strong>
                <span class="play-roll">{{ rollText(ability) }}</span>
              </span>
            </button>
            <template #tip>
              <p class="tip-title">{{ ability.name }}</p>
              <p class="tip-muted">
                {{ ability.source }} · {{ tipRoll(ability) }}<template v-if="ability.damage !== undefined">
                  · damage {{ ability.damage }}</template> · {{ perTurnText(ability) }}<template v-if="ability.ammo">
                  · uses {{ ability.ammo.count }} × {{ ability.ammo.item.name }}</template>
              </p>
              <p v-if="ability.key === MOVE.key">
                Movement this turn: <strong>{{ movementNow }}</strong> ({{ sheet.movement }} from your
                species<template v-if="movementFromDice"> + {{ movementFromDice }} from dice</template><template
                  v-if="isSlowed">, halved</template>).
              </p>
              <p v-else-if="ability.charge">
                Charge: <strong>{{ magic.charge[ability.charge] }}</strong> of {{ chargeMax(ability.charge) }}.
                {{ ability.effect }}
              </p>
              <p v-else>{{ ability.effect }}</p>
              <p v-if="ability.ignores">{{ ability.ignores >= ALL_ARMOR ? 'Armor' : `${ability.ignores} armor` }} doesn't count against it.</p>
              <p v-if="ability.spell && ability.spell.range !== null">Range: {{ describeRange(ability.spell.range) }}</p>
              <p v-if="ability.spell?.save">{{ saveText(ability.spell) }}</p>
              <p class="play-tip-status" :class="`is-${status(ability).kind}`">{{ statusText(ability) }}</p>
            </template>
          </InfoTip>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* Abilities: actions on the left, reactions on the right */
.play-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 0.6rem 1.2rem;
}

.play-column-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 0.3rem 0 0.45rem;
}

.play-ready-count {
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  font-size: 0.8rem;
  font-weight: 600;
  color: #2f6b2a;
}

.play-abilities {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

/* One line each: name and what it needs. The rest is in the hover tip. */
.play-ability {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.3rem 0.6rem 0.3rem 0.65rem;
  text-align: left;
  border: 1px solid rgba(92, 64, 34, 0.35);
  border-left: 5px solid var(--parchment-edge);
  border-radius: 6px;
  background: rgba(255, 251, 242, 0.7);
  color: var(--parchment-ink);
  transition:
    transform 0.08s,
    box-shadow 0.12s;
}

.play-ability:disabled {
  opacity: 1;
  cursor: default;
}

.play-ability-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
}

.play-ability-head strong {
  font-family: Georgia, 'Palatino Linotype', serif;
  font-size: 0.98rem;
}

.play-roll {
  white-space: nowrap;
  font-size: 0.85rem;
}

/* In the hover tip: whether you can use it now, and why not */
.play-tip-status {
  font-weight: 600;
}

.play-tip-status.is-ready,
.play-tip-status.is-done {
  color: #9fd68f;
}

.play-tip-status.is-short,
.play-tip-status.is-used,
.play-tip-status.is-cant {
  color: #f0a08f;
}

.play-tip-status.is-their-roll {
  color: #e8c36a;
}

.play-tip-status.is-undecided,
.play-tip-status.is-not-rolled {
  color: var(--muted);
  font-weight: normal;
  font-style: italic;
}

/* You can pay for it now: green, and lifts when hovered */
.play-ability.is-ready {
  border-color: rgba(63, 138, 58, 0.55);
  border-left-color: #3f8a3a;
  background: linear-gradient(#f6fbef, #e6f2da);
  box-shadow: 0 2px 6px rgba(40, 80, 30, 0.2);
}

button.play-ability.is-ready:hover,
button.play-ability.is-ready:focus-visible {
  border-color: #3f8a3a;
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(40, 80, 30, 0.3);
}

button.play-ability.is-ready:active {
  transform: translateY(0);
}

/* Move: the card isn't clicked itself; each die is a button */
.play-move-dice {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.25rem;
}

.play-move-dice button {
  min-width: 2.6rem;
  font-weight: 600;
  border-color: rgba(63, 138, 58, 0.6);
  background: #fbfef7;
  color: #2f6b2a;
}

.play-move-dice button:hover,
.play-move-dice button:focus-visible {
  border-color: #3f8a3a;
  background: #eaf5df;
}

/* Can't pay for it, used up this turn, or can't use it at all: greyed */
.play-ability.is-short,
.play-ability.is-used,
.play-ability.is-cant {
  opacity: 0.55;
  filter: grayscale(0.8);
}

/* Done for this turn, as it should be: a severe wound kept closed */
.play-ability.is-done {
  border-left-color: #3f8a3a;
  opacity: 0.7;
}

/* Waiting for their roll */
.play-ability.is-their-roll {
  border-left-color: var(--gold);
}

/* Not decided yet in the rules */
.play-ability.is-undecided {
  border-style: dashed;
  border-left-style: solid;
  opacity: 0.7;
}

.play-charge-card.green {
  border-left-color: var(--green-magic);
}

.play-charge-card.blue {
  border-left-color: var(--blue-magic);
}

.play-charge-card.yellow {
  border-left-color: var(--yellow-magic);
}

.play-charge-card.black {
  border-left-color: #2c2631;
}

.play-unlocks {
  margin: 0;
}

.play-drop {
  align-items: center;
  flex-wrap: wrap;
  margin: 0.35rem 0;
}
</style>
