<script setup lang="ts">
import { computed, ref } from 'vue'
import { ARMORS } from '@/data/armors'
import { ITEMS } from '@/data/items'
import { labelIn } from '@/data/load'
import { describeRarity, findTrait, isCurse, OBTAINABLE_TRAITS } from '@/data/traits'
import { findCard, FISTS, SHIELD_CARDS, WEAPON_CARDS, WEAPONS } from '@/data/weapons'
import { computeSheet } from '@/logic/character/character'
import { describeThing, inventoryOf, readThing, thingKey, wornThings } from '@/logic/character/inventory'
import { nameOf } from '@/logic/homebrew/homebrew'
import { changeThing, changeTrait } from '@/logic/lobby/hostGiving'
import { MOST_AT_ONCE, type TraitChange } from '@/logic/lobby/protocol'
import WeightPill from '@/components/character/WeightPill.vue'
import type { Character, EntryId, ItemCount, Thing } from '@/types'

// The GM gives the character a player brought something in play: a trait or a curse, a weapon, shield, armor or item, or
// anything else with a name. And takes away what they have: a trait they gave (or lifts a curse), or a thing. The
// player's app makes the change and sends the character back, so the list here shows it once it's done.

const props = defineProps<{ playerId: string; character: Character }>()

/** What's picked: "traits:<id>", "weapons:<id>", "armors:<id>" or "items:<id>". */
const picked = ref('')
/** How many of it. */
const howMany = ref(1)
/** Whether what comes with the weapon picked, e.g. arrows, is given too. */
const andBundle = ref(true)
/** Something that isn't in the data. */
const other = ref('')
const status = ref('')

const held = computed(() => props.character.traits)
const given = computed(() => props.character.givenTraits ?? [])
const sheet = computed(() => computeSheet(props.character))

const byName = <T extends { name: string }>(list: readonly T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name))

/** Everything there is to give, by kind. Obtainable traits they don't have yet: traits, then curses. */
const choices = computed(() => {
  const traits = OBTAINABLE_TRAITS.filter((trait) => !held.value.includes(trait.id)).map((trait) => ({
    value: `traits:${trait.id}`,
    label: `${labelIn(trait, OBTAINABLE_TRAITS)} (${describeRarity(trait)})`,
    curse: isCurse(trait),
  }))
  const things = (kind: 'weapons' | 'armors' | 'items', list: readonly { id: string; name: string }[], all = list) =>
    byName(list).map((entry) => ({ value: `${kind}:${entry.id}`, label: labelIn(entry, all) }))
  return [
    { label: 'Items', options: things('items', ITEMS) },
    { label: 'Weapons', options: things('weapons', WEAPON_CARDS.filter((card) => card.id !== FISTS), WEAPONS) },
    { label: 'Shields', options: things('weapons', SHIELD_CARDS, WEAPONS) },
    { label: 'Armor', options: things('armors', ARMORS) },
    { label: 'Traits', options: traits.filter((trait) => !trait.curse) },
    { label: 'Curses', options: traits.filter((trait) => trait.curse) },
  ].filter((group) => group.options.length > 0)
})

/** What can be taken away: every curse they have (lifted), and the other traits the GM gave (taken back). */
const takeable = computed(() =>
  held.value
    .map((id) => ({ id, trait: findTrait(id) }))
    .filter(({ id, trait }) => (trait && isCurse(trait)) || given.value.includes(id))
    .map(({ id, trait }) => ({ id, trait, change: (trait && isCurse(trait) ? 'lift' : 'take') as TraitChange })),
)

/** Everything they have with them. */
const things = computed(() => [
  ...wornThings(props.character).map(({ slot, thing }) => ({ key: slot as string, thing, count: 1, worn: true, info: describeThing(thing) })),
  ...inventoryOf(props.character).map((thing) => ({ key: thingKey(thing), thing, count: thing.count, worn: false, info: describeThing(thing) })),
])

const who = computed(() => props.character.name || 'them')

function say(done: boolean, what: string) {
  status.value = done ? `${what}: it shows here once their app has it.` : "Couldn't: they're not connected."
}

function sendTrait(change: TraitChange, trait: EntryId<'traits'>): boolean {
  const done = changeTrait(props.playerId, change, trait)
  const name = nameOf('traits', trait)
  say(done, change === 'give' ? `Gave ${who.value} ${name}` : change === 'lift' ? `Lifted ${name}` : `Took back ${name}`)
  return done
}

