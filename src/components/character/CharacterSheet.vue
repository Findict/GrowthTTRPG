<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import PlayTab from './play/PlayTab.vue' // Play tab (draft)
import ProficiencyBlock from './ProficiencyBlock.vue'
import SpellCard from './SpellCard.vue'
import MagicDiamond from './MagicDiamond.vue'
import StatRow from './StatRow.vue'
import TraitChips from './TraitChips.vue'
import WeaponCard from './WeaponCard.vue'
import { findSpell, missingNeeds } from '@/data/spells'
import { computeSheet } from '@/logic/character/character'
import { describeDice, rollDie } from '@/logic/character/dice'
import type { Character, RolledDie } from '@/types'

const props = defineProps<{
  character: Character
  /** Someone else's character, e.g. the GM's copy: no editing, and no Play tab. */
  viewOnly?: boolean
  /** No Play tab, e.g. for a GM's ready-to-go character, or a player's draft. */
  noPlay?: boolean
  /** In play: only its name can change. Rename takes the place of Edit. */
  renameOnly?: boolean
  /** The back button's text. */
  backLabel?: string
  /** Shown above the sheet, e.g. whose copy it is. */
  note?: string
}>()
const emit = defineEmits<{ edit: []; rename: [name: string]; back: [] }>()

/** The new name, while renaming. Null: not renaming. */
const newName = ref<string | null>(null)
function saveName() {
  const name = newName.value?.trim()
  if (name) emit('rename', name)
  newName.value = null
}

const sheet = computed(() => computeSheet(props.character))

type Tab = 'basics' | 'equipment' | 'magic' | 'play'
const ALL_TABS: { id: Tab; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'magic', label: 'Magic' },
  { id: 'play', label: 'Play' }, // Play tab (draft)
]
const showPlay = computed(() => !props.viewOnly && !props.noPlay)
const TABS = computed(() => (showPlay.value ? ALL_TABS : ALL_TABS.filter((t) => t.id !== 'play')))
const tab = ref<Tab>('basics')

// Kept when switching tabs, so a turn isn't lost. The Play tab uses the same dice.
const rolled = ref<RolledDie[]>([])
const opponentRoll = ref<number | null>(null)

/** Start of a turn: roll all energy dice. */
function rollEnergy() {
  rolled.value = [
    ...props.character.dice.map((size) => ({ size, value: rollDie(size), spent: false, bonus: false })),
    ...sheet.value.bonusDice.map((size) => ({ size, value: rollDie(size), spent: false, bonus: true })),
  ]
}

const unspent = computed(() => rolled.value.filter((die) => !die.spent).map((die) => die.value))

/** Whether any card has a roll that depends on the opponent's, like a parry or a block. */
const needsOpponentRoll = computed(() =>
  sheet.value.cards.some(({ card }) => card.actions.some((action) => action.roll.opponentPlus !== undefined)),
)

function onOpponentInput(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  opponentRoll.value = Number.isFinite(value) && value > 0 ? value : null
}

const emptySpellSlots = computed(() => Math.max(0, sheet.value.spellSlots - sheet.value.spells.length))
/** Spells they know but haven't prepared, and spells they're learning in downtime. */
const unprepared = computed(() =>
  sheet.value.known.filter((spell) => !sheet.value.spells.includes(spell)).map((spell) => spell.name),
)
const learning = computed(() =>
  Object.entries(props.character.learning ?? {}).map(([name, progress]) => ({
    name,
    progress,
    time: findSpell(name)?.learnTime ?? '?',
  })),
)

