import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

const page = (file: string) => fileURLToPath(new URL(file, import.meta.url))

function toAtlas(request: IncomingMessage, response: ServerResponse, next: () => void) {
  if (request.url !== '/atlas') return next()
  response.writeHead(302, { Location: '/atlas/' }).end()
}

export default defineConfig({
  plugins: [
    vue(),
    // The atlas is at /atlas/. A web host sends /atlas there by itself; the servers here have to be told.
    {
      name: 'atlas-address',
      configureServer: ({ middlewares }) => void middlewares.use(toAtlas),
      configurePreviewServer: ({ middlewares }) => void middlewares.use(toAtlas),
    },
  ],
  // Two pages: the app, and the atlas.
  build: { rolldownOptions: { input: { app: page('index.html'), atlas: page('atlas/index.html') } } },
  // Relative paths, so the built site works from any folder or host.
  base: './',
  // "@/…" is src/, as in tsconfig.json: for imports from another folder.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The tests (in tests/, in the same folders as what they test in src/) run without a browser: this stands in for what they need of one.
  test: { setupFiles: './tests/browser.ts' },
})
