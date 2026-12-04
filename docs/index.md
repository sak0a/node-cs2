---
layout: home
description: node-cs2 is a Node.js client for the Counter-Strike 2 Game Coordinator, built on steam-user. Inspect items, manage inventories and log in headlessly with Steam Guard.
hero:
  name: node-cs2
  text: Talk to the CS2 Game Coordinator from Node.js.
  tagline: Inspect items, manage inventories and storage units, read match and profile data. Built on steam-user, with headless Steam login and current CS2 protobufs.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: API reference
      link: /api
features:
  - title: Inspect items
    details: Inventory and market links go through the Game Coordinator. Embedded CS2 links decode locally, without Steam.
    link: /guide/inspecting-items
    linkText: Inspect an item
  - title: Log in without prompts
    details: Refresh tokens, automatic Steam Guard mobile codes and a one-time CLI login. Never blocks on a terminal prompt.
    link: /guide/steam-login
    linkText: Set up Steam login
  - title: Work with inventories
    details: Storage units, crates, stickers, patches, keychains and name tags, with request queuing and structured errors.
    link: /guide/inventory
    linkText: Manage items
---

## A complete script

Set `STEAM_ACCOUNT_NAME`, `STEAM_PASSWORD` and, for accounts with the Steam Mobile Authenticator, `STEAM_SHARED_SECRET`. Then:

```js
const SteamUser = require('steam-user');
const NodeCS2 = require('node-cs2');

const user = new SteamUser();
const cs2 = new NodeCS2(user);

user.on('loggedOn', () => user.gamesPlayed([730])); // launch CS2; the GC hello is automatic
cs2.on('error', (err) => console.error('GC error:', err.message));

cs2.on('connectedToGC', async () => {
	const profile = await cs2.requestPlayersProfile(user.steamID);
	console.log('Level', profile.player_level);
	cs2.dispose();
	user.logOff();
});

NodeCS2.login(user, { tokenStore: '.steam-tokens' }).catch((err) => {
	console.error(`Steam login failed [${err.code}]: ${err.message}`);
	process.exit(1);
});
```

[Install the package →](./guide/getting-started.md)

## Current protocol

node-cs2 ships protobuf definitions from [GameTracking-CS2](https://github.com/SteamDatabase/GameTracking-CS2) and is kept in sync with CS2 updates. The [protocol page](./guide/protocol.md) lists the current snapshot and what has been verified.

## Inspect links without Steam

To encode or decode inspect links in a browser or without an account, use [cs2-inspect-lib](https://sak0a.github.io/cs2-inspect-lib/), a TypeScript library from the same author. It uses node-cs2 for its Steam lookups.

## Support the project

node-cs2 and cs2-inspect-lib are maintained in spare time and kept in sync with CS2 protocol updates. If they save you work, consider [sponsoring on GitHub](https://github.com/sponsors/sak0a) or a one-off [donation via PayPal](https://www.paypal.com/paypalme/sakoacom). ♥
