<script setup lang="ts">
import { ref, watch } from 'vue'
import KitPicker from '@/components/character/KitPicker.vue'
import { isMedicine } from './playAbilities'
import { usePlayTab } from './context'

// Picking dice on the Play tab: for an ability that can be paid for in more than one way.

const {
  diceText, hoveredDice, kitId, kits, medicineText, pickFor, rollText, rolled, spend, stopPicking,
  totalOf, unspent,
} = usePlayTab()

const pickDialog = ref<HTMLDialogElement | null>(null)

// Opened once its contents are drawn, so the first way to pay gets the focus.
watch(
  pickFor,
  () => {
    if (pickFor.value && !pickDialog.value?.open) pickDialog.value?.showModal()
  },
  { flush: 'post' },
)

function closePick() {
  pickDialog.value?.close()
  stopPicking()
}

function pick(option: number[]) {
  if (pickFor.value) spend(pickFor.value.ability, option)
  closePick()
}

/**
 * Closed by the browser: Esc. Its "close" event comes a moment later, so it's only acted on when the dialog is still
 * closed, not when it has been opened again for another ability in the meantime.
 */
function onPickClosed() {
  if (!pickDialog.value?.open) closePick()
}

/** A click on the dim backdrop lands on the dialog itself: the contents are inside a padded box. */
function onDialogClick(event: MouseEvent) {
  if (event.target === pickDialog.value) closePick()
}

/** What a way to pay leaves you with, e.g. "6 + 3", or "nothing". */
function keepsText(option: number[]): string {
  const rest = unspent.value.filter((die) => !option.includes(die.index)).map((die) => die.index)
  return rest.length ? diceText(rest) : 'nothing'
}
</script>

<template>
  <dialog
    ref="pickDialog"
    class="panel play-pick"
    aria-labelledby="play-pick-title"
    @close="onPickClosed"
    @click="onDialogClick"
  >
    <div v-if="pickFor" class="play-pick-box">
      <h2 id="play-pick-title">
        {{ pickFor.ability.spell ? `${pickFor.ability.name}: lock which die?` : `${pickFor.ability.name}: which dice?` }}
      </h2>
      <p class="muted small">{{ rollText(pickFor.ability) }} · {{ pickFor.ability.source }}</p>
      <div v-if="isMedicine(pickFor.ability.key) && kits.length" class="play-form play-pick-kit">
        <KitPicker v-model="kitId" :kits="kits" class="inline small" />
        <span class="small muted">{{ medicineText }}</span>
      </div>
      <ul class="play-pick-options">
        <li v-for="(option, n) in pickFor.options" :key="n">
          <button
            type="button"
            class="play-pick-option"
            :autofocus="n === 0"
            @click="pick(option)"
            @pointerenter="hoveredDice = option"
            @pointerleave="hoveredDice = null"
            @focus="hoveredDice = option"
            @blur="hoveredDice = null"
          >
            <span class="play-pick-dice">
              <template v-for="(i, k) in option" :key="i">
                <span v-if="k > 0" class="play-pick-plus" aria-hidden="true">+</span>
                <span class="die-face" :class="{ bonus: rolled[i]?.bonus }">
                  {{ rolled[i]?.value }}<small>d{{ rolled[i]?.size }}</small>
                </span>
              </template>
              <span v-if="option.length > 1" class="play-pick-total">= {{ totalOf(option) }}</span>
            </span>
            <span class="play-pick-keeps">Keeps {{ keepsText(option) }}</span>
          </button>
        </li>
      </ul>
      <div class="play-pick-foot">
        <button type="button" @click="closePick">Cancel</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped src="./shared.css"></style>

<style scoped>
.play-pick-kit {
  margin: 0.5rem 0;
}

/* The dialog for picking dice. Fixed, as .panel's position: relative would otherwise pin it to the top of the page. */
.play-pick {
  position: fixed;
  width: min(26rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  padding: 0;
  overflow: auto;
}

.play-pick::backdrop {
  background: rgba(10, 7, 4, 0.6);
}

.play-pick-box {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1rem 1.1rem;
}

.play-pick-box h2 {
  margin: 0;
}

.play-pick-box p {
  margin: 0;
}

.play-pick-options {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.play-pick-option {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  padding: 0.5rem 0.7rem;
  text-align: left;
  border: 1px solid rgba(63, 138, 58, 0.55);
  border-left: 5px solid #3f8a3a;
  border-radius: 6px;
  background: linear-gradient(#f6fbef, #e6f2da);
  color: var(--parchment-ink);
}

.play-pick-option:hover,
.play-pick-option:focus-visible {
  border-color: #3f8a3a;
  background: linear-gradient(#eef8e3, #d9ecc8);
}

.play-pick-dice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.play-pick-dice .die-face {
  min-width: 2.4rem;
  height: 2.4rem;
  font-size: 1.15rem;
}

.play-pick-plus,
.play-pick-total {
  font-weight: 600;
}

.play-pick-keeps {
  font-size: 0.85rem;
  color: var(--parchment-muted);
}

.play-pick-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
