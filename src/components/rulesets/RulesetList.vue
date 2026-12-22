<script setup lang="ts">
import { ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { isInPlay } from '@/logic/character/character'
import { readExport } from '@/logic/campaign/exports'
import { useCharacters } from '@/logic/character/storage'
import { describeRuleset, isStandard, shortHash, STANDARD_RULESET, useRulesets, type SavedRuleset } from '@/logic/rulesets/rulesets'

// A player's rulesets: the Standard one, built in, the ones they loaded from a file, and those of campaigns they
// joined. A new character outside a campaign is made with one of them (logic/rulesets/rulesets).

const { saved, add, remove } = useRulesets()
const { characters } = useCharacters()

/** Drafts made with a ruleset: it stays while there are any, to edit them with. */
const draftsWith = (hash: string) => characters.value.filter((c) => !isInPlay(c) && c.ruleset === hash).length

const fileInput = ref<HTMLInputElement | null>(null)
const message = ref('')
const error = ref('')

/** A ruleset file from a GM. A homebrew or campaign file works too: its ruleset is what's kept. */
async function onLoad(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const read = readExport(await file.text())
  if ('error' in read) {
    error.value = read.error
    message.value = ''
    return
  }
  error.value = ''
  add(read.ruleset, file.name)
  const changed = read.changed ? ' Its file was changed by hand: the ruleset is what the file has now.' : ''
  message.value = isStandard(read.ruleset.hash)
    ? `${read.name} has just the same rules as the Standard ruleset: use that one.`
    : `Loaded ${read.ruleset.name}.${changed}`
}

const fromText = (s: SavedRuleset) => (s.campaignId ? `from the campaign ${s.from}` : `from ${s.from}`)

function confirmRemove(s: SavedRuleset) {
  const again = s.campaignId ? 'It comes back when you join the campaign again.' : 'You can load the file again.'
  if (confirm(`Forget the ${s.ruleset.name} ruleset? Characters in play made with it stay as they are. ${again}`)) {
    remove(s.ruleset.hash)
  }
}
</script>

<template>
  <div class="panel stack">
    <div class="panel-head">
      <h2>Rulesets</h2>
      <span class="muted small">{{ saved.length + 1 }}</span>
    </div>
    <HelpButton title="Rulesets">
      <p>
        A ruleset is how characters are made: the levels they start with, how they get their traits, and the homebrew
        they pick from.
      </p>
      <p>
        Your GM can give you their campaign's ruleset as a file. Load it here, and make a character for their campaign
        before you join: in their lobby, you can bring characters made with it. The rulesets of campaigns you joined
        are kept here too.
      </p>
      <p>The Standard ruleset is the game's own. It's the one to use when there's no campaign yet.</p>
    </HelpButton>

    <ul class="ruleset-list">
      <li>
        <div>
          <strong>Standard</strong> <span class="muted small">built in</span>
        </div>
        <p class="muted small">{{ describeRuleset(STANDARD_RULESET) }}</p>
      </li>
      <li v-for="s in saved" :key="s.ruleset.hash">
        <div class="row between wrap">
          <div>
            <strong>{{ s.ruleset.name }}</strong> <span class="muted small">{{ fromText(s) }} · {{ shortHash(s.ruleset.hash) }}</span>
          </div>
          <span v-if="draftsWith(s.ruleset.hash)" class="muted small">
            {{ draftsWith(s.ruleset.hash) }} {{ draftsWith(s.ruleset.hash) === 1 ? 'draft' : 'drafts' }} made with it
          </span>
          <button v-else type="button" class="small danger" @click="confirmRemove(s)">Forget</button>
        </div>
        <p class="muted small">{{ describeRuleset(s.ruleset) }}</p>
      </li>
    </ul>

    <div class="row wrap">
      <button type="button" @click="fileInput?.click()">Load a ruleset file</button>
      <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onLoad" />
    </div>
    <p v-if="message" class="small" role="status">{{ message }}</p>
    <p v-if="error" class="small error" role="alert">{{ error }}</p>
  </div>
</template>
