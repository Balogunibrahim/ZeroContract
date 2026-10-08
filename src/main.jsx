import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/ui.css'
import './index.css'
import App from './App.jsx'
import { ErrorBoundary, AppCrashed } from './app/ErrorBoundary'
import { createUpdateReloader } from './lib/swUpdate'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fallback={() => <AppCrashed />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

// Keep the installed (home-screen) app up to date without a reinstall.
// Check for a new service worker whenever the app is opened or brought to the
// foreground. Once the new version takes control the page reloads, but not
// while a form or dialog is open (ZC 120: it waits until the app is hidden).
if ('serviceWorker' in navigator) {
  const reloader = createUpdateReloader({
    hadController: !!navigator.serviceWorker.controller,
    reload: () => window.location.reload(),
  })
  navigator.serviceWorker.addEventListener('controllerchange', () => reloader.onControllerChange())
  const checkForUpdate = () =>
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg && reg.update())
      .catch(() => {})
  window.addEventListener('focus', checkForUpdate)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
    else reloader.onHidden()
  })
  checkForUpdate()
}
