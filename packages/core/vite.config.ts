import { defineConfig } from 'vite';
import { resolve } from 'path';
import dts from 'vite-plugin-dts';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'TSDeploy',
      formats: ['es', 'cjs'],
      fileName: (format) => `index.${format === 'es' ? 'mjs' : 'js'}`
    },
    rollupOptions: {
      external: ['ssh2', 'chalk', 'child_process', 'util', 'events', 'fs', 'path'],
      output: {
        globals: {
          ssh2: 'SSH2',
          chalk: 'chalk'
        }
      }
    },
    sourcemap: true,
    target: 'node18'
  },
  plugins: [
    dts({
      insertTypesEntry: true,
      rollupTypes: true
    })
  ]
});
