---
description: Install node-cs2 and steam-user, log in, connect to the CS2 Game Coordinator and make a first request. Explains the connection lifecycle.
---

# Getting started

node-cs2 is a CommonJS Node.js library for the Counter-Strike 2 Game Coordinator (GC). It doesn't connect to Steam itself: you pass it a [steam-user](https://github.com/DoctorMcKay/node-steam-user) client, and node-cs2 talks to the GC through it. This page covers installation, a first working script and how the connection is established.

## Install

Node.js **14 or newer** is required at runtime. `steam-user` is a peer dependency (version 4.2.0 or newer; 4.28 or newer for refresh-token login), so install both:

::: code-group

```sh [npm]
npm install node-cs2 steam-user
```

```sh [pnpm]
pnpm add node-cs2 steam-user
```

```sh [yarn]
yarn add node-cs2 steam-user
```

```sh [bun]
bun add node-cs2 steam-user
```

:::

TypeScript declarations are included. Use `import NodeCS2 = require('node-cs2')` in TypeScript, or `import NodeCS2 from 'node-cs2'` with `esModuleInterop`.

## A first script

This script logs in, connects to the GC, reads your own profile and exits. It reads credentials from environment variables; see [Steam login](./steam-login.md) for all options.

```sh
export STEAM_ACCOUNT_NAME=yourname
export STEAM_PASSWORD='your password'
export STEAM_SHARED_SECRET='base64 secret' # only for accounts with the Steam Mobile Authenticator
```

```js
const SteamUser = require('steam-user');
const NodeCS2 = require('node-cs2');

const user = new SteamUser();
const cs2 = new NodeCS2(user); // create it before the game launches

user.on('loggedOn', () => {
	user.gamesPlayed([730]); // "launch" CS2 so the Game Coordinator accepts us
});

user.on('error', (err) => console.error('Steam error:', err.message));
cs2.on('error', (err) => console.error('GC error:', err.message));

cs2.on('connectedToGC', async () => {
	try {
		const profile = await cs2.requestPlayersProfile(user.steamID);
		console.log(`Account ${profile.account_id}, level ${profile.player_level}`);
	} catch (err) {
		console.error(`Request failed [${err.code}]: ${err.message}`);
	} finally {
		cs2.dispose();
		user.logOff();
	}
});

NodeCS2.login(user, { tokenStore: '.steam-tokens' })
	.then(({ method }) => console.log(`Logged in via ${method}`))
	.catch((err) => {
		console.error(`Steam login failed [${err.code}]: ${err.message}`);
		process.exit(1);
	});
```

The first run logs in with the password and saves a refresh token to `.steam-tokens/`. Later runs use the token and need no password or Steam Guard code. Add `.steam-tokens/` to `.gitignore`.

## Connection lifecycle

1. **Log in to Steam.** `NodeCS2.login(user)` (or your own `user.logOn(...)`) emits `loggedOn` on the steam-user client.
2. **Launch CS2.** Call `user.gamesPlayed([730])`. steam-user then emits `appLaunched` with `730`.
3. **Hello.** On `appLaunched`, node-cs2 starts sending the GC hello automatically: first after 500 ms, then with exponential backoff up to 60 s until the GC answers. You don't need to call `helloGC()`.
4. **Session.** When the GC welcomes the client, node-cs2 loads your inventory into `cs2.inventory`, sets `cs2.haveGCSession = true` and emits `connectedToGC`. The GC usually also sends your account data (`accountData` event and property).
5. **Lost session.** If the GC reports a status other than `HAVE_SESSION`, node-cs2 emits `disconnectedFromGC` with the status, rejects pending requests with `DISCONNECTED` and starts the hello loop again. If steam-user disconnects or errors, pending requests are rejected the same way. After steam-user logs back in, call `gamesPlayed([730])` again; registering it in the `loggedOn` handler, as above, does this for you.

::: tip Create NodeCS2 before the game launches
node-cs2 learns that CS2 is running from steam-user's `appLaunched` event. If you construct it after `gamesPlayed([730])` has already taken effect, it never sees that event and `helloGC()` does nothing. Construct `NodeCS2` right after `SteamUser`.
:::

Wait for `connectedToGC` before sending requests. node-cs2 only checks that steam-user is logged in: a request sent before the GC session exists is sent anyway and usually ends with a `TIMEOUT` error. See [events, errors & timeouts](./events-and-errors.md).

## Shutting down

```js
cs2.dispose(); // rejects pending requests and detaches node-cs2 from the steam-user client
user.logOff();
```

A disposed instance can't be reused. If you need a new `NodeCS2` for a client that is still logged in, relaunch the game after creating it (`user.gamesPlayed([])`, then `user.gamesPlayed([730])`) so the new instance sees `appLaunched` and connects.

## What next

| Task                                                      | Page                                                     |
| --------------------------------------------------------- | -------------------------------------------------------- |
| Refresh tokens, Steam Guard, the `node-cs2 login` command | [Steam login & Steam Guard](./steam-login.md)            |
| Inspect a skin from an inspect link                       | [Inspecting items](./inspecting-items.md)                |
| Storage units, crates, stickers, patches, keychains       | [Inventory & item operations](./inventory.md)            |
| Share codes, live games, player profiles                  | [Matches & profiles](./matches-and-profiles.md)          |
| XP shop, recurring missions, Premier                      | [XP shop, missions & Premier](./xp-shop-and-missions.md) |
| Error codes, timeouts, troubleshooting                    | [Events, errors & timeouts](./events-and-errors.md)      |
| Every method and event                                    | [API reference](../api.md)                               |

## Using an AI assistant?

The whole documentation is available as plain Markdown for LLMs: [`llms.txt`](/llms.txt) (index) and [`llms-full.txt`](/llms-full.txt) (everything in one file). Every page also has a **Copy page** button.
