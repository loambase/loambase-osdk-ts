# LoamBase OSDK for TypeScript, React & Vue

Official open-source JavaScript / TypeScript runtimes and custom-app scaffolder for [LoamBase Foundry](https://loambase.com) (Apache-2.0).

## Packages

| Package | Description | License |
| :--- | :--- | :--- |
| `@loambase/osdk-runtime` | Zero-dependency TypeScript Ontology SDK runtime (Query, Actions 2PC, Metrics, Time-Series, Functions, Workflows, Reasoning, Media, SSE, Mock) | Apache-2.0 |
| `@loambase/osdk-react` | React 19 hooks, Devtools, and typed hook factory for LoamBase custom apps | Apache-2.0 |
| `@loambase/osdk-vue` | Vue 3 composables & plugin for LoamBase custom apps | Apache-2.0 |
| `create-loambase-app` | Instant scaffolder (`npm create loambase-app@latest`) with React, Vue 3, and 5 industry warroom templates | Apache-2.0 |

> **Code Generation CLI**: Install [`@loambase/osdk-cli`](https://www.npmjs.com/package/@loambase/osdk-cli) to generate typed SDKs, `AGENTS.md`, and `.loambase/ontology-manifest.json` from your live workspace.
> **Examples**: See [`loambase/osdk-examples`](https://github.com/loambase/osdk-examples) for full end-to-end applications across TypeScript, React, Vue 3, Python, Java, and Go.

## Quick Start

```bash
# 1. Scaffold a React or Vue 3 custom app in 30 seconds
npm create loambase-app@latest my-app -- --template starter --mode offline --yes
npm create loambase-app@latest my-vue-app -- --template vue --mode offline --yes

# 2. Or install the standalone runtime
npm install @loambase/osdk-runtime@^0.2.0
```

## Local Development

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
```

---

*This repository is an automated one-way open-source mirror of LoamBase OSDK TypeScript runtimes. Licensed under [Apache-2.0](./LICENSE).*
