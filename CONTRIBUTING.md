# Contributing

## Setup and checks

The repository uses [Bun](https://bun.sh) for installs; scripts run through npm. Use Node.js 24+ for the lint and test tooling. The published library keeps Node.js 14+ runtime support.

```sh
bun install
npm run lint
npm test
npm run test:types
npm run test:consumer
```

- `npm test` and `npm run test:types` run offline against a fake Steam transport and independent wire fixtures. They don't verify live Steam authentication or Game Coordinator behavior.
- `npm run test:consumer` packs the library and installs it in separate consumer projects (Node.js 14–24, steam-user 4.2.0, 4.29.3 and 5.3.0, TypeScript 5.9 and 7.0).
- The development dependency uses steam-user 5; consumers may keep using the supported steam-user 4 API.

Contributions should include regression tests for protocol or behavior changes, and a successful documentation build when docs change.

## Protobuf updates

```sh
npm run update-protos                    # download from GameTracking-CS2 and regenerate
PROTO_REF=<commit> npm run update-protos # reproduce a specific upstream snapshot
```

Each download uses a single upstream commit. `generate-protos` also regenerates `lib/wire-schema.json` and `types/responses.d.ts`; CI checks that both are up to date. Record the snapshot in `CHANGELOG.md`, `RELEASE_NOTES.md`, `FEATURE_SUPPORT.md` and `docs/guide/protocol.md`.

## Live verification

Authenticated checks are opt-in through `npm run test:live` and never run in CI. See [Verifying against a live account](https://sak0a.github.io/node-cs2/guide/protocol.html#verifying-against-a-live-account) for credentials, case selection and exit codes. Never commit credentials, maFiles or refresh tokens.

To try the login helper against a real account, copy `examples/.env.example` to `examples/.env` (git-ignored), fill it in and run `node --env-file=examples/.env examples/login.js`.

## Documentation

The docs live in `docs/` as hand-written Markdown, built with VitePress and published to <https://sak0a.github.io/node-cs2/>.

```sh
npm run docs:dev      # local dev server
npm run docs:build    # production build
npm run docs:preview  # preview the production build
```

The build also generates `llms.txt`, `llms-full.txt` and a `.md` copy of every page via `vitepress-plugin-llms`. Give each page a `description` in its frontmatter; it becomes the page summary in `llms.txt`.

When you change a public method, event or option, update `types/`, `docs/api.md` and the matching guide. `DETAILED_DOCUMENTATION.md` and `EXAMPLES.md` only point to the site; they stay in the package for old links.

The `Documentation` workflow builds the site on pull requests and deploys `docs/.vitepress/dist` to GitHub Pages on pushes to `master`. Pages must be enabled with **GitHub Actions** as the source.
