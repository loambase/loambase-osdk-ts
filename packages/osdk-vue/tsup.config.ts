import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: {
    resolve: ['@loambase/osdk-app-core'],
  },
  noExternal: ['@loambase/osdk-app-core'],
  clean: true,
  sourcemap: false,
  external: ['vue', '@loambase/osdk-runtime'],
  target: 'es2020',
});
