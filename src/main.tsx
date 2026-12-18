import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { makeSignatures } from './signature'

// the signature images are generated first, then the app loads
makeSignatures().then(async () => {
  const { default: App } = await import('./App.tsx')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

  // Visitor analytics: loaded after the page is up and the browser is idle, in
  // its own chunk, so it never delays the first paint. Failures are swallowed.
  const startAnalytics = () =>
    import('./analytics/tracker.js').then((m) => m.startTracking()).catch(() => {})
  const whenIdle = () =>
    'requestIdleCallback' in window
      ? window.requestIdleCallback(startAnalytics, { timeout: 4000 })
      : setTimeout(startAnalytics, 1500)
  if (document.readyState === 'complete') whenIdle()
  else window.addEventListener('load', whenIdle, { once: true })
})