/** Each held spell, with what the character is missing to hold it (empty when they have it all). */
const heldSpells = computed(() =>
  sheet.value.spells.map((spell) => ({ spell, missing: missingNeeds(spell, sheet.value) })),
)
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← {{ backLabel ?? 'All characters' }}</button>
      <template v-if="!viewOnly">
        <button v-if="!renameOnly" @click="emit('edit')">Edit</button>
        <button v-else-if="newName === null" @click="newName = character.name">Rename</button>
      </template>
    </div>
    <form v-if="renameOnly && newName !== null" class="panel row wrap rename-form" @submit.prevent="saveName">
      <label class="grow">
        Name
        <input v-model="newName" maxlength="60" placeholder="Name" />
      </label>
      <button type="submit" class="primary" :disabled="!newName.trim()">Save</button>
      <button type="button" @click="newName = null">Cancel</button>
    </form>
    <p v-if="note" class="muted small sheet-note">{{ note }}</p>

    <!-- Always visible: who they are, their levels, traits and stats -->
    <header class="panel sheet-header">
      <div class="sheet-identity">
        <div class="name-row">
          <h1>{{ character.name }}</h1>
          <InfoTip as="span" class="level-badge" :aria-label="`Level ${character.levels}`">
            {{ character.levels }}
            <template #tip>
              <p class="tip-title">Level {{ character.levels }}</p>
              <p>
                Buys your energy dice ({{ describeDice(character.dice) }}) and lets you prepare
                {{ sheet.spellSlots }} {{ sheet.spellSlots === 1 ? 'spell' : 'spells' }}.
              </p>
            </template>
          </InfoTip>
        </div>
        <div class="muted">
          {{ character.species }}
          <template v-for="background in sheet.backgrounds" :key="background.kind">
            ·
            <InfoTip as="span" class="background-name">
              {{ background.name }}
              <template #tip>
                <p class="tip-title">{{ background.name }}</p>
                <p class="tip-muted">
                  {{ background.kind === 'childhood' ? 'Childhood' : 'Young adult' }}. {{ background.description }}
                </p>
                <p>{{ background.effects }}</p>
              </template>
            </InfoTip>
          </template>
        </div>
        <TraitChips :traits="sheet.traits" />
      </div>
      <div class="stats-and-magic">
        <StatRow :sheet="sheet" class="compact" />
        <MagicDiamond :values="sheet.magic" :sources="sheet.sources" caption="Magic" />
      </div>
    </header>

    <nav class="tabs" role="tablist" aria-label="Character sheet">
      <button
        v-for="t in TABS"
        :key="t.id"
        role="tab"
        :aria-selected="tab === t.id"
        :class="{ active: tab === t.id }"
        @click="tab = t.id"
      >
        {{ t.label }}
        <span v-if="t.id === 'magic' && sheet.spellSlots > 0" class="tab-count">
          {{ sheet.spells.length }}/{{ sheet.spellSlots }}
        </span>
        <span v-if="t.id === 'play'" class="tab-count">draft</span><!-- Play tab (draft) -->
      </button>
    </nav>

    <!-- Play tab (draft): everything for live play on one page. Kept alive, so health and this turn's uses survive switching tabs. -->
    <KeepAlive>
      <PlayTab
        v-if="tab === 'play' && showPlay"
        :character="character"
        :sheet="sheet"
        :rolled="rolled"
        :opponent-roll="opponentRoll"
        @roll="rollEnergy"
        @update:opponent-roll="opponentRoll = $event"
      />
    </KeepAlive>

    <!-- Basics: proficiencies -->
    <div v-if="tab === 'basics'" class="stack" role="tabpanel">
      <ProficiencyBlock :sheet="sheet" />
    </div>

    <!-- Equipment: rolling dice, and the cards you fight with -->
    <div v-else-if="tab === 'equipment'" class="stack" role="tabpanel">
      <div class="panel stack">
        <div class="panel-head">
          <h2>Energy dice</h2>
          <span class="muted small">
            {{ describeDice(character.dice) }}<span v-if="sheet.bonusDice.length"> + {{ describeDice(sheet.bonusDice) }}</span>
          </span>
        </div>
        <HelpButton title="Energy dice">
          <p>Your energy for the turn, bought with your levels. At the start of every turn, everyone rolls their energy dice at the same time.</p>
          <p>Actions on your cards cost dice. <strong>Click a die to spend it</strong>, and click it again to take it back. Each die can be used once per turn.</p>
          <p>Dashed dice come from traits.</p>
        </HelpButton>
        <div>
          <button class="primary" @click="rollEnergy">{{ rolled.length ? 'New turn: roll again' : 'Roll energy dice' }}</button>
        </div>
        <ul v-if="rolled.length" class="dice">
          <li v-for="(die, i) in rolled" :key="i">
            <button
              class="die-face rolled"
              :class="{ spent: die.spent, bonus: die.bonus }"
              :title="
                die.locked
                  ? 'Locked: holding a spell (see the Play tab)'
                  : die.spent
                    ? 'Spent. Click to take it back'
                    : 'Click to spend'
              "
              @click="die.locked || (die.spent = !die.spent)"
            >
              {{ die.value }}<small>d{{ die.size }}</small>
            </button>
          </li>
        </ul>
      </div>

      <div class="panel stack">
        <div class="panel-head">
          <h2>Equipment</h2>
        </div>
        <HelpButton title="Equipment" wide>
          <p>
            <strong>What goes here:</strong> one weapon card, plus a shield if the weapon takes 1 hand. Armor will go
            here too, once it's written.
            <template v-if="renameOnly">They're fixed while it's in play, for now.</template>
            <template v-else-if="!viewOnly">Change them with Edit.</template>
          </p>
          <p><strong>How weapons work:</strong></p>
          <ul>
            <li>Every action on a card costs energy dice, rolled at the start of the turn.</li>
            <li>🎲 3+: one die showing 3 or higher. 🎲🎲 4+: one die, or dice added together, reaching 4.</li>
            <li>"Their roll +1": beat the other side's roll. "Their roll" alone: matching it is enough.</li>
            <li>➡️ An action is something you do. ↩️ A reaction interferes with someone else's action, like a parry.</li>
            <li>Per turn: how often you can use it. 🔄 means no limit.</li>
            <li>
              Unlock: the proficiency in the card's weapon type an action needs. 🔒 ones come later. With 0 you can't
              use the card.
            </li>
            <li>Damage: what the action deals when it hits. — means it deals none.</li>
            <li>
              After rolling, the Now column shows ✅ for what your unspent dice can pay for. For reactions, type the
              other side's roll in "Their roll".
            </li>
          </ul>
        </HelpButton>
        <p v-if="sheet.cards.length === 0" class="muted">Nothing equipped yet.</p>
        <label v-if="rolled.length && needsOpponentRoll" class="inline small">
          Their roll, for ↩️ reactions
          <input class="narrow" type="number" min="1" :value="opponentRoll ?? ''" @input="onOpponentInput" />
        </label>
        <div class="card-stack">
          <WeaponCard
            v-for="{ card, level, moreToLearn } in sheet.cards"
            :key="card.name"
            :weapon="card"
            :level="level"
            :more-to-learn="moreToLearn"
            :unspent="rolled.length ? unspent : undefined"
            :opponent-roll="opponentRoll"
          />
        </div>
      </div>
    </div>

    <!-- Magic: the spells they've prepared, and the others they know -->
    <div v-else-if="tab === 'magic'" class="stack" role="tabpanel">
      <div class="panel stack">
        <div class="panel-head">
          <h2>Spells</h2>
          <span class="muted small">Prepared {{ sheet.spells.length }} of {{ sheet.spellSlots }}</span>
        </div>
        <HelpButton title="Spells">
          <p>
            You can prepare <strong>half your levels</strong> in spells, rounded down: {{ character.levels }}
            {{ character.levels === 1 ? 'level prepares' : 'levels prepare' }} {{ sheet.spellSlots }}. Prepared
            spells are the ones you can cast; you may know more.
          </p>
          <p>Each spell needs certain proficiencies, e.g. Fireball needs Fire magic 4. A spell you're missing something for is marked.</p>
          <p>
            In the rules you change your prepared spells once a day, at the end of the day, or in downtime for a time
            unit. New spells are learned in downtime.
          </p>
          <p>What a spell does in a fight isn't decided yet.</p>
        </HelpButton>
        <p v-if="sheet.spellSlots === 0" class="muted">You need 2 levels to prepare a spell.</p>
        <p v-if="sheet.spells.length > sheet.spellSlots" class="error">
          That's more spells than you can prepare.
          {{ renameOnly ? 'Change your prepared spells in downtime.' : viewOnly ? '' : 'Take some off with Edit.' }}
        </p>
        <ul class="spell-grid">
          <li v-for="{ spell, missing } in heldSpells" :key="spell.name">
            <SpellCard :spell="spell" :missing="missing" />
          </li>
          <li v-for="n in emptySpellSlots" :key="`empty-${n}`" class="spell-slot">Empty slot</li>
        </ul>
        <p v-if="unprepared.length" class="small">
          <strong>Known, not prepared:</strong> {{ unprepared.join(', ') }}
        </p>
        <p v-if="learning.length" class="small">
          <strong>Learning:</strong>
          {{ learning.map((l) => `${l.name} (${l.progress} of ${l.time} time units)`).join(', ') }}
        </p>
      </div>
    </div>
  </section>
</template>
