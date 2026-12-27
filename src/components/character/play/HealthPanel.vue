<script setup lang="ts">
import { computed, ref } from 'vue'
import KitPicker from '@/components/character/KitPicker.vue'
import { INCAPACITATED_OVER, KILLING_BLOW_FROM } from '@/data/rules'
import { concentrationHit } from '@/logic/character/magic'
import {
  combatOver,
  fullHealth,
  heldName,
  killingBlow,
  openPart,
  outcomeText,
  removeSevere,
  takeAttack,
  takeHealing,
} from '@/logic/character/play'
import { endDay } from '@/logic/character/rest'
import { othersOf } from '@/logic/lobby/joinFight'
import { armorText, throughArmor } from '@/logic/character/armor'
import { hitOutcome, inDanger, type SevereWound } from '@/logic/character/wounds'
import type { Character, CharacterSheet } from '@/types'
import { isMedicine } from './playAbilities'
import { usePlayTab } from './context'

// Health on the Play tab: hits, wounds, recovering and severe wounds (Rules/Combat/Health and Wounds).

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()
const {
  armor, marks,
  canSave, condition, diceText, isDown, isDue, kitId, kits, lastEntry, lastSave, magic, medicine,
  medicineText, needsSave, onTheirRoll, opponentRoll, play, rollSave, rolled, state, stateLabel,
  stateText, turn, turnLog, undo,
} = usePlayTab()

/** Incapacitated with a wound over 20: a killing blow can land, and actively hurting means a Constitution check. */
const danger = computed(() => inDanger(condition))

/** Under the wound: what it means. */
const woundStatText = computed(() => {
  if (state.value !== 'incapacitated') return `incapacitated above ${INCAPACITATED_OVER}`
  return danger.value ? `${KILLING_BLOW_FROM} or more: in danger` : 'out of danger'
})

/** The last thing that changed health or wounds: what the Undo button under Health takes back. */
const lastChange = computed(() => {
  const last = turnLog.value.at(-1)
  return last?.before ? last : null
})

/** The damage typed in under Health, and what the hit would do. */
const hitDamage = ref<number | null>(null)
/** How many points of armor don't count against it. */
const ignores = ref<number | ''>('')
const through = computed(() => throughArmor(hitDamage.value ?? 0, armor.value, { ignores: Number(ignores.value) || 0 }))

const hitPreview = computed(() =>
  hitDamage.value && state.value !== 'dead' ? hitOutcome(condition, through.value, turn.theirRoll ?? 0) : null,
)

/** What the hit typed in under Health would do to the held spells. */
const concentrationPreview = computed(() => {
  if (!hitPreview.value || magic.held.length === 0) return ''
  const theirRoll = turn.theirRoll ?? 0
  return magic.held
    .map((held) => {
      const result = concentrationHit(held, theirRoll)
      return result.broken
        ? `${heldName(held)} breaks (their ${theirRoll} beats your ${held.value})`
        : `${heldName(held)}'s die ${result.from} → ${result.to}`
    })
    .join(', ')
})

function numberFrom(event: Event): number | null {
  const value = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null
}

function onTakeHit() {
  if (!hitDamage.value) return
  takeAttack(play, hitDamage.value, turn.theirRoll ?? 0, undefined, {
    armor: props.sheet.armor?.points ?? 0,
    ignores: Number(ignores.value) || 0,
  })
  hitDamage.value = null
  ignores.value = ''
}

/** Someone else passed a Medicine check on you. */
const treatedAmount = ref<number | null>(null)

function onTreatedBy() {
  if (!treatedAmount.value || !isDown.value) return
  takeHealing(play, props.sheet, treatedAmount.value)
  treatedAmount.value = null
}

/** The last Recover or Treat this turn, to show how its check went. */
const lastMedicine = computed(() => lastEntry((entry) => isMedicine(entry.key)))

/** How a severe wound is doing this turn, under Health. */
function woundStatus(wound: SevereWound): { text: string; tone: 'ok' | 'todo' | 'muted' } {
  const open = openPart(turn, wound)
  if (open === 0) return { text: 'Closed this turn', tone: 'ok' }
  if (!isDue(wound)) return { text: 'Starts next turn', tone: 'muted' }
  return { text: `${open < wound.severity ? 'Partly closed' : 'Open'}: ${open} damage when this turn ends`, tone: 'todo' }
}

