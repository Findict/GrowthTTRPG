<script setup lang="ts">
import { canPay, describeRoll } from '@/logic/character/dice'
import type { ActionType, Weapon, WeaponAction, WeaponRange } from '@/types'

const props = defineProps<{
  weapon: Weapon
  /** Their proficiency in the card's weapon type: it unlocks the actions. */
  level: number
  /** Unspent energy dice. When given, the card shows what you can pay for right now. */
  unspent?: number[]
  opponentRoll?: number | null
  /** A player who hasn't studied it yet: "it looks like there is more to learn…" */
  moreToLearn?: boolean
}>()

const TYPE_ICON: Record<ActionType, { icon: string; title: string }> = {
  action: { icon: '➡️', title: 'Action. Can also be used as a counteraction' },
  reaction: { icon: '↩️', title: "Reaction: interferes with someone else's action" },
}

/** From Rules/Equipment/Weapons#Range. */
const RANGE_TITLE: Record<WeaponRange, string> = {
  close: 'Someone right next to you',
  reach: 'One step further: past an ally, or someone moving in',
  short: 'Across a room or a small clearing',
  long: 'As far as you can see clearly',
}

const locked = (action: WeaponAction) => action.unlock > props.level

function availability(action: WeaponAction): string {
  if (!props.unspent) return ''
  if (locked(action)) return '🔒'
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
      · <span class="range" :title="RANGE_TITLE[weapon.range]">Range: {{ weapon.range }}</span>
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
