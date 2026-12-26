import { createApp } from 'vue'
import AtlasPage from './components/atlas/AtlasPage.vue'
import './styles/base.css'
import './styles/rules.css'
import './styles/atlas.css'

// The atlas is a page of its own, at /atlas: it has nothing to do with characters or lobbies, and the app doesn't have to
// load the globe.

createApp(AtlasPage).mount('#app')