const isFull = computed(() => state.value === 'up' && condition.health === props.sheet.health)
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Health</h2>
      <span class="play-state" :class="`is-${state}`">{{ stateLabel }}</span>
    </div>
    <div class="play-movement-sum">
      <span class="mini-stat">
        <span>Health</span>
        <strong :class="{ zero: condition.health === 0 }">{{ condition.health }}</strong>
        <span>of {{ sheet.health }}</span>
      </span>
      <span v-if="sheet.armor" class="mini-stat">
        <span>Armor</span>
        <strong :class="{ zero: armor === 0 }">{{ armor }}</strong>
        <span v-if="marks.armorLess">{{ marks.armorLess }} less for this fight</span>
      </span>
      <span v-if="condition.down" class="mini-stat play-wound-stat">
        <span>Wound</span>
        <strong>{{ condition.wound }}</strong>
        <span>{{ woundStatText }}</span>
      </span>
    </div>
    <p v-if="stateText" class="small play-state-text">{{ stateText }}</p>

    <!-- Taking a hit: their roll goes into the wound when it takes you down -->
    <form v-if="state !== 'dead'" class="play-form" @submit.prevent="onTakeHit">
      <label class="inline small">
        Hit for
        <input class="narrow" type="number" min="1" :value="hitDamage ?? ''" @input="hitDamage = numberFrom($event)" />
      </label>
      <label class="inline small">
        Their roll
        <input class="narrow" type="number" min="1" :value="opponentRoll ?? ''" @input="onTheirRoll" />
      </label>
      <label v-if="armor > 0" class="inline small" title="From the attack, e.g. &quot;ignores 2 armor&quot;.">
        Ignores armor
        <input v-model.number="ignores" class="narrow" type="number" min="0" placeholder="0" />
      </label>
      <button type="submit" class="small" :disabled="!hitPreview">Take the hit</button>
    </form>
    <p v-if="hitPreview" class="small play-preview">This hit: {{ [armorText(hitDamage ?? 0, through), outcomeText(hitPreview, true)].filter(Boolean).join(', ') }}</p>
    <p v-if="concentrationPreview" class="small play-preview">Concentration: {{ concentrationPreview }}</p>

    <!-- Someone else treating you. In a lobby, they do it from their own Play tab. -->
    <form v-if="isDown && !othersOf(character.id)" class="play-form" @submit.prevent="onTreatedBy">
      <label class="inline small">
        Someone treated you with a
        <input
          class="narrow"
          type="number"
          min="1"
          :value="treatedAmount ?? ''"
          @input="treatedAmount = numberFrom($event)"
        />
      </label>
      <button type="submit" class="small" :disabled="!treatedAmount">Take it off the wound</button>
    </form>

    <div class="play-form">
      <KitPicker v-if="medicine > 0" v-model="kitId" :kits="kits" class="inline small" />
      <span class="small muted">{{ medicineText }}</span>
    </div>
    <p v-if="lastMedicine" class="small play-check" :class="lastMedicine.check?.passed ? 'passed' : 'failed'">
      <strong>{{ lastMedicine.name }} ({{ diceText(lastMedicine.dice) }}):</strong> {{ lastMedicine.detail ?? lastMedicine.note }}
    </p>

    <!-- Severe wounds: kept closed every turn, or they deal damage, until they're treated in downtime -->
    <template v-if="condition.severe.length">
      <h3 class="play-subhead">Severe wounds</h3>
      <ul class="play-wounds">
        <li v-for="(wound, n) in condition.severe" :key="wound.id">
          <span>
            <strong>{{ condition.severe.length > 1 ? `Wound ${n + 1}` : 'Wound' }}</strong> · severity {{ wound.severity }}
          </span>
          <span v-if="rolled.length && state !== 'dead'" class="small" :class="`play-${woundStatus(wound).tone}`">
            {{ woundStatus(wound).text }}
          </span>
          <button
            type="button"
            class="small"
            title="Treated in downtime, or given by mistake"
            @click="removeSevere(play, wound.id)"
          >
            Remove
          </button>
        </li>
      </ul>
    </template>

    <!-- A wound over 20: a killing blow, and the Constitution check when actively hurting -->
    <div v-if="danger" class="play-danger">
      <button type="button" class="small" @click="killingBlow(play)">A killing blow landed</button>
    </div>
    <template v-if="isDown">
      <label class="inline small">
        <input v-model="condition.hurting" type="checkbox" />
        Actively hurting, e.g. bleeding or poisoned
      </label>
      <label v-if="condition.hurting" class="inline small">
        Someone tends to you: the check is
        <input v-model.number="condition.tended" class="narrow" type="number" min="0" max="20" />
        easier
      </label>
      <div v-if="canSave">
        <button type="button" class="small" :class="{ 'play-alert': needsSave }" @click="rollSave">
          Roll your Constitution check ({{ sheet.stats.Constitution }} or lower{{
            condition.tended > 0 ? `, ${condition.tended} easier` : ''
          }})
        </button>
      </div>
    </template>
    <p v-if="lastSave" class="small play-check" :class="lastSave.check?.passed ? 'passed' : 'failed'">
      <strong>Constitution check:</strong> {{ lastSave.detail ?? lastSave.note }}
    </p>

    <div class="row wrap play-health-foot">
      <button v-if="lastChange" type="button" class="small" @click="undo">Undo: {{ lastChange.name }}</button>
      <button
        v-if="state === 'incapacitated'"
        type="button"
        class="small"
        title="No longer out: back up if your wound is healed, or still down"
        @click="combatOver(play, sheet)"
      >
        The combat is over
      </button>
      <button type="button" class="small" :disabled="isFull" @click="fullHealth(play, sheet.health)">Back to full health</button>
      <!-- In a lobby, the GM says so -->
      <button v-if="othersOf(character.id) === null && !turn.resting" type="button" class="small" @click="endDay(character, sheet)">
        End the day
      </button>
    </div>
  </div>
</template>

<style scoped src="./shared.css"></style>

<style scoped>
/* Health */
.play-wound-stat {
  border-color: var(--bad);
}

.play-wound-stat > strong {
  color: var(--bad);
}

.play-state-text {
  margin: 0;
}

.play-preview {
  margin: 0;
  color: var(--parchment-muted);
}

.play-check {
  margin: 0;
}

.play-check.passed {
  color: #2f6b2a;
}

.play-check.failed {
  color: var(--bad);
}

.play-ok {
  color: #2f6b2a;
  font-weight: 600;
}

.play-muted {
  color: var(--parchment-muted);
  font-style: italic;
}

.play-danger {
  padding: 0.55rem 0.75rem;
  border: 1px solid rgba(143, 29, 20, 0.45);
  border-left: 5px solid var(--bad);
  border-radius: 6px;
  background: rgba(143, 29, 20, 0.07);
}

.play-danger p {
  margin: 0;
}

.play-health-foot {
  gap: 0.5rem;
}
</style>
