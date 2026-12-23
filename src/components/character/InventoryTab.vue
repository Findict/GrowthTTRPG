<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import WeaponCard from './WeaponCard.vue'
import WeightPill from './WeightPill.vue'
import { describeWeight, showWeight } from '@/data/items'
import { findCard, moreToLearn, visibleActions } from '@/data/weapons'
import { copyCharacter } from '@/logic/character/character'
import {
  cantEquip,
  describeThing,
  equip,
  inventoryOf,
  isTooHeavy,
  putAway,
  slotOf,
  takeThing,
  thingKey,
  wornThings,
  type Slot,
} from '@/logic/character/inventory'
import { useWeaponState } from '@/logic/character/playState'
import { fightOf, othersOf } from '@/logic/lobby/joinFight'
import { handTo } from '@/logic/lobby/receiving'
import type { Character, CharacterSheet, Thing } from '@/types'

// Everything a character has: what they wear and hold first, then the rest. In play, the player changes what they wear
// and hold, drops things, and hands them to someone else in the lobby. The GM gives things from there too.

const props = defineProps<{
  character: Character
  sheet: CharacterSheet
  /** The player's own character, in play. */
  editable?: boolean
}>()
const emit = defineEmits<{ change: [character: Character] }>()

const worn = computed(() =>
  wornThings(props.character).map(({ slot, thing }) => ({ key: `${slot}/${thingKey(thing)}`, slot, thing, count: 1, info: describeThing(thing) })),
)
const carried = computed(() =>
  inventoryOf(props.character)
    .map((thing) => ({ key: thingKey(thing), slot: null, thing, count: thing.count, info: describeThing(thing) }))
    .sort((a, b) => a.info.name.localeCompare(b.info.name)),
)
const tooMuch = computed(() => props.sheet.weight - props.sheet.maxWeight)

/** Switching in a fight takes dice (Rules/Equipment/Weapons): not from here. */
const fighting = computed(() => fightOf(props.character.id) !== null)
const why = (thing: Thing) => (fighting.value ? 'Not during a fight' : (cantEquip(props.character, thing) ?? undefined))

/** The others in the lobby, to hand something to. */
const others = computed(() => (props.editable ? (othersOf(props.character.id) ?? []) : []))

function change(apply: (character: Character) => void) {
  const copy = copyCharacter(props.character)
  apply(copy)
  emit('change', copy)
}

/** A weapon dropped or sheathed in a fight (Play tab) was the one before. */
function changeGear(slot: Slot | null, apply: (character: Character) => void) {
  change(apply)
  if (slot === 'weapon' || slot === 'shield') useWeaponState(props.character.id).value = 'hand'
}

function drop(thing: Thing, name: string) {
  if (confirm(`Drop ${name}? It's gone for good.`)) change((character) => takeThing(character, thing))
}

/** Handed over: until it's gone, which the GM's app does, nothing else is. */
const handing = ref(false)
watch(
  () => props.character,
  () => (handing.value = false),
)
function hand(thing: Thing, event: Event) {
  const select = event.target as HTMLSelectElement
  const to = select.value
  select.value = ''
  if (!to) return
  handing.value = true
  setTimeout(() => (handing.value = false), 3000)
  handTo(to, thing)
}

// ---------- A weapon or shield's card, to look at before using it ----------

const openCard = ref<string | null>(null)
function cardOf(thing: Thing) {
  const card = thing.kind === 'weapons' ? findCard(thing.id) : null
  if (!card) return null
  const studied = props.character.studiedWeapons
  return {
    weapon: { ...card, actions: visibleActions(card, studied) },
    level: props.sheet.proficiencies[card.proficiency] ?? 0,
    moreToLearn: moreToLearn(card, studied),
  }
}
</script>

<template>
  <div class="panel stack inventory">
    <div class="panel-head">
      <h2>Inventory</h2>
      <WeightPill :sheet="sheet" />
    </div>
    <HelpButton title="Inventory">
      <p>
        You can carry as much weight as your <strong>Strength</strong>: {{ sheet.maxWeight }}. What you wear and hold
        counts too. Most things weigh nothing.
      </p>
      <p>You have one weapon at hand, a shield next to a 1-hand weapon, and one armor. The rest stays in here.</p>
      <p v-if="editable">In a lobby, you can hand things to the others. What you drop is gone.</p>
    </HelpButton>
    <p v-if="tooMuch > 0" class="error small">That's {{ showWeight(tooMuch) }} more than you can carry.</p>

    <template v-for="group in [{ title: 'Equipped', rows: worn }, { title: 'Carried', rows: carried }]" :key="group.title">
      <h3>{{ group.title }}</h3>
      <p v-if="group.rows.length === 0" class="muted small">Nothing.</p>
      <ul class="plain inventory-list">
        <li v-for="row in group.rows" :key="row.key">
          <div class="inventory-row">
            <span class="inventory-icon" aria-hidden="true">{{ row.info.icon }}</span>
            <div class="grow">
              <button
                v-if="cardOf(row.thing)"
                type="button"
                class="link-button inventory-name"
                :aria-expanded="openCard === row.key"
                @click="openCard = openCard === row.key ? null : row.key"
              >
                {{ row.count > 1 ? `${row.count} × ` : '' }}{{ row.info.name }}
              </button>
              <strong v-else class="inventory-name">{{ row.count > 1 ? `${row.count} × ` : '' }}{{ row.info.name }}</strong>
              <p v-if="row.info.description" class="muted small">{{ row.info.description }}</p>
            </div>
            <span v-if="row.info.weight" class="muted small nowrap">{{ describeWeight(row.info.weight * row.count) }}</span>
            <span v-if="editable" class="inventory-actions">
              <button
                v-if="row.slot"
                type="button"
                class="small"
                :disabled="fighting"
                :title="fighting ? 'Not during a fight' : undefined"
                @click="changeGear(row.slot, (c) => row.slot && putAway(c, row.slot))"
              >
                Put away
              </button>
              <template v-else>
                <button
                  v-if="slotOf(row.thing)"
                  type="button"
                  class="small"
                  :disabled="why(row.thing) !== undefined"
                  :title="why(row.thing)"
                  @click="changeGear(slotOf(row.thing), (c) => equip(c, row.thing))"
                >
                  Equip
                </button>
                <select
                  v-if="others.length"
                  class="small"
                  value=""
                  :aria-label="`Give ${row.info.name} to`"
                  :disabled="handing"
                  @change="hand(row.thing, $event)"
                >
                  <option value="">Give to…</option>
                  <option
                    v-for="other in others"
                    :key="other.characterId"
                    :value="other.characterId"
                    :disabled="isTooHeavy(row.info.weight, other.room)"
                  >
                    {{ other.name }}{{ isTooHeavy(row.info.weight, other.room) ? ' (too heavy)' : '' }}
                  </option>
                </select>
                <button type="button" class="small" @click="drop(row.thing, row.info.name)">Drop</button>
              </template>
            </span>
          </div>
          <WeaponCard v-if="openCard === row.key && cardOf(row.thing)" v-bind="cardOf(row.thing)!" />
        </li>
      </ul>
    </template>
  </div>
</template>
