import { isAbsolute, resolve } from 'node:path';
import { build } from 'vite';

await Promise.all(['main', 'preload', 'server'].map(target => build({
  configFile: false,
  build: {
    target: 'node24', outDir: 'dist/' + target, emptyOutDir: true, minify: false,
    lib: { entry: resolve('src', target, 'index.ts'), formats: ['cjs'], fileName: () => 'index.cjs' },
    rollupOptions: { external: id => !id.startsWith('.') && !id.startsWith('\0') && !isAbsolute(id) },
  },
})));
