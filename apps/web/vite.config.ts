import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths, so the build works under any GitHub Pages sub-path.
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
});
