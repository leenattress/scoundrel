# AGENTS.md

## Package manager: pnpm only

This project builds **only with pnpm**. Never use npm, Yarn, or Bun.

- Install dependencies: `pnpm install`
- Start dev server: `pnpm dev`
- Production build: `pnpm build`
- Preview build: `pnpm preview`
- Add a dependency: `pnpm add <pkg>`
- Add a dev dependency: `pnpm add -D <pkg>`

Rules:

- Use `pnpm-lock.yaml` as the only lockfile. Do not create or commit
  `package-lock.json` or `yarn.lock`.
- Do not run `npm install`, `npx`, `yarn`, or `bun` in this repo.
  Use `pnpm dlx` / `pnpm exec` if a one-off command is needed.
- If `node_modules` was created by another package manager, delete it and
  reinstall with `pnpm install`.
- Pin the package manager in `package.json` via the `packageManager` field
  when changing versions.
