import { defineConfig } from 'vite'

// Ship a classic, self-contained worker. The development worker can import
// the detector module dynamically without disabling classic importScripts.
export default defineConfig({
  base: './',
  worker: { format: 'iife', rollupOptions: { output: { inlineDynamicImports: true } } },
})
