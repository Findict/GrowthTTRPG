// First: moves saves from the game's old name, before anything reads them.
import './logic/migrate'
import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

createApp(App).mount('#app')
