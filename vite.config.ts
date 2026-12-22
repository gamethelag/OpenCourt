import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// On GitHub Pages the site lives at /<repo-name>/; locally it's at /.
const base = process.env.GITHUB_PAGES ? '/OpenCourt/' : '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    // Caches the app so it keeps working with no internet in the sports hall,
    // and lets it be installed to the desktop or home screen.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2,png}'] },
      manifest: {
        name: 'OpenCourt',
        short_name: 'OpenCourt',
        description: 'Court rotation and queue board for sports clubs',
        theme_color: '#0c2a4a',
        background_color: '#ffffff',
        display: 'fullscreen',
        orientation: 'landscape',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
});
