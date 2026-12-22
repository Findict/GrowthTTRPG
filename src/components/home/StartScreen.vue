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
      </button>
      <button class="panel mode-card" @click="emit('gm')">
        <strong>GM</strong>
      </button>
    </div>
  </section>
</template>
