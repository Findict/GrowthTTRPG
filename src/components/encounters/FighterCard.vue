<script setup lang="ts">
import { computed, ref } from 'vue'
import { INCAPACITATED_OVER } from '@/data/rules'
import { STATE_LABELS, type HealthChange } from '@/logic/character/play'
import { inDanger, stateOf } from '@/logic/character/wounds'
import type { Fight } from '@/logic/encounters/fight'
import { changeHealthOf } from '@/logic/lobby/hostFight'
import type { LobbyPlayer } from '@/logic/lobby/hostState'

// How a player's character is doing in a fight (draft), for the GM: health, wounds, this turn's dice and what they used.
// The GM can change their health: the player's app does it, and it shows in their list, where they can undo it.

const props = defineProps<{
  player: LobbyPlayer
  /** The character's name. */
  name: string
  /** The fight going on. Null: none. */
  fight: Fight | null
}>()

const play = computed(() => (props.player.play?.characterId === props.player.characterId ? props.player.play : null))
const state = computed(() => (play.value ? stateOf(play.value.condition) : 'up'))
const isDown = computed(() => state.value === 'down' || state.value === 'incapacitated')
const rolled = computed(() => !!play.value?.dice.length)
const passed = computed(
  () => props.fight?.initiative.side === 'players' && play.value?.passedAt === props.fight.initiative.nth,
)

function change(what: HealthChange) {
  changeHealthOf(props.player.id, what)
}

const amount = ref<number | ''>('')
const theirRoll = ref<number | ''>('')
/** Not for a spell, or what ignores it. */
const armorCounts = ref(true)
const typed = computed(() => Math.round(Number(amount.value) || 0))

function hit() {
  if (typed.value <= 0) return
  change({ kind: 'hit', damage: typed.value, roll: Number(theirRoll.value) || 0, armor: armorCounts.value })
  amount.value = ''
  theirRoll.value = ''
  armorCounts.value = true
}

function heal() {
  if (typed.value <= 0) return
  change({ kind: 'heal', amount: typed.value })
  amount.value = ''
}

function kill() {
  if (confirm(`A killing blow on ${props.name}: they die, unless someone steps in first. Did it land?`)) change({ kind: 'kill' })
}
</script>

<template>
  <li class="panel stack fight-card" :class="{ gone: !player.connected }">
    <div class="row between wrap">
      <h3>{{ name }}</h3>
      <span class="muted small">{{ player.name }}<template v-if="!player.connected"> · left</template></span>
    </div>
    <p v-if="!play" class="muted small">Waiting for their app…</p>
    <template v-else>
      <div class="row between wrap">
        <span class="fight-health" :class="{ zero: play.condition.health === 0 }">
          <template v-if="state === 'up'">
            <button
              type="button"
              class="small"
              :aria-label="`Take 1 health from ${name}`"
              :disabled="!player.connected"
              @click="change({ kind: 'adjust', by: -1 })"
            >
              −
            </button>
            <strong>{{ play.condition.health }}</strong><span class="muted small">/ {{ play.health }} health<template v-if="play.armor"> · armor {{ play.armor }}</template></span>
            <button
              type="button"
              class="small"
              :aria-label="`Give ${name} 1 health`"
              :disabled="!player.connected || play.condition.health >= play.health"
              @click="change({ kind: 'adjust', by: 1 })"
            >
              +
            </button>
          </template>
          <template v-else>
            <span class="fight-state" :class="`is-${state}`">{{ STATE_LABELS[state] }}</span>
            <template v-if="state !== 'dead'">
              <span class="muted small">Wound</span> <strong>{{ play.condition.wound }}</strong>
              <span v-if="state === 'down'" class="muted small">incapacitated above {{ INCAPACITATED_OVER }}</span>
            </template>
          </template>
        </span>
        <ul v-if="rolled" class="dice fight-dice">
          <li v-for="(die, i) in play.dice" :key="i">
            <span class="die-face" :class="{ spent: die.spent, bonus: die.bonus }" :title="die.locked ? 'Holding a spell' : undefined">
              {{ die.value }}<small>{{ die.locked ? '🔒' : `d${die.size}` }}</small>
            </span>
          </li>
        </ul>
        <span v-else-if="fight && state !== 'dead'" class="muted small">Hasn't rolled yet</span>
        <span v-if="passed" class="muted small">Passed</span>
      </div>

      <p v-if="play.charge.some((c) => c.have) || play.held.length" class="small fight-magic">
        <span v-for="c in play.charge.filter((c) => c.have)" :key="c.color">✨ {{ c.have }}/{{ c.max }} {{ c.color }}</span>
        <span v-for="held in play.held" :key="held.name">🔒 {{ held.name }} ({{ held.value }})</span>
      </p>
      <p v-for="wound in play.condition.severe" :key="wound.id" class="small row wrap">
        Severe wound {{ wound.severity }}
        <button type="button" class="small" :disabled="!player.connected" @click="change({ kind: 'mend', wound: wound.id })">
          Remove
        </button>
      </p>

      <p v-if="play.openDamage" class="small fight-due">{{ play.openDamage }} damage from open wounds when this turn ends</p>
      <ul v-if="play.used.length" class="fight-log small">
        <li v-for="entry in play.used" :key="entry.id">
          <strong>{{ entry.name }}</strong><template v-if="entry.note">: {{ entry.note }}</template>
        </li>
      </ul>

      <template v-if="player.connected">
        <form v-if="state !== 'dead'" class="fight-form small" @submit.prevent="hit">
          <label class="inline">
            Amount
            <input v-model.number="amount" type="number" min="1" class="narrow" />
          </label>
          <label class="inline">
            Their roll
            <input v-model.number="theirRoll" type="number" min="1" class="narrow" />
          </label>
          <label v-if="play.armor" class="inline" title="Not for a spell, or an attack that ignores armor">
            <input v-model="armorCounts" type="checkbox" />
            Armor counts
          </label>
          <button type="submit" class="small" :disabled="typed <= 0">Hit</button>
          <button
            type="button"
            class="small"
            :disabled="typed <= 0"
            :title="isDown ? 'Comes off the wound' : undefined"
            @click="heal"
          >
            Heal
          </button>
        </form>
        <div class="row wrap">
          <button v-if="play.undo" type="button" class="small" @click="change({ kind: 'undo', entry: play.undo.id })">
            Undo: {{ play.undo.name }}
          </button>
          <button v-if="inDanger(play.condition)" type="button" class="small danger" @click="kill">Killing blow…</button>
          <button
            v-if="state === 'incapacitated' && !fight"
            type="button"
            class="small"
            title="No longer out: back up if the wound is healed, or still down"
            @click="change({ kind: 'over' })"
          >
            The combat is over
          </button>
          <button
            v-if="state !== 'up' || play.condition.health < play.health"
            type="button"
            class="small"
            title="Severe wounds stay"
            @click="change({ kind: 'full' })"
          >
            Back to full health
          </button>
        </div>
      </template>
    </template>
  </li>
</template>
