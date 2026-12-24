<script setup lang="ts">
// On top of the page: what in the browser's saves couldn't be read and was set aside, and saving that doesn't work.
import { download, fileNameFor } from '@/logic/shared/files'
import { notSaved, removeUnreadable, unreadable, type Unreadable } from '@/logic/shared/saved'
import { describeTime } from '@/logic/shared/time'

function onRemove({ key, what }: Unreadable) {
  if (confirm(`Remove ${what}? This can't be undone: download it first to keep a copy.`)) removeUnreadable(key)
}
</script>

<template>
  <div v-if="notSaved.size" class="panel data-problems" role="alert">
    <h2>Your changes aren't being saved</h2>
    <p class="small">
      The browser has no room left, or doesn't let the app save. What you change now is lost when you close or reload the
      page. A GM can download a campaign from its Overview to keep it.
    </p>
  </div>
  <div v-if="unreadable.length" class="panel data-problems" role="alert">
    <h2>Some of what you saved can't be read</h2>
    <p class="small">It's kept apart, just as it was, and everything else is still here. Download it to keep a copy.</p>
    <ul class="small">
      <li v-for="one in unreadable" :key="one.key">
        {{ one.what }}<template v-if="one.at"> · set aside {{ describeTime(one.at) }}</template>
        <button type="button" class="small" @click="download(`${fileNameFor(one.what)}-unreadable.json`, one.text)">Download</button>
        <button type="button" class="small" @click="onRemove(one)">Remove</button>
      </li>
    </ul>
  </div>
</template>
