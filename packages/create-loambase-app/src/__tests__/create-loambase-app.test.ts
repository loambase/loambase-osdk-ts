import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { isEntrypointPath, resolveDefaultSdkVersion, scaffoldProject } from '../index.js';

describe('create-loambase-app', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('derives default SDK SemVer range from package.json', () => {
    expect(resolveDefaultSdkVersion()).toMatch(/^\^\d+\.\d+\.\d+/);
  });

  it('scaffolds starter React project with SemVer dependency and safe .gitignore', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-scaffold-'));
    tmpDirs.push(base);
    const target = path.join(base, 'my-starter-app');

    scaffoldProject({
      targetDir: target,
      template: 'starter',
      mode: 'live',
      sdkVersion: '^0.2.0',
    });

    const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf-8')) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(pkg.name).toBe('my-starter-app');
    expect(pkg.dependencies['@loambase/osdk-react']).toBe('^0.2.0');
    expect(fs.existsSync(path.join(target, 'public', 'loambase.app.json'))).toBe(true);
    expect(fs.existsSync(path.join(target, 'src', 'App.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(target, '.loambase', 'local.json'))).toBe(true);

    const gitignore = fs.readFileSync(path.join(target, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.loambase/local.json');
    expect(gitignore).toContain('dist-bundle.zip');

    const pnpmWs = fs.readFileSync(path.join(target, 'pnpm-workspace.yaml'), 'utf-8');
    expect(pnpmWs).toContain('esbuild: true');

    const agents = fs.readFileSync(path.join(target, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('ontology-manifest.json');
    expect(agents).toContain('@loambase/osdk-react');
  });

  it('scaffolds Vue 3 starter project with @loambase/osdk-vue dependency', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-scaffold-vue-'));
    tmpDirs.push(base);
    const target = path.join(base, 'my-vue-app');

    scaffoldProject({
      targetDir: target,
      template: 'vue',
      mode: 'offline',
      sdkVersion: '^0.2.0',
    });

    const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf-8')) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(pkg.name).toBe('my-vue-app');
    expect(pkg.dependencies['@loambase/osdk-vue']).toBe('^0.2.0');
    expect(fs.existsSync(path.join(target, 'src', 'App.vue'))).toBe(true);
    expect(fs.existsSync(path.join(target, 'public', 'loambase.app.json'))).toBe(true);

    const agents = fs.readFileSync(path.join(target, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('@loambase/osdk-vue');
  });

  it('scaffolds coldchain industry template offline-ready with bundled tokens.css', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-scaffold-cc-'));
    tmpDirs.push(base);
    const target = path.join(base, 'my-coldchain');

    scaffoldProject({
      targetDir: target,
      template: 'coldchain',
      mode: 'offline',
      sdkVersion: '^0.2.0',
    });

    const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf-8')) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies['@loambase/osdk-react']).toBe('^0.2.0');
    expect(fs.existsSync(path.join(target, 'public', 'tokens.css'))).toBe(true);
    expect(fs.existsSync(path.join(target, 'pnpm-workspace.yaml'))).toBe(true);

    const html = fs.readFileSync(path.join(target, 'index.html'), 'utf-8');
    expect(html).not.toContain('/__loambase/bridge.js');
    expect(html).toContain('./tokens.css');
  });

  it('resolves symlinked bin entrypoint paths for npx and npm create', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-entry-'));
    tmpDirs.push(base);
    const realFile = path.join(base, 'index.js');
    const otherFile = path.join(base, 'other.js');
    const linkPath = path.join(base, 'create-loambase-app');
    fs.writeFileSync(realFile, '// real\n', 'utf-8');
    fs.writeFileSync(otherFile, '// other\n', 'utf-8');
    fs.symlinkSync(realFile, linkPath);

    expect(isEntrypointPath(linkPath, pathToFileURL(realFile).href)).toBe(true);
    expect(isEntrypointPath(otherFile, pathToFileURL(realFile).href)).toBe(false);
    expect(isEntrypointPath(undefined, pathToFileURL(realFile).href)).toBe(false);
  });
});
