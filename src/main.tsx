import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The fonts come with the app, so the game works without internet access.
import '@fontsource/lilita-one/latin.css'
import '@fontsource/lilita-one/latin-ext.css'
import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/700.css'
import './styles.css'
import { App } from './App.tsx'
import { listenForInstallPrompt } from './homeScreen.ts'
import { trackVisibleHeight } from './visibleHeight.ts'

trackVisibleHeight()
listenForInstallPrompt()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
