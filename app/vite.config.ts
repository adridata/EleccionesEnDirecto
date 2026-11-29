import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Rutas relativas para que funcione servida desde cualquier subcarpeta (GitHub Pages, raw.githack…).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: '../docs', emptyOutDir: true },
});
