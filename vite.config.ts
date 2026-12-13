import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const privateProfile = /\/poland\.ts(?:$|[?#])/i

// Dev and preview stay at /. Production uses relative URLs unless PAGES_BASE or --base is set.
function productionBase(): string {
  const raw = process.env.PAGES_BASE?.trim()
  if (!raw || raw === '/' || raw === './') return './'
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}

export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/' : productionBase(),
  plugins: [react(), {
    name: 'exclude-private-profile',
    enforce: 'pre',
    load(id) {
      if (privateProfile.test(id)) this.error('Private profiles cannot be imported.')
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!privateProfile.test(req.url ?? '')) return next()
        res.writeHead(404).end()
      })
    },
  }],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/poland.ts', '**/dist/**'] },
    watch: { ignored: ['**/src/config/poland.ts'] },
  },
  build: {
    license: { fileName: 'third-party-licenses.txt' },
    rollupOptions: {
      output: {
        assetFileNames: asset => asset.names.includes('LICENSE')
          ? 'assets/LICENSE-[hash].txt'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
}))