/** "20 × Arrow" */
const counted = (thing: Thing, count: number) => `${count > 1 ? `${count} × ` : ''}${describeThing(thing).name}`
const itemsOf = (bundle: ItemCount[]) => bundle.map(({ id, count }) => ({ thing: { kind: 'items', id } as Thing, count }))

/** What comes with the weapon or shield picked. */
const bundle = computed(() => {
  const [kind, id] = picked.value.split(':')
  return kind === 'weapons' ? itemsOf(findCard(id as EntryId<'weapons'>)?.bundle ?? []) : []
})

function sendThing(change: 'give' | 'take', thing: Thing, count = 1, also: { thing: Thing; count: number }[] = []): boolean {
  const all = [{ thing, count }, ...also]
  const done = all.every((one) => changeThing(props.playerId, change, one.thing, null, one.count))
  say(done, `${change === 'give' ? `Gave ${who.value}` : 'Took'} ${all.map((one) => counted(one.thing, one.count)).join(', ')}`)
  return done
}

function give() {
  const [kind, id] = picked.value.split(':')
  const thing = readThing({ kind, id })
  const count = Math.min(MOST_AT_ONCE, Math.max(1, Math.round(Number(howMany.value)) || 1))
  const also = andBundle.value ? bundle.value.map((one) => ({ ...one, count: one.count * count })) : []
  const done = kind === 'traits' ? sendTrait('give', id as EntryId<'traits'>) : thing !== null && sendThing('give', thing, count, also)
  if (!done) return
  picked.value = ''
  howMany.value = 1
  andBundle.value = true
}

function giveOther() {
  const thing = readThing({ kind: 'other', name: other.value })
  if (thing && sendThing('give', thing)) other.value = ''
}
</script>

<template>
  <div class="give-menu stack">
    <div class="row wrap">
      <label class="inline small">
        Give
        <select v-model="picked">
          <option value="">Pick one</option>
          <optgroup v-for="group in choices" :key="group.label" :label="group.label">
            <option v-for="option in group.options" :key="option.value" :value="option.value">{{ option.label }}</option>
          </optgroup>
        </select>
      </label>
      <label v-if="picked && !picked.startsWith('traits:')" class="inline small">
        How many
        <input v-model.number="howMany" type="number" min="1" :max="MOST_AT_ONCE" class="narrow" @keydown.enter.prevent="give" />
      </label>
      <label v-if="bundle.length" class="inline small">
        <input v-model="andBundle" type="checkbox" />
        With {{ bundle.map((one) => counted(one.thing, one.count)).join(', ') }}
      </label>
      <button type="button" class="small" :disabled="!picked" @click="give">Give</button>
    </div>
    <form class="row wrap" @submit.prevent="giveOther">
      <label class="inline small">
        Or anything else
        <input v-model="other" maxlength="80" placeholder="12 silver coins" />
      </label>
      <button type="submit" class="small" :disabled="!other.trim()">Give</button>
    </form>
    <p v-if="status" class="muted small" role="status">{{ status }}</p>
    <ul v-if="takeable.length" class="plain stack give-held">
      <li v-for="item in takeable" :key="item.id" class="row wrap">
        <span class="chip" :class="[item.trait?.rarity, { curse: item.change === 'lift' }]">{{ nameOf('traits', item.id) }}</span>
        <span class="muted small">{{ item.change === 'lift' ? 'Curse' : 'You gave it' }}</span>
        <button type="button" class="small" @click="sendTrait(item.change, item.id)">
          {{ item.change === 'lift' ? 'Lift the curse' : 'Take it back' }}
        </button>
      </li>
    </ul>
    <div class="row wrap">
      <strong class="small">Has with them</strong>
      <WeightPill :sheet="sheet" />
    </div>
    <ul class="plain stack give-held">
      <li v-for="item in things" :key="item.key" class="row wrap">
        <span>{{ item.info.icon }} {{ item.count > 1 ? `${item.count} × ` : '' }}{{ item.info.name }}</span>
        <span v-if="item.worn" class="muted small">Equipped</span>
        <button type="button" class="small" @click="sendThing('take', item.thing)">{{ item.count > 1 ? 'Take one' : 'Take it' }}</button>
      </li>
    </ul>
  </div>
</template>
