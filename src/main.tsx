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
})
