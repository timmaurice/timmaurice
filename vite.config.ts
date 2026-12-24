import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/timmaurice/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      filename: 'sw.js',
      manifestFilename: 'manifest.json',
      includeAssets: ['favicon.svg', 'robots.txt'],
      manifest: {
        name: 'Home Assistant App Store',
        short_name: 'HA Apps',
        description: 'Custom cards and integrations by @timmaurice',
        theme_color: '#0f1115',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Fresh data first; the last copy when offline or after 5 seconds without an answer.
        runtimeCaching: [
          {
            urlPattern: /\/repos\.json$/,
            handler: 'NetworkFirst',
            options: { cacheName: 'repos', networkTimeoutSeconds: 5 },
          },
        ],
      },
    }),
    {
      // Last, so it also covers the tags the PWA plugin adds.
      name: 'one-line-html',
      transformIndexHtml: {
        order: 'post',
        handler: (html) =>
          html
            .replace(/<!--.*?-->/gs, '')
            .replace(/\s+/g, ' ')
            .replace(/> </g, '><')
            .trim(),
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
