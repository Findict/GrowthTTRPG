<script setup lang="ts">
import { computed } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import TraitChips from '@/components/character/TraitChips.vue'
import { RARITIES } from '@/data/rules'
import { creationTraits, describeRarity, DRAFT_TRAITS, isCurse, TRAITS } from '@/data/traits'
import type { CreationRules } from '@/logic/campaign/campaigns'
import { joined } from '@/logic/lobby/joinState'
import { askReroll, clearReroll } from '@/logic/lobby/receiving'
import {
  describeTraitRules,
  drawTraits,
  hasChoice,
  isDrawn,
  pickCount,
  type TraitRules,
} from '@/logic/rulesets/traitRules'
import type { EntryId, Trait } from '@/types'

type TraitId = EntryId<'traits'>

/**
 * Traits at character creation, the way `rules` says (logic/rulesets/traitRules): the ruleset's, called `rulesName`. `maker`:
 * who makes the character, which says whether they can draw again (see CreationRules). `given`: traits the GM gave
 * in play: left alone here.
 */
const props = defineProps<{ rules: TraitRules; rulesName: string; maker: CreationRules['maker']; given: TraitId[] }>()

/** All the character's traits: the ones from character creation, and any the GM gave. */
const traits = defineModel<TraitId[]>({ required: true })
/** The traits drawn. Null: not drawn yet. Kept by the creator, so it stays while moving between steps. */
const drawn = defineModel<TraitId[] | null>('drawn', { required: true })

const rules = computed<TraitRules>(() => props.rules)
const mode = computed(() => rules.value.mode)
const choice = computed(() => hasChoice(mode.value))
const random = computed(() => isDrawn(mode.value))
const pick = computed(() => pickCount(rules.value))

const picked = computed(() => creationTraits({ traits: traits.value, givenTraits: props.given }))
const isGiven = (id: TraitId) => props.given.includes(id)
const has = (id: TraitId) => picked.value.includes(id)

/** A player in a lobby asks the GM for a new draw; anyone else can draw again as often as they like. */
const reroll = computed(() => (props.maker === 'player' ? joined.value?.reroll ?? null : null))
const canDraw = computed(() => drawn.value === null || props.maker !== 'player' || reroll.value === 'allowed')
const connected = computed(() => joined.value?.status === 'joined')

function draw() {
  if (!canDraw.value) return
  const ids = drawTraits(rules.value, DRAFT_TRAITS).map((trait) => trait.id)
  drawn.value = ids
  // Traits from an earlier draw go, but not the ones the GM gave. With a choice, picks drawn again stay picked.
  const kept = traits.value.filter((id) => !picked.value.includes(id) || (choice.value && ids.includes(id)))
  traits.value = choice.value ? kept : [...kept, ...ids.filter((id) => !kept.includes(id))]
  if (reroll.value === 'allowed') clearReroll()
}

function toggle(trait: Trait) {
  if (!choice.value || isGiven(trait.id)) return
  if (has(trait.id)) traits.value = traits.value.filter((id) => id !== trait.id)
  else if (pick.value !== null && picked.value.length < pick.value) traits.value = [...traits.value, trait.id]
}

