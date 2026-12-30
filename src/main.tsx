import '@fontsource-variable/noto-sans/wght.css'
import '@fontsource-variable/noto-sans/wght-italic.css'
import '@fontsource-variable/noto-serif/wght.css'
import '@fontsource-variable/noto-sans-mono/wght.css'
import './style.css'
import { render } from 'preact'
import { start } from './auth'
import { App } from './ui/app'

render(<App />, document.getElementById('app')!)
start().catch((e) => {
  document.getElementById('app')!.textContent = `Study desk could not start: ${e?.message ?? e}`
})
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
