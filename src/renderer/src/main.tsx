import '@fontsource/gilda-display/latin.css'
import '@fontsource/gilda-display/latin-ext.css'
import '@fontsource-variable/hanken-grotesk/wght.css'
import './styles/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