/** Grouped by rarity (common first), and by name within each. */
function byRarity(list: readonly Trait[]) {
  return RARITIES.map(({ rarity, label }) => ({
    label,
    traits: list.filter((trait) => trait.rarity === rarity).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.traits.length > 0)
}

const shownGroups = computed(() => {
  if (!random.value) return byRarity(DRAFT_TRAITS)
  const ids = drawn.value ?? []
  return byRarity(DRAFT_TRAITS.filter((trait) => ids.includes(trait.id)))
})

/** Traits the character has that aren't from character creation: the GM gave them in play, e.g. a curse. */
const others = computed(() => TRAITS.filter((trait) => traits.value.includes(trait.id) && !picked.value.includes(trait.id)))

const drawLabel = computed(() => {
  if (drawn.value !== null) return 'Draw again'
  switch (mode.value) {
    case 'random-draft':
      return `Draw ${rules.value.draw} traits`
    case 'total-random':
      return 'Roll for your traits'
    default:
      return choice.value ? 'Draw traits' : 'Draw your traits'
  }
})

const countText = computed(() => {
  if (pick.value !== null) return `Picked ${picked.value.length} of ${pick.value}`
  return drawn.value === null ? 'Not drawn yet' : `${picked.value.length} ${picked.value.length === 1 ? 'trait' : 'traits'}`
})

/** "Your GM has you draw 10 random traits and pick 3." */
const ruleText = computed(() => {
  const what = describeTraitRules(rules.value)
  if (props.maker === 'gm') return `In this campaign, players ${what}. You can draw as often as you like.`
  if (props.maker === 'free') {
    const again = random.value ? ' You can draw again as often as you like.' : ''
    return `With the ${props.rulesName} rules, you ${what}.${again}`
  }
  if (!random.value) return `Your GM has you ${what}.`
  return `Your GM has you ${what}. You draw once: if you want a new draw, ask your GM for a reroll.`
})

function ask() {
  askReroll(drawn.value ?? [])
}
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Traits</h2>
      <span class="muted small">{{ countText }}</span>
    </div>
    <HelpButton title="Traits">
      <p>{{ ruleText }}</p>
      <p v-if="maker === 'free'">In a campaign, your GM says how you get your traits.</p>
      <p>
        From most to least common: Common, Uncommon, Rare, Epic and Legendary. Rarer traits come up less often when
        drawing; traits of the same rarity are all as likely.
      </p>
      <p>Some traits only come in play, when your GM gives them, like a <strong>curse</strong>.</p>
    </HelpButton>

    <div v-if="random" class="row wrap">
      <button v-if="canDraw" type="button" class="primary" @click="draw">{{ drawLabel }}</button>
      <template v-if="maker === 'player' && drawn !== null">
        <button v-if="reroll === null" type="button" :disabled="!connected" @click="ask">Ask your GM for a reroll</button>
        <span v-if="reroll === null && !connected" class="muted small">You can ask once you're connected to the lobby.</span>
        <span v-else-if="reroll === 'asked'" class="muted small" role="status">Asked your GM for a reroll…</span>
        <span v-else-if="reroll === 'allowed'" class="small" role="status">Your GM allowed a reroll: draw again.</span>
        <template v-else-if="reroll === 'refused'">
          <span class="small" role="status">Your GM said no to a reroll.</span>
          <button type="button" class="small" @click="clearReroll">OK</button>
        </template>
      </template>
    </div>
    <p v-if="random && drawn !== null && drawn.length === 0" class="muted">The draw gave you no traits.</p>

    <div v-for="group in shownGroups" :key="group.label">
      <h3>{{ group.label }}</h3>
      <ul class="trait-grid">
        <li v-for="trait in group.traits" :key="trait.id">
          <button
            v-if="choice"
            type="button"
            class="trait"
            :class="[trait.rarity, { selected: has(trait.id), curse: isCurse(trait) }]"
            :disabled="isGiven(trait.id) || (!has(trait.id) && pick !== null && picked.length >= pick)"
            @click="toggle(trait)"
          >
            <span class="row between">
              <strong>{{ trait.name }}</strong>
              <span class="badge">{{ describeRarity(trait) }}</span>
            </span>
            <em>{{ trait.description }}</em>
            <span class="small">{{ trait.effects }}</span>
            <span v-if="isGiven(trait.id)" class="muted small">Given in play</span>
          </button>
          <div v-else class="trait selected" :class="[trait.rarity, { curse: isCurse(trait) }]">
            <span class="row between">
              <strong>{{ trait.name }}</strong>
              <span class="badge">{{ describeRarity(trait) }}</span>
            </span>
            <em>{{ trait.description }}</em>
            <span class="small">{{ trait.effects }}</span>
          </div>
        </li>
      </ul>
    </div>

    <div v-if="others.length" class="stack">
      <h3>Given in play</h3>
      <TraitChips :traits="others" />
    </div>
  </div>
</template>
