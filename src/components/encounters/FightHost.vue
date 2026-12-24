<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import EnemyCard, { type PlayerStrike } from './EnemyCard.vue'
import FightExperience from './FightExperience.vue'
import FighterCard from './FighterCard.vue'
import OpenShots from './OpenShots.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import {
  bringIn,
  inFight as enemiesIn,
  nextTurn,
  setInitiative,
  startFight,
  stateOfEnemy,
  type Fight,
  type FightEnemy,
} from '@/logic/encounters/fight'
import { enemyNumber } from '@/logic/encounters/encounters'
import { moveInitiative, type Side } from '@/logic/encounters/initiative'
import { nameOf } from '@/logic/homebrew/homebrew'
import { closeTurn, openAttacks, turnOver } from '@/logic/lobby/hostFight'
import { hosted } from '@/logic/lobby/hostState'

// Running a fight (draft), in the GM's lobby: started from one of the campaign's encounters. Who has the initiative, the
// players' characters and how they're doing, and a card for each enemy. Without a fight, the characters are still here:
// their health too.

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ prepare: [] }>()

const { setFight, changeFight } = useCampaigns()

const fight = computed(() => props.campaign.fight)
const encounters = computed(() => props.campaign.encounters)
const encounterId = ref('')
const chosen = computed(() => encounters.value.find((encounter) => encounter.id === encounterId.value))

/** The enemies left out for now, by id: reinforcements, or ones the party avoided. */
const leftOut = ref<string[]>([])
const first = ref<Side>('players')
/** The side without the initiative didn't see it coming. */
const surprise = ref(false)
watch(encounterId, () => {
  leftOut.value = []
  first.value = 'players'
  surprise.value = false
})

/** The encounter's enemies, by the name they'll go by in the fight. */
const lineup = computed(() => {
  const counts = new Map<string, number>()
  return (chosen.value?.enemies ?? []).map(({ id, name, creature }) => {
    const nth = counts.get(creature) ?? 0
    counts.set(creature, nth + 1)
    return { id, name: name || enemyNumber(nameOf('creatures', creature), nth) }
  })
})

function toggle(id: string) {
  leftOut.value = leftOut.value.includes(id) ? leftOut.value.filter((other) => other !== id) : [...leftOut.value, id]
}

function start() {
  if (chosen.value) setFight(props.campaign.id, startFight(chosen.value, first.value, leftOut.value, surprise.value))
}

/** Asking what experience it gives, before it ends. */
const ending = ref(false)

function end() {
  ending.value = false
  changeFight(props.campaign.id, closeTurn)
  setFight(props.campaign.id, null)
  encounterId.value = ''
}

/** What's still open this turn: attacks a player or the GM hasn't answered. */
const stillOpen = computed(() => [
  ...openAttacks().map((sent) => `${sent.who}: ${sent.attack.from}'s ${sent.attack.name}`),
  ...(fight.value?.enemies ?? []).flatMap((enemy) => enemy.incoming.map((shot) => `${enemy.name}: ${shot.name}`)),
])

function newTurn() {
  const open = stillOpen.value
  if (open.length && !confirm(`Not answered yet:\n${open.join('\n')}\n\nStart a new turn without them?`)) return
  changeFight(props.campaign.id, (running) => {
    closeTurn(running)
    nextTurn(running)
  })
}

function changeEnemy(id: string, apply: (enemy: FightEnemy, running: Fight) => void) {
  changeFight(props.campaign.id, (running) => {
    const enemy = running.enemies.find((other) => other.id === id)
    if (enemy) apply(enemy, running)
  })
}

// ---------- The initiative: it moves by itself (logic/lobby/hostFight), and the GM can always change it ----------

const SIDES: { side: Side; label: string }[] = [
  { side: 'players', label: 'Players' },
  { side: 'enemies', label: 'Enemies' },
]

function giveInitiative(side: Side) {
  changeFight(props.campaign.id, (running) => setInitiative(running, moveInitiative(running.initiative, side)))
}

function passEnemies() {
  changeFight(props.campaign.id, (running) => {
    running.initiative = { ...running.initiative, enemiesPass: true }
  })
}

