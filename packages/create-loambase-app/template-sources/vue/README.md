# LoamBase Custom App Starter (Vue 3)

A minimal Vue 3 + TypeScript + Vite starter template built on `@loambase/osdk-vue`.

## 1. Run Offline (No Backend Needed)

```bash
pnpm dev
```

`createAutoTransport({ fixtures })` detects standalone local mode and runs directly against `src/fixtures.ts`.

## 2. Connect to a Live LoamBase Workspace

```bash
npx @loambase/osdk-cli@latest init --base-url https://your-tenant.loambase.com --token pat_your_token_here
pnpm dev
npx @loambase/osdk-cli@latest app dev --upstream http://localhost:5173
```
