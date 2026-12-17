import { startI18n } from './lib/i18n'
import { applyTheme } from './lib/theme'
applyTheme()
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './lib/install'
import '@fontsource/playfair-display/latin-700.css'
import '@fontsource/playfair-display/latin-ext-700.css'
import './styles.css'

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js'))
}
startI18n()

// După o publicare nouă, fișierele vechi nu mai există: se reîncarcă o singură dată cu versiunea nouă
addEventListener('vite:preloadError', (e) => {
  if (sessionStorage.getItem('reincarcat')) return
  e.preventDefault()
  sessionStorage.setItem('reincarcat', '1')
  location.reload()
})
addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('reincarcat'), 10000))