// ---------- The players' characters ----------

const characterOf = (id: string | null) => props.campaign.characters.find((copy) => copy.character.id === id)?.character

const fighters = computed(() =>
  (hosted.value?.players ?? [])
    .filter((player) => player.characterId !== null)
    .map((player) => {
      const character = characterOf(player.characterId)
      return { player, character, name: character?.name || 'Unnamed' }
    }),
)

const targets = computed(() =>
  fighters.value.filter(({ player }) => player.connected).map(({ player, name }) => ({ playerId: player.id, name })),
)

/** What the players used this turn that can hit an enemy, and didn't aim at one themselves. The latest first. */
const strikes = computed<PlayerStrike[]>(() =>
  fighters.value
    .flatMap(({ player, name }) =>
      (player.play?.fight && player.play.fight.turn === fight.value?.turn ? player.play.used : []).map((entry) => ({
        key: `${player.id}/${entry.id}`,
        name: `${name}: ${entry.name}`,
        strike: entry.strike,
      })),
    )
    .filter((entry): entry is PlayerStrike => entry.strike !== null)
    .reverse(),
)

const inFight = computed(() => (fight.value ? enemiesIn(fight.value) : []))
const waiting = computed(() => fight.value?.enemies.filter((enemy) => enemy.waiting) ?? [])
const standing = computed(() => inFight.value.filter((enemy) => stateOfEnemy(enemy) === 'up').length)
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>{{ fight ? `Fight: ${fight.name || 'Untitled'}` : 'Fight' }}</h2>
      <span class="muted small">{{ fight ? `Turn ${fight.turn}` : 'Draft' }}</span>
    </div>
    <HelpButton title="Running a fight" wide>
      <p>
        Start one of the campaign's encounters. Every enemy gets a card with its health, its dice and what it can do.
        <strong>New turn</strong> rolls the enemies' dice, and tells the players to roll theirs. What severe wounds do when
        a turn ends happens by itself.
      </p>
      <p>
        <strong>Initiative:</strong> the side that has it acts. The other side can only react, or attack back with one
        action when an attack isn't stopped. It moves by itself: to a side that stops an attack, and away from one that
        passes or runs out of dice. A side that's <strong>surprised</strong> can't react until it gets the initiative, or until the
        second turn. It stays where it is when the turn ends. You can always change it by hand.
      </p>
      <p>
        <strong>Enemies:</strong> each action shows the dice that can pay for it: click some to use it. Then aim it at a
        character: it shows on their Play tab, with its roll, and they defend or take the hit.
      </p>
      <p>
        <strong>Getting hit:</strong> players aim at an enemy themselves. An attack it can still stop waits for you on
        top: pick a reaction, or let it land. One it can't stop lands by itself, and a spell's saving throw is rolled for you.
        By hand: pick what a player used under "Hit by…", or type the damage and their roll.
      </p>
      <p>
        <strong>Who's in it:</strong> untick an enemy before the start to leave it out, and bring it in whenever you like.
        Any enemy can leave the fight too, e.g. when it runs.
      </p>
      <p>
        <strong>Characters:</strong> you see their health, dice and what they used. Hitting or healing one changes it on
        their own device, where they can undo it.
      </p>
      <p>
        <strong>At 0 health</strong> an enemy is down, with a wound, just like a character. Once they're all down you can
        end the fight there, and give experience: everyone gets as much, divided over the proficiencies you tick. That also ends it for characters who are incapacitated: back up if their wound is healed, or
        still down.
      </p>
    </HelpButton>

    <template v-if="!fight">
      <div class="row wrap encounter-add">
        <label class="grow">
          Encounter
          <select v-model="encounterId">
            <option value="">{{ encounters.length ? 'Pick an encounter…' : 'No encounters yet' }}</option>
            <option v-for="encounter in encounters" :key="encounter.id" :value="encounter.id">
              {{ encounter.name || 'Untitled' }} ({{ encounter.enemies.length }}
              {{ encounter.enemies.length === 1 ? 'enemy' : 'enemies' }})
            </option>
          </select>
        </label>
        <button type="button" @click="emit('prepare')">Prepare encounters</button>
      </div>
      <template v-if="lineup.length">
        <fieldset class="row wrap fight-choice">
          <legend>In the fight from the start</legend>
          <label v-for="enemy in lineup" :key="enemy.id" class="inline">
            <input type="checkbox" :checked="!leftOut.includes(enemy.id)" @change="toggle(enemy.id)" />
            {{ enemy.name }}
          </label>
        </fieldset>
        <fieldset class="row wrap fight-choice">
          <legend>Initiative</legend>
          <label v-for="{ side, label } in SIDES" :key="side" class="inline">
            <input v-model="first" type="radio" name="initiative" :value="side" />
            {{ label }}
          </label>
          <label class="inline" title="They can't react until they get the initiative, or until the second turn">
            <input v-model="surprise" type="checkbox" />
            {{ first === 'players' ? 'The enemies are' : 'The players are' }} surprised
          </label>
        </fieldset>
        <div class="row">
          <button type="button" class="primary" @click="start">Start the fight</button>
        </div>
      </template>
    </template>
    <template v-else>
      <div v-if="inFight.length && standing === 0" class="incoming-attack outgoing-attack" role="status">
        <strong>Every enemy is down</strong>
        <button v-if="!ending" type="button" class="small primary" @click="ending = true">End the fight</button>
      </div>
      <FightExperience v-if="ending" :fight="fight" :fighters="fighters" @end="end" @cancel="ending = false" />
      <div class="row between wrap">
        <div class="row wrap initiative" role="group" aria-label="Initiative">
          <span class="muted small">Initiative</span>
          <span class="row tight">
            <button
              v-for="{ side, label } in SIDES"
              :key="side"
              type="button"
              class="small"
              :class="{ active: fight.initiative.side === side }"
              :aria-pressed="fight.initiative.side === side"
              @click="giveInitiative(side)"
            >
              {{ label }}
            </button>
          </span>
          <button v-if="fight.initiative.side === 'enemies' && !turnOver" type="button" class="small" @click="passEnemies">Pass</button>
          <span v-if="fight.initiative.surprise" class="small fight-due">
            {{ fight.initiative.side === 'players' ? 'The enemies are' : 'The players are' }} surprised: no reactions yet
          </span>
          <span v-if="turnOver" class="small fight-due">Both sides are done</span>
        </div>
        <div class="row wrap">
          <button type="button" :class="{ primary: turnOver }" @click="newTurn">New turn</button>
          <button v-if="!inFight.length || standing > 0" type="button" class="small" @click="ending = true">End the fight</button>
        </div>
      </div>
      <OpenShots :fight="fight" :fighters="fighters" @change="changeEnemy" />
      <details v-if="fight.setup || fight.notes" class="small">
        <summary>What happens, and your notes</summary>
        <p v-if="fight.setup" class="fight-text">{{ fight.setup }}</p>
        <p v-if="fight.notes" class="fight-text">{{ fight.notes }}</p>
      </details>
    </template>

    <template v-if="fighters.length">
      <h3>Characters</h3>
      <ul class="fight-cards">
        <FighterCard v-for="{ player, name } in fighters" :key="player.id" :player="player" :name="name" :fight="fight" />
      </ul>
    </template>

    <template v-if="fight">
      <h3>Enemies <span class="muted small">{{ standing }} of {{ inFight.length }} standing</span></h3>
      <div v-if="waiting.length" class="row wrap small">
        <span class="muted">Not in the fight:</span>
        <button v-for="enemy in waiting" :key="enemy.id" type="button" class="small" @click="changeEnemy(enemy.id, (e) => bringIn(e, true))">
          + {{ enemy.name }}
        </button>
      </div>
      <ul class="fight-cards">
        <EnemyCard
          v-for="enemy in inFight"
          :key="enemy.id"
          :fight="fight"
          :enemy="enemy"
          :strikes="strikes"
          :targets="targets"
          @change="(apply) => changeEnemy(enemy.id, apply)"
        />
      </ul>
    </template>
  </div>
</template>
