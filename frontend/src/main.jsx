import { startTransition, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { AuthProvider } from './auth.jsx'
import { LanguageProvider } from './i18n.jsx'
import App from './App.jsx'
import { WatchlistProvider } from './watchlist.jsx'
import './index.css'
// the yellow-and-black look after the base styles, so its rules win over theirs (src/theme.js)
import './galben.css'
import { applyLaunchTarget, registerServiceWorker } from './pwa.js'
import { installErrorReporting } from './errorReporting.js'
import { installStaleBuildReload } from './staleBuild.js'
import { installNumberGuard } from './numberInput.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { ignoreAnimationEvents, watchFrameRate } from './perf.js'

// The installed app starts on the home page (see pwa.js); before the router reads the address
applyLaunchTarget()
registerServiceWorker()
installErrorReporting()
installStaleBuildReload()
// number fields take no letters (numberInput.js)
installNumberGuard()
watchFrameRate()
// React's root (and document.body, where portals open) would listen for CSS animation events; see perf.js
ignoreAnimationEvents(document.getElementById('root'))
ignoreAnimationEvents(document.body)

// The first render is a transition: React builds the page in slices of a few ms instead of one long
// task, so taps and the first frames are never blocked for long while it loads
const root = createRoot(document.getElementById('root'))
startTransition(() => root.render(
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
))
