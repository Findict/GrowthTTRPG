import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Relative paths, so the built site works from any folder or host.
  base: './',
  // "@/…" is src/, as in tsconfig.json: for imports from another folder.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The tests (in tests/, in the same folders as what they test in src/) run without a browser: this stands in for what they need of one.
  test: { setupFiles: './tests/browser.ts' },
})
