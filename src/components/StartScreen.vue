<script setup lang="ts">
// The first choice: playing, or running the game.
const emit = defineEmits<{ player: []; gm: [] }>()
</script>

<template>
  <section class="stack">
    <h1>Who's playing?</h1>
    <div class="mode-choice">
      <button class="panel mode-card" @click="emit('player')">
        <strong>Player</strong>
        <span>Join your GM's lobby, and bring a character or make a new one.</span>
      </button>
      <button class="panel mode-card" @click="emit('gm')">
        <strong>GM</strong>
        <span>Make campaigns, and open a lobby for your players.</span>
      </button>
    </div>
  </section>
</template>
