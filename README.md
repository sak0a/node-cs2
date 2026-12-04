# node-cs2

[![npm version](https://badge.fury.io/js/node-cs2.svg)](https://www.npmjs.com/package/node-cs2)
[![Node.js Version](https://img.shields.io/node/v/node-cs2.svg)](https://nodejs.org/)
[![Downloads](https://img.shields.io/npm/dm/node-cs2.svg)](https://npmjs.com/package/node-cs2)
[![Documentation](https://img.shields.io/badge/docs-VitePress-blue)](https://sak0a.github.io/node-cs2/)
[![Sponsor](https://img.shields.io/badge/sponsor-♥-ea4aaa?logo=githubsponsors)](https://github.com/sponsors/sak0a)
[![PayPal](https://img.shields.io/badge/PayPal-donate-0070ba?logo=paypal)](https://www.paypal.com/paypalme/sakoacom)

A Node.js client for the Counter-Strike 2 Game Coordinator, built on [steam-user](https://github.com/DoctorMcKay/node-steam-user). Inspect items, manage inventories and storage units, read match and profile data, and log in headlessly with automatic Steam Guard codes. Ships current [GameTracking-CS2](https://github.com/SteamDatabase/GameTracking-CS2) protobufs.

**[Read the documentation →](https://sak0a.github.io/node-cs2/)**

## Install

Requires Node.js **14+** and `steam-user` **4.2+** (4.28+ for refresh-token login), a peer dependency.

```sh
npm install node-cs2 steam-user
# or
pnpm add node-cs2 steam-user
yarn add node-cs2 steam-user
bun add node-cs2 steam-user
```

## Quick start

Set `STEAM_ACCOUNT_NAME`, `STEAM_PASSWORD` and, for accounts with the Steam Mobile Authenticator, `STEAM_SHARED_SECRET` (or `STEAM_REFRESH_TOKEN`).

```js
const SteamUser = require('steam-user');
const NodeCS2 = require('node-cs2');

const user = new SteamUser();
const cs2 = new NodeCS2(user); // create it before the game launches

user.on('loggedOn', () => user.gamesPlayed([730])); // launch CS2; the GC hello is automatic
cs2.on('error', (err) => console.error('GC error:', err.message));

cs2.on('connectedToGC', async () => {
	const item = await cs2.inspectItem(
		'steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20S76561198857794835A45540551473D7523863830991655521'
	);
	console.log(item.defindex, item.paintindex, item.paintseed, item.paintwear);
});

// Refresh token first, then password + automatic Steam Guard code. Never prompts.
NodeCS2.login(user, { tokenStore: '.steam-tokens' }).catch((err) => {
	console.error(`Steam login failed [${err.code}]: ${err.message}`);
	process.exit(1);
});
```

Accounts with email Steam Guard log in once with `npx node-cs2 login` and use the saved refresh token afterwards. See [Steam login & Steam Guard](https://sak0a.github.io/node-cs2/guide/steam-login.html).

## What's included

- **Item inspection** of inventory and market links through the GC; embedded CS2 links decode locally.
- **Full item data**: stickers, keychains, variations, `highlight_reel`, `wrapped_sticker`, custom names, StatTrak.
- **Inventory and storage units**, kept up to date from GC cache updates.
- **Item operations**: crates, stickers, patches, keychains, name tags, crafting, volatile (rental) items.
- **Match data and profiles**: share codes, live and recent games, player profiles, commendations.
- **XP shop, recurring missions and Premier** season data.
- **Headless Steam login** with refresh tokens, token stores and automatic Steam Guard mobile codes.
- **Promise and callback APIs** with request queuing, timeouts and structured `RequestError`s.
- **TypeScript declarations**, including types generated from the protobuf schema.
- **Compatible with `globaloffensive`**: same methods and events. See the [migration guide](https://sak0a.github.io/node-cs2/guide/migration.html).

## Documentation

| Guide                                                                                           | Covers                                                             |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [Getting started](https://sak0a.github.io/node-cs2/guide/getting-started.html)                  | Install, first script, connection lifecycle                        |
| [Steam login & Steam Guard](https://sak0a.github.io/node-cs2/guide/steam-login.html)            | `NodeCS2.login()`, token stores, 2FA, errors, `node-cs2 login` CLI |
| [Inspecting items](https://sak0a.github.io/node-cs2/guide/inspecting-items.html)                | Inspect links, item fields, timeouts                               |
| [Inventory & item operations](https://sak0a.github.io/node-cs2/guide/inventory.html)            | Inventory, storage units, crates, stickers, patches, keychains     |
| [Matches & profiles](https://sak0a.github.io/node-cs2/guide/matches-and-profiles.html)          | Share codes, live games, profiles, commendations                   |
| [XP shop, missions & Premier](https://sak0a.github.io/node-cs2/guide/xp-shop-and-missions.html) | Rewards, mission schedule, Premier summary                         |
| [Events, errors & timeouts](https://sak0a.github.io/node-cs2/guide/events-and-errors.html)      | Events, `RequestError`, request lifecycle, troubleshooting         |
| [API reference](https://sak0a.github.io/node-cs2/api.html)                                      | Every method, property, event and enum                             |
| [Protocol & feature support](https://sak0a.github.io/node-cs2/guide/protocol.html)              | Protobuf snapshot, decoding rules, verification matrix             |
| [Migrating from globaloffensive](https://sak0a.github.io/node-cs2/guide/migration.html)         | What stays the same and what changed                               |

**Using an AI assistant?** Point it at [`llms.txt`](https://sak0a.github.io/node-cs2/llms.txt) or [`llms-full.txt`](https://sak0a.github.io/node-cs2/llms-full.txt), the complete docs as plain Markdown.

Also in this repository: [FEATURE_SUPPORT.md](FEATURE_SUPPORT.md) (verification evidence), [CHANGELOG.md](CHANGELOG.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md).

## Related projects

- **[cs2-inspect-lib](https://github.com/sak0a/cs2-inspect-lib)** ([docs](https://sak0a.github.io/cs2-inspect-lib/)): TypeScript library for encoding and decoding CS2 inspect links, offline or in the browser. It uses node-cs2 for Steam lookups.

## Support

If node-cs2 saves you time, consider [sponsoring on GitHub](https://github.com/sponsors/sak0a) or a one-off [donation via PayPal](https://www.paypal.com/paypalme/sakoacom). Sponsorships help keep node-cs2 and cs2-inspect-lib in sync with CS2 updates.

Questions and bugs: [GitHub Issues](https://github.com/sak0a/node-cs2/issues).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, protobuf updates and the docs site.

## License and credits

MIT License — see [LICENSE](LICENSE).

- **Original author:** [DoctorMcKay](https://github.com/DoctorMcKay), creator of the [`globaloffensive`](https://github.com/DoctorMcKay/node-globaloffensive) package this library is forked from
- **Protobuf definitions:** [SteamDatabase GameTracking-CS2](https://github.com/SteamDatabase/GameTracking-CS2)
- **Maintainer:** [sak0a](https://github.com/sak0a)
