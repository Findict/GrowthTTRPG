<script setup lang="ts">
import { computed } from 'vue'
import { describeWeight } from '@/data/items'
import { ammoOf } from '@/data/weapons'
import { canPay, describeRoll } from '@/logic/character/dice'
import { describeRange, rangeTitle } from '@/data/ranges'
import { cantUse, type FightMarks } from '@/logic/character/marks'
import type { ActionType, Weapon, WeaponAction } from '@/types'

const props = defineProps<{
  weapon: Weapon
  /** Their proficiency in the card's weapon type: it unlocks the actions. */
  level: number
  /** Unspent energy dice. When given, the card shows what you can pay for right now. */
  unspent?: number[]
  /** With `unspent`: how many of what its attacks use up they have. */
  ammoLeft?: number
  opponentRoll?: number | null
  /** With `unspent`: what the fight left, e.g. a crossbow that isn't loaded. */
  marks?: FightMarks
  /** A player who hasn't studied it yet: "it looks like there is more to learn…" */
  moreToLearn?: boolean
}>()

const TYPE_ICON: Record<ActionType, { icon: string; title: string }> = {
  action: { icon: '➡️', title: 'Action. Can also be used as a counteraction' },
  reaction: { icon: '↩️', title: "Reaction: interferes with someone else's action" },
}

const locked = (action: WeaponAction) => action.unlock > props.level
/** What its attacks use up, e.g. arrows: a column of its own. */
const ammo = computed(() => ammoOf(props.weapon))

function availability(action: WeaponAction): string {
  if (!props.unspent) return ''
  if (locked(action)) return '🔒'
  if (ammo.value && action.ammo > (props.ammoLeft ?? Infinity)) return `Needs ${action.ammo} × ${ammo.value.name}`
  const cant = props.marks && cantUse(props.weapon, action, props.marks)
  if (cant) return cant
  const result = canPay(action.roll, props.unspent, props.opponentRoll ?? null)
  if (result === null) return 'Enter their roll'
  return result ? '✅' : '—'
}

function unlockTitle(action: WeaponAction): string {
  return locked(action)
    ? `Unlocks at ${props.weapon.proficiency} ${action.unlock}: you have ${props.level}`
    : `Unlocked at ${props.weapon.proficiency} ${action.unlock}`
}
</script>

<template>
  <div class="weapon-card" :class="weapon.kind">
    <div class="card-head">
      <h3>{{ weapon.name }}</h3>
      <span class="card-kind">{{ weapon.kind === 'shield' ? 'Shield' : 'Weapon' }}</span>
    </div>
    <p class="card-meta small">
      <strong>{{ weapon.proficiency }} {{ level }}</strong>
      · {{ weapon.hands }} {{ weapon.hands === 1 ? 'hand' : 'hands' }}
      · <span class="range" :title="rangeTitle(weapon.range)">Range: {{ describeRange(weapon.range) }}</span>
      <template v-if="weapon.weight"> · {{ describeWeight(weapon.weight) }}</template>
      <span v-if="level === 0" class="error"> · You can't use this yet ({{ weapon.proficiency }} 0)</span>
    </p>
    <!-- On a phone the table is wider than the card: it scrolls sideways -->
    <div class="card-table">
      <table>
        <thead>
          <tr>
            <th>Type</th>
            <th>Action</th>
            <th title="The proficiency it needs">Unlock</th>
            <th>Roll</th>
            <th>Per turn</th>
            <th>Damage</th>
            <th v-if="ammo" title="How many it uses up">{{ ammo.name }}</th>
            <th>Effect</th>
            <th v-if="unspent">Now</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="action in weapon.actions" :key="action.name" :class="{ 'locked-action': locked(action) }">
            <td :title="TYPE_ICON[action.type].title">{{ TYPE_ICON[action.type].icon }}</td>
            <td>
              {{ action.name }}
              <span v-if="action.hidden" class="studied-mark" title="Hidden until studied in downtime">✦</span>
            </td>
            <td class="nowrap" :title="unlockTitle(action)">{{ locked(action) ? '🔒 ' : '' }}{{ action.unlock }}</td>
            <td class="nowrap">{{ describeRoll(action.roll) }}</td>
            <td :title="action.perTurn === 'unlimited' ? 'No limit per turn' : 'Times per turn'">
              {{ action.perTurn === 'unlimited' ? '🔄' : action.perTurn }}
            </td>
            <td :title="action.damage === null ? 'No damage' : 'Damage when it hits'">
              <strong v-if="action.damage !== null">{{ action.damage }}</strong>
              <span v-else class="muted">—</span>
            </td>
            <td v-if="ammo">
              <template v-if="action.ammo">{{ action.ammo }}</template>
              <span v-else class="muted">—</span>
            </td>
            <td>{{ action.effect }}</td>
            <td v-if="unspent">{{ availability(action) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-for="note in weapon.notes ?? []" :key="note" class="card-note small">{{ note }}</p>
    <p v-if="moreToLearn" class="card-note small more-to-learn">It looks like there is more to learn…</p>
  </div>
</template>
