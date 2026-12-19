// First: moves saves from the game's old name, before anything reads them.
import './logic/shared/migrate'
import { createApp } from 'vue'
import App from './App.vue'
import './styles/index.css'

createApp(App).mount('#app')
