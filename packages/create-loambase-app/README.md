# create-loambase-app

Scaffold a new LoamBase Foundry custom React 19 or Vue 3 app in seconds.

## Usage

```bash
npm create loambase-app@latest my-warroom
# or non-interactive:
npm create loambase-app@latest my-warroom -- --template coldchain --mode offline --yes
# Vue 3 starter:
npm create loambase-app@latest my-vue-app -- --template vue --mode offline --yes
```

### Options

- `--template <name>`: `starter` | `vue` | `infra` | `coldchain` | `finance` | `energy` | `ecommerce`
- `--mode <mode>`: `offline` | `demo` | `live`
- `--sdk-version <range>`: `@loambase/osdk-{react,vue,runtime}` SemVer range (defaults to `^<current-package-version>`)
- `-y, --yes`: skip interactive prompts

Licensed under [Apache-2.0](./LICENSE).
