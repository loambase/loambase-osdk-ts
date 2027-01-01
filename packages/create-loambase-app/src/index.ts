#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

export type TemplateKey =
  | 'starter'
  | 'vue'
  | 'infra'
  | 'coldchain'
  | 'finance'
  | 'energy'
  | 'ecommerce';

export type AppMode = 'offline' | 'demo' | 'live';

const EXAMPLE_DIR_MAP: Record<Exclude<TemplateKey, 'starter' | 'vue'>, string> = {
  infra: 'infra-econ-warroom',
  coldchain: 'sc-coldchain-geo-warroom',
  finance: 'fin-contagion-galaxy-warroom',
  energy: 'energy-microgrid-warroom',
  ecommerce: 'ec-profit-bleed-warroom',
};

const VALID_TEMPLATES = new Set<TemplateKey>([
  'starter',
  'vue',
  'infra',
  'coldchain',
  'finance',
  'energy',
  'ecommerce',
]);

const VALID_MODES = new Set<AppMode>(['offline', 'demo', 'live']);

export interface ScaffoldOptions {
  targetDir: string;
  template: TemplateKey;
  mode: AppMode;
  sdkVersion: string;
}

export function resolveDefaultSdkVersion(): string {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const pkgPath = path.resolve(thisDir, '..', 'package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
    if (pkg.version && /^\d+\.\d+\.\d+/.test(pkg.version)) {
      return `^${pkg.version}`;
    }
  } catch {
    // fallback below
  }
  return '^0.2.0';
}

export function resolveTemplateSource(template: TemplateKey): string {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const pkgRoot = path.resolve(thisDir, '..');

  if (template === 'starter' || template === 'vue') {
    const bundled = path.join(pkgRoot, 'templates', template);
    if (fs.existsSync(bundled)) return bundled;
    const sourceFallback = path.join(pkgRoot, 'template-sources', template);
    if (fs.existsSync(sourceFallback)) return sourceFallback;
  } else {
    const exDirName = EXAMPLE_DIR_MAP[template];
    const bundledEx = path.join(pkgRoot, 'templates', exDirName);
    if (fs.existsSync(bundledEx)) return bundledEx;
  }

  throw new Error(
    `Template "${template}" is not bundled in this package. ` +
      `Run "pnpm build" inside create-loambase-app or use --template starter|vue.`,
  );
}

const DEFAULT_GITIGNORE = `node_modules/
dist/
dist-bundle.zip
.env
.env.*
!.env.example
.loambase/local.json
.DS_Store
`;

const OSDK_RUNTIME_PACKAGES = [
  '@loambase/osdk-react',
  '@loambase/osdk-vue',
  '@loambase/osdk-runtime',
];

export function scaffoldProject(opts: ScaffoldOptions): string {
  const absTarget = path.resolve(opts.targetDir);
  if (fs.existsSync(absTarget) && fs.readdirSync(absTarget).length > 0) {
    throw new Error(`Target directory is not empty: ${absTarget}`);
  }

  const srcDir = resolveTemplateSource(opts.template);
  fs.mkdirSync(absTarget, { recursive: true });
  fs.cpSync(srcDir, absTarget, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== 'node_modules' && base !== 'dist' && base !== 'dist-bundle.zip' && base !== '.DS_Store';
    },
  });

  // Update package.json name and replace workspace:* with published SemVer range
  const pkgPath = path.join(absTarget, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      name?: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    pkg.name = path.basename(absTarget).toLowerCase().replace(/[^a-z0-9._-]/g, '-');
    for (const depName of OSDK_RUNTIME_PACKAGES) {
      if (pkg.dependencies?.[depName] === 'workspace:*') {
        pkg.dependencies[depName] = opts.sdkVersion;
      }
      if (pkg.devDependencies?.[depName] === 'workspace:*') {
        pkg.devDependencies[depName] = opts.sdkVersion;
      }
    }
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
  }

  // Write safe .gitignore
  fs.writeFileSync(path.join(absTarget, '.gitignore'), DEFAULT_GITIGNORE, 'utf-8');

  // Allow esbuild postinstall script on pnpm v10+/v12+ out of the box
  fs.writeFileSync(
    path.join(absTarget, 'pnpm-workspace.yaml'),
    'allowBuilds:\n  esbuild: true\n',
    'utf-8',
  );

  // Ensure AGENTS.md exists so Code Agents understand the app immediately
  const agentsPath = path.join(absTarget, 'AGENTS.md');
  if (!fs.existsSync(agentsPath)) {
    const demoName = opts.template === 'starter' || opts.template === 'vue' ? 'coldchain' : opts.template;
    const runtimePkg = opts.template === 'vue' ? '@loambase/osdk-vue' : '@loambase/osdk-react';
    fs.writeFileSync(
      agentsPath,
      `# LoamBase Custom App (${opts.template})

## Quick Workflows
- Offline dev: \`pnpm dev\`
- Live data debug (\`https://tenant-1.loambase.com\`): \`npx @loambase/osdk-cli@latest app dev --demo ${demoName} --upstream http://localhost:5173\`
- Local zero-backend mock server: \`npx @loambase/osdk-cli@latest mock --manifest ./.loambase/ontology-manifest.json --port 4310\`
- Generate typed SDK + v3.0 ontology manifest: \`npx @loambase/osdk-cli@latest generate --target bridge --agents-md --with-fixtures --out ./src/generated\`
- Verify schema drift & contract: \`npx @loambase/osdk-cli@latest verify --sdk-dir ./src/generated\`
- Check & deploy: \`pnpm typecheck && pnpm build && npx @loambase/osdk-cli@latest app check ./dist && npx @loambase/osdk-cli@latest app deploy ./dist --app-name ${path.basename(absTarget)} --publish\`

## Guardrails
- Always use \`${runtimePkg}\` hooks/composables; never load external CDNs or hardcode PAT tokens.
- Keep \`public/loambase.app.json\` aligned with every object, column, metric, action, and capability used.
`,
      'utf-8',
    );
  }

  // Optional local config stub for live mode
  if (opts.mode === 'live') {
    const localDir = path.join(absTarget, '.loambase');
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(
      path.join(localDir, 'local.json'),
      JSON.stringify(
        {
          baseUrl: 'https://your-tenant.loambase.com',
          workspaceId: 'ws_your_workspace_id',
        },
        null,
        2,
      ) + '\n',
      'utf-8',
    );
  }

  return absTarget;
}

