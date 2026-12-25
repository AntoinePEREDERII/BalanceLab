import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths, so the build works under any GitHub Pages sub-path.
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // The demo, and the Link firmware flasher (issue #17). gallery.html stays dev-only.
    rolldownOptions: { input: { main: page('index.html'), flasher: page('flasher.html') } },
  },
});
