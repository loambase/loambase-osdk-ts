import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const outRoot = path.join(pkgRoot, 'templates');

// When running inside the loambase-foundry monorepo:
//   pkgRoot = <foundryRoot>/osdk/runtimes/ts/create-loambase-app
const foundryRoot = path.resolve(pkgRoot, '../../../..');
const manifestDir = path.join(foundryRoot, 'manifest');
const tokensSrc = path.join(foundryRoot, 'packages/app-bridge/dist/tokens.css');

const INDUSTRY_TEMPLATES = [
  {
    name: 'infra-econ-warroom',
    src: 'manifest/infra-project-econ/custom-apps/infra-econ-warroom',
  },
  {
    name: 'sc-coldchain-geo-warroom',
    src: 'manifest/supply-chain-coldchain/custom-apps/sc-coldchain-geo-warroom',
  },
  {
    name: 'fin-contagion-galaxy-warroom',
    src: 'manifest/finance-risk-contagion/custom-apps/fin-contagion-galaxy-warroom',
  },
  {
    name: 'energy-microgrid-warroom',
    src: 'manifest/energy-microgrid/custom-apps/energy-microgrid-warroom',
  },
  {
    name: 'ec-profit-bleed-warroom',
    src: 'manifest/marketing/ecommerce/custom-apps/ec-profit-bleed-warroom',
  },
];

const REQUIRED_TEMPLATE_DIRS = [
  'starter',
  'vue',
  ...INDUSTRY_TEMPLATES.map((t) => t.name),
];

const SANITIZE_RULES = [
  { name: 'relative file:../ dependency', re: /file:\.\.\// },
  { name: 'real PAT token leak', re: /\bpat_[A-Za-z0-9]{16,}\b/ },
  { name: 'internal customer keyword (shuanglin)', re: /shuanglin/i },
  { name: 'internal customer keyword (taiyan)', re: /taiyan/i },
  { name: 'release credential file reference (.env.release)', re: /\.env\.release/i },
];

const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.json', '.html', '.css', '.md', '.yml', '.yaml',
]);

function shouldCopy(src) {
  const base = path.basename(src);
  return (
    base !== 'node_modules' &&
    base !== 'dist' &&
    base !== '.vite' &&
    base !== 'dist-bundle.zip' &&
    base !== '.DS_Store' &&
    base !== 'pnpm-lock.yaml'
  );
}

function rewriteOfflineIndexHtml(htmlPath) {
  if (!fs.existsSync(htmlPath)) return;
  let html = fs.readFileSync(htmlPath, 'utf-8');
  html = html.replace(
    /^[ \t]*<script[^>]*src=["']\/__loambase\/bridge\.js["'][^>]*>\s*<\/script>[ \t]*\r?\n?/gm,
    '',
  );
  html = html.replace(/href=["']\/__loambase\/tokens\.css["']/g, 'href="./tokens.css"');
  fs.writeFileSync(htmlPath, html, 'utf-8');
}

function normalizeTemplatePackageJson(pkgPath) {
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  const targetPkgs = new Set(['@loambase/osdk-react', '@loambase/osdk-vue', '@loambase/osdk-runtime']);
  for (const section of ['dependencies', 'devDependencies']) {
    if (!pkg[section] || typeof pkg[section] !== 'object') continue;
    for (const [name, val] of Object.entries(pkg[section])) {
      if (targetPkgs.has(name) && typeof val === 'string' && val.startsWith('file:')) {
        pkg[section][name] = 'workspace:*';
      }
    }
  }
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
}

function auditTemplatesDir(rootDir) {
  for (const name of REQUIRED_TEMPLATE_DIRS) {
    const dir = path.join(rootDir, name);
    if (!fs.existsSync(dir)) {
      throw new Error(`[create-loambase-app] Missing required template directory: ${dir}`);
    }
  }

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (TEXT_EXTS.has(path.extname(entry.name).toLowerCase())) {
        const content = fs.readFileSync(full, 'utf-8');
        for (const rule of SANITIZE_RULES) {
          if (rule.re.test(content)) {
            throw new Error(
              `[create-loambase-app] Sanitization violation (${rule.name}) in ${path.relative(rootDir, full)}`,
            );
          }
        }
      }
    }
  };
  walk(rootDir);
}

function main() {
  const inFoundryMonorepo = fs.existsSync(manifestDir);

  if (!inFoundryMonorepo) {
    // Standalone open-source mirror repo (`loambase-osdk-ts`): templates are pre-synced by the mirror script.
    auditTemplatesDir(outRoot);
    console.log(
      `[create-loambase-app] Standalone mirror mode: verified ${REQUIRED_TEMPLATE_DIRS.length} pre-synced templates in ${outRoot}`,
    );
    return;
  }

  if (!fs.existsSync(tokensSrc)) {
    throw new Error(
      `Missing ${tokensSrc}. Build packages/app-bridge first before syncing templates.`,
    );
  }

  fs.rmSync(outRoot, { recursive: true, force: true });
  fs.mkdirSync(outRoot, { recursive: true });

  // 1. Sync lightweight starter & vue templates from template-sources/
  for (const localName of ['starter', 'vue']) {
    const src = path.join(pkgRoot, 'template-sources', localName);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing local template source: ${src}`);
    }
    fs.cpSync(src, path.join(outRoot, localName), { recursive: true, filter: shouldCopy });
  }

  // 2. Sync 5 industry warroom templates from loambase-foundry/manifest/*/custom-apps/*
  for (const item of INDUSTRY_TEMPLATES) {
    const srcDir = path.join(foundryRoot, item.src);
    if (!fs.existsSync(srcDir)) {
      throw new Error(`Missing industry example template: ${srcDir}`);
    }
    const dstDir = path.join(outRoot, item.name);
    fs.cpSync(srcDir, dstDir, { recursive: true, filter: shouldCopy });
    fs.mkdirSync(path.join(dstDir, 'public'), { recursive: true });
    fs.copyFileSync(tokensSrc, path.join(dstDir, 'public/tokens.css'));
    rewriteOfflineIndexHtml(path.join(dstDir, 'index.html'));
    normalizeTemplatePackageJson(path.join(dstDir, 'package.json'));
  }

  auditTemplatesDir(outRoot);
  console.log(
    `[create-loambase-app] Synced starter + vue + ${INDUSTRY_TEMPLATES.length} industry templates -> ${outRoot}`,
  );
}

main();
