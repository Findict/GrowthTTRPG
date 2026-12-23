<script setup lang="ts">
import { computed } from 'vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import { MAGIC_VALUES } from '@/data/magic'
import { describeCasting, describeNeeds, missingNeeds, spellEdge } from '@/data/spells'
import type { HeldSpell } from '@/logic/character/magic'
import { heldName, record, snap, syncLockedDice } from '@/logic/character/play'
import type { CharacterSheet } from '@/types'
import { usePlayTab } from './context'

// Magic on the Play tab: charge per colour, the spells being held with their locked dice, and the spells you know.

const props = defineProps<{ sheet: CharacterSheet }>()
const { canCharge, chargeByName, magic, turn } = usePlayTab()

const hasMagic = computed(() => canCharge.value || props.sheet.spells.length > 0 || magic.held.length > 0)

/** Letting go of a held spell, whenever you like. */
function letGo(held: HeldSpell) {
  const magicBefore = snap(magic)
  magic.held = magic.held.filter((h) => h.id !== held.id)
  syncLockedDice(magic, turn.rolled)
  record(turn, 'event/let-go', `Let go of ${heldName(held)}`, undefined, { magicBefore })
}

/** Back to no charge, e.g. to fix a mistake from an earlier turn. */
function clearCharge() {
  const magicBefore = snap(magic)
  for (const m of MAGIC_VALUES) magic.charge[m.color] = 0
  record(turn, 'event/clear-charge', 'Charge cleared', undefined, { magicBefore })
}

const anyCharge = computed(() => MAGIC_VALUES.some((m) => magic.charge[m.color] > 0))
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Magic</h2>
      <span class="muted small">{{ sheet.spells.length }} of {{ sheet.spellSlots }} spells</span>
    </div>
    <p v-if="!hasMagic" class="muted small">No magic values or spells.</p>
    <div v-else class="play-magic">
      <div class="play-magic-charge">
        <MagicDiamond :values="chargeByName" :max="sheet.magic" caption="Charge" />
        <button type="button" class="small" :disabled="!anyCharge" @click="clearCharge">Clear charge</button>
      </div>
      <div class="stack play-magic-held">
        <h3 class="play-subhead">Concentration</h3>
        <p v-if="magic.held.length === 0" class="muted small">Not holding a spell.</p>
        <ul v-else class="play-wounds">
          <li v-for="held in magic.held" :key="held.id">
            <span>
              <strong>{{ heldName(held) }}</strong>
              <span class="play-held-die" :title="`The locked d${held.size}`">🔒 {{ held.value }}<small>d{{ held.size }}</small></span>
            </span>
            <span class="small muted">A roll over {{ held.value }} breaks it</span>
            <button type="button" class="small" @click="letGo(held)">Let go</button>
          </li>
        </ul>
      </div>
    </div>
    <ul v-if="sheet.spells.length" class="play-spells">
      <InfoTip
        v-for="spell in sheet.spells"
        :key="spell.id"
        as="li"
        class="tile crystal-tile"
        :class="spellEdge(spell)"
      >
        {{ spell.name }}
        <template #tip>
          <p class="tip-title">{{ spell.name }}</p>
          <p class="tip-muted">{{ spell.group }}</p>
          <p>{{ spell.description }}</p>
          <p class="tip-muted">Needs {{ describeNeeds(spell) }}</p>
          <p class="tip-muted">Casting: {{ describeCasting(spell) }}</p>
          <p v-if="missingNeeds(spell, sheet).length" class="tip-missing">
            Missing: {{ missingNeeds(spell, sheet).join(', ') }}
          </p>
        </template>
      </InfoTip>
    </ul>
  </div>
</template>

<style scoped src="./shared.css"></style>

<style scoped>
.play-spells {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.tip-missing {
  color: #f08a78;
}

.play-magic {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.8rem 1.6rem;
}

.play-magic-charge {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
}

.play-magic-held {
  flex: 1 1 260px;
}

.play-held-die {
  display: inline-flex;
  align-items: baseline;
  gap: 0.1rem;
  margin-left: 0.4rem;
  padding: 0.05rem 0.4rem;
  border: 2px solid var(--mixed-magic);
  border-radius: 6px;
  background: #ece6f6;
  color: #3b2f5c;
  font-weight: 700;
}

.play-held-die small {
  font-size: 0.65rem;
  font-weight: normal;
}
</style>
