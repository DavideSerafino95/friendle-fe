import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// base './' so the build works under any GitHub Pages sub-path
export default defineConfig({
  base: './',
  plugins: [vue()],
  test: { environment: 'node' },
})
