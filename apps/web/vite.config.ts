import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // relative asset paths: the same build runs from the device server, Electron and the Android assets folder
  base: './',
  build: {
    target: 'chrome90',
    rollupOptions: {input: {board: resolve(__dirname, 'board.html'), admin: resolve(__dirname, 'admin.html'), index: resolve(__dirname, 'index.html')}},
  },
  server: {port: 5178, strictPort: true},
});
