import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { site } from './src/data.ts'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      // fills the %SITE_*% placeholders in index.html from src/data.ts
      name: 'site-meta',
      transformIndexHtml: (html) =>
        html
          .replaceAll('%SITE_TITLE%', esc(site.title))
          .replaceAll('%SITE_DESCRIPTION%', esc(site.description))
          .replaceAll('%SITE_URL%', esc(site.url.replace(/\/+$/, ''))),
    },
  ],
  server: {
    port: 3000,
    open: true,
    // The Python backend and its caches are not part of the frontend: watching
    // them only costs file handles (and crashed the dev server on an unreadable .pyc).
    watch: { ignored: ['**/backend/**', '**/__pycache__/**', '**/.venv/**'] },
  },
})
