import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'

// Design system
import './styles/tokens.css'
import './styles/base.css'

// Fonts (variable, self-hosted)
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/inter'

const app = createApp(App)
app.use(createPinia())
app.mount('#app')
