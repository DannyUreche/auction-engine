import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { AuthProvider } from './auth.jsx'
import { LanguageProvider } from './i18n.jsx'
import App from './App.jsx'
import { WatchlistProvider } from './watchlist.jsx'
import './index.css'
import { applyLaunchTarget, registerServiceWorker } from './pwa.js'
import { installErrorReporting } from './errorReporting.js'
import { installStaleBuildReload } from './staleBuild.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { ignoreAnimationEvents, watchFrameRate } from './perf.js'

// The installed app starts on the home page (see pwa.js); before the router reads the address
applyLaunchTarget()
registerServiceWorker()
installErrorReporting()
installStaleBuildReload()
watchFrameRate()
// React's root (and document.body, where portals open) would listen for CSS animation events; see perf.js
ignoreAnimationEvents(document.getElementById('root'))
ignoreAnimationEvents(document.body)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
    <LanguageProvider>
      <BrowserRouter>
        <AuthProvider>
          <WatchlistProvider>
            <App />
          </WatchlistProvider>
        </AuthProvider>
      </BrowserRouter>
    </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>,
)
