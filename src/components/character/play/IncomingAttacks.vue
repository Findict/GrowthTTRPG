<script setup lang="ts">
import { answerAttack, attacksOn } from '@/logic/lobby/joinFight'
import { ALL_ARMOR } from '@/logic/character/cardText'
import type { Attack } from '@/logic/lobby/protocol'

// An enemy's attack on the character, from the GM's lobby: stop it with a reaction, or take the hit. On the Play tab,
// with the reactions there are dice for, and above the player's other screens.

defineProps<{
  characterId: string
  /** The reactions that can stop it now. */
  defences?: (attack: Attack) => { key: string; name: string; use: () => void }[]
}>()
</script>

<template>
  <div v-for="attack in attacksOn(characterId)" :key="attack.id" class="incoming-attack" role="alert">
    <span>
      <strong>{{ attack.from }}</strong> attacks you: {{ attack.name }}, roll <strong>{{ attack.roll }}</strong
      ><template v-if="attack.damage !== null">, <strong>{{ attack.damage }}</strong> damage</template
      ><template v-if="attack.damage !== null && attack.ignores">, ignores {{ attack.ignores >= ALL_ARMOR ? 'armor' : `${attack.ignores} armor` }}</template>
      <span v-if="attack.effect" class="small incoming-effect">{{ attack.effect }}</span>
    </span>
    <span class="incoming-answers">
      <button
        v-for="defence in defences?.(attack) ?? []"
        :key="defence.key"
        type="button"
        class="small primary"
        @click="defence.use()"
      >
        {{ defence.name }}
      </button>
      <button type="button" class="small" @click="answerAttack(attack.id, 'hit')">
        {{ attack.damage ? 'Take the hit' : 'It lands' }}
      </button>
      <button type="button" class="small" title="Stopped another way, e.g. an ally's shield" @click="answerAttack(attack.id, 'defended')">
        Stopped another way
      </button>
    </span>
  </div>
</template>
