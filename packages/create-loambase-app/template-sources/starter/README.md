# LoamBase Custom App Starter (React 19)

A minimal React 19 + TypeScript + Vite starter template built on `@loambase/osdk-react`.

## 1. Run Offline (No Backend Needed)

```bash
pnpm dev
```

`LoambaseProvider` detects that it is not running inside a hosted iframe and automatically switches to `createFixtureTransport` using `src/fixtures.ts`.

## 2. Connect to a Live LoamBase Workspace

```bash
npx @loambase/osdk-cli@latest init --base-url https://your-tenant.loambase.com --token pat_your_token_here
pnpm dev
npx @loambase/osdk-cli@latest app dev --upstream http://localhost:5173
```

## 3. Generate Typed SDK, Verify & Deploy

```bash
npx @loambase/osdk-cli@latest generate --target bridge --agents-md --with-fixtures --out ./src/generated
npx @loambase/osdk-cli@latest verify --sdk-dir ./src/generated
pnpm build
npx @loambase/osdk-cli@latest app check ./dist
npx @loambase/osdk-cli@latest app deploy ./dist --app-name my_starter_app --publish
```
