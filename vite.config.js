import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

const pwa = VitePWA({
  registerType: 'prompt',
  includeAssets: ['favicon.ico', 'logo.svg', 'apple-touch-icon-180x180.png'],
  manifest: {
    id: '/',
    name: 'Money Manager',
    short_name: 'Money Manager',
    description: 'Track accounts, transactions, lending and repayments.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: '#167557',
    background_color: '#f5f7f5',
    categories: ['finance', 'productivity'],
    icons: [
      { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  // Only the static app shell is cached; API responses and financial data always come from the network.
  workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//],
    cleanupOutdatedCaches: true,
  },
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), basicSsl(), pwa],
    server: {
      host: 'localhost',
      proxy: {
        '/api/v1': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
  }
})
