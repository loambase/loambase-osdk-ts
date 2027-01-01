import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/devtools.ts'],
  format: ['esm', 'cjs'],
  dts: {
    resolve: ['@loambase/osdk-app-core'],
  },
  noExternal: ['@loambase/osdk-app-core'],
  clean: true,
  sourcemap: false,
  external: ['react', 'react-dom', '@loambase/osdk-runtime'],
  target: 'es2020',
});