function parseArgs(argv: string[]): {
  targetDir?: string;
  template?: TemplateKey;
  mode?: AppMode;
  sdkVersion: string;
  yes: boolean;
} {
  let targetDir: string | undefined;
  let template: TemplateKey | undefined;
  let mode: AppMode | undefined;
  let sdkVersion = resolveDefaultSdkVersion();
  let yes = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--template' && argv[i + 1]) {
      const v = argv[++i] as TemplateKey;
      if (!VALID_TEMPLATES.has(v)) {
        throw new Error(`Invalid --template "${v}". Expected: ${Array.from(VALID_TEMPLATES).join(' | ')}`);
      }
      template = v;
    } else if (arg === '--mode' && argv[i + 1]) {
      const v = argv[++i] as AppMode;
      if (!VALID_MODES.has(v)) {
        throw new Error(`Invalid --mode "${v}". Expected: ${Array.from(VALID_MODES).join(' | ')}`);
      }
      mode = v;
    } else if (arg === '--sdk-version' && argv[i + 1]) {
      sdkVersion = argv[++i];
    } else if (arg === '-y' || arg === '--yes') {
      yes = true;
    } else if (arg === '-h' || arg === '--help') {
      console.log(`Usage: create-loambase-app [project-dir] [options]

Options:
  --template <name>      starter | vue | infra | coldchain | finance | energy | ecommerce
  --mode <mode>          offline | demo | live
  --sdk-version <range>  @loambase/osdk-{react,vue,runtime} version range (default: ${sdkVersion})
  -y, --yes              Skip interactive prompts and use defaults`);
      process.exit(0);
    } else if (!arg.startsWith('-') && !targetDir) {
      targetDir = arg;
    }
  }

  return { targetDir, template, mode, sdkVersion, yes };
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  let targetDir = parsed.targetDir;
  let template = parsed.template;
  let mode = parsed.mode;

  if (!parsed.yes && (!targetDir || !template || !mode) && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!targetDir) {
        const answer = (await rl.question('Project directory (my-loambase-app): ')).trim();
        targetDir = answer || 'my-loambase-app';
      }
      if (!template) {
        const answer = (
          await rl.question('Template [starter|vue|infra|coldchain|finance|energy|ecommerce] (starter): ')
        ).trim() as TemplateKey;
        template = VALID_TEMPLATES.has(answer) ? answer : 'starter';
      }
      if (!mode) {
        const answer = (await rl.question('Mode [offline|demo|live] (offline): ')).trim() as AppMode;
        mode = VALID_MODES.has(answer) ? answer : 'offline';
      }
    } finally {
      rl.close();
    }
  }

  const finalDir = targetDir || 'my-loambase-app';
  const finalTemplate = template || 'starter';
  const finalMode = mode || 'offline';

  const absDir = scaffoldProject({
    targetDir: finalDir,
    template: finalTemplate,
    mode: finalMode,
    sdkVersion: parsed.sdkVersion,
  });

  console.log(`\nCreated LoamBase custom app in ${absDir}`);
  console.log(`  template : ${finalTemplate}`);
  console.log(`  mode     : ${finalMode}\n`);
  console.log('Next steps:');
  console.log(`  cd ${finalDir}`);
  console.log('  pnpm install');
  console.log('  pnpm dev');
  if (finalMode === 'demo') {
    const demoScenario =
      finalTemplate === 'starter' || finalTemplate === 'vue' ? 'coldchain' : finalTemplate;
    console.log(`  npx @loambase/osdk-cli@latest app dev --demo ${demoScenario} --upstream http://localhost:5173`);
  } else if (finalMode === 'live') {
    console.log('  # Edit .loambase/local.json, then run:');
    console.log('  npx @loambase/osdk-cli@latest init --base-url https://your-tenant.loambase.com --token pat_your_token_here');
    console.log('  npx @loambase/osdk-cli@latest app dev --upstream http://localhost:5173');
  }
  console.log('');
}

export function isEntrypointPath(
  argv1: string | undefined,
  moduleUrl: string = import.meta.url,
): boolean {
  if (!argv1) return false;
  const modulePath = fileURLToPath(moduleUrl);
  try {
    return fs.realpathSync(argv1) === fs.realpathSync(modulePath);
  } catch {
    return path.resolve(argv1) === modulePath;
  }
}

if (isEntrypointPath(process.argv[1])) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
