import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import Components from 'unplugin-vue-components/vite'
import { PrimeVueResolver } from '@primevue/auto-import-resolver'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    Components({
      dts: 'components.d.ts',
      resolvers: [PrimeVueResolver()]
    })
  ],
  server: {
    // In Docker on Windows/macOS, edits in the mounted folder send no file events, so poll instead
    watch: process.env.VITE_USE_POLLING ? { usePolling: true, interval: 300 } : undefined
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
