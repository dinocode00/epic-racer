import { resolve } from 'node:path';
import { defineConfig } from 'vite';
export default defineConfig({
  base: './', // relative, so the build also runs from any static host
  // Files next to the script: Blender models (render/rigged.ts), photo textures (render/verdigris).
  assetsInclude: ['**/*.glb', '**/*.ktx2'],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        farm: resolve(__dirname, 'farm.html'),
        grandpa: resolve(__dirname, 'grandpa.html'),
        trackLook: resolve(__dirname, 'trackLook.html'),
      },
    },
  },
});
