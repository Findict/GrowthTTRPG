<script setup lang="ts">
// The first choice: playing, or running the game. The rules are here too.
const emit = defineEmits<{ player: []; gm: []; rules: [] }>()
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
        <span>Make campaigns and homebrew, and open a lobby for your players.</span>
      </button>
    </div>
    <p class="muted">
      New to Growth?
      <button type="button" class="link-button" @click="emit('rules')">Read the rules</button>: they're also under
      Rules, at the top of every page.
    </p>
  </section>
</template>
