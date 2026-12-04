---
description: Inspect CS2 items with inspectItem() - inventory (S) and market (M) links through the Game Coordinator, embedded links decoded locally, the returned item fields, timeouts and bulk inspection.
---

# Inspecting items

`cs2.inspectItem()` returns an item's paint, wear, seed, stickers, keychains and other preview data. This page covers the accepted inputs, the result fields and how failures are reported.

## Two kinds of inspect links

| Link              | Token at the end of the link        | How it's resolved                                   |
| ----------------- | ----------------------------------- | --------------------------------------------------- |
| Inventory link    | `S<owner SteamID64>A<asset ID>D<d>` | Request to the Game Coordinator; needs a GC session |
| Market link       | `M<listing ID>A<asset ID>D<d>`      | Request to the Game Coordinator; needs a GC session |
| Embedded CS2 link | a long hex token, e.g. `00180720…`  | Decoded locally; no Steam login or GC needed        |

Pass the whole link, with or without the `steam://rungame/...` prefix, URL-encoded or not:

```js
const item = await cs2.inspectItem(
	'steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20S76561198857794835A45540551473D7523863830991655521'
);
console.log(item.defindex, item.paintindex, item.paintseed, item.paintwear);
```

You can also pass the parts of a legacy link separately: `inspectItem(owner, assetid, d)`. `owner` is the SteamID64 from `S…`, or the market listing ID from `M…`. A value that isn't a valid individual SteamID is sent as a market listing ID.

```js
const item = await cs2.inspectItem('76561198857794835', '45540551473', '7523863830991655521');
```

IDs are 64-bit values. Pass them as decimal strings; numbers are accepted only as safe integers. Invalid IDs throw a `RangeError` synchronously, before anything is sent.

## A complete example

```js
const SteamUser = require('steam-user');
const NodeCS2 = require('node-cs2');

const links = process.argv.slice(2); // inspect links from the command line
const user = new SteamUser();
const cs2 = new NodeCS2(user);

user.on('loggedOn', () => user.gamesPlayed([730]));
cs2.on('error', (err) => console.error('GC error:', err.message));

cs2.once('connectedToGC', async () => {
	for (const link of links) {
		try {
			const item = await cs2.inspectItem(link);
			console.log(item.itemid, {
				defindex: item.defindex,
				paintindex: item.paintindex,
				paintseed: item.paintseed,
				paintwear: item.paintwear,
				stickers: item.stickers.map((s) => s.sticker_id)
			});
		} catch (err) {
			console.error(`Inspect failed [${err.code}]: ${err.message}`);
		}
		await new Promise((resolve) => setTimeout(resolve, 1000)); // space out GC requests
	}
	cs2.dispose();
	user.logOff();
});

NodeCS2.login(user, { tokenStore: '.steam-tokens' }).catch((err) => {
	console.error(`Steam login failed [${err.code}]: ${err.message}`);
	process.exit(1);
});
```

node-cs2 doesn't rate-limit requests itself. Inspect sequentially with a pause, as above, rather than firing hundreds of requests at once.

## Embedded links

CS2 also produces inspect links that carry the item data in the link itself. node-cs2 decodes them locally: no login, no GC session, and the result has the same shape as a GC response.

```js
const NodeCS2 = require('node-cs2');
const SteamUser = require('steam-user');

const cs2 = new NodeCS2(new SteamUser()); // never logged in

cs2
	.inspectItem(process.env.INSPECT_URL) // an embedded link
	.then((item) => console.log(item.defindex, item.paintseed, item.paintwear))
	.catch((err) => console.error(err.message));
```

A malformed embedded link (bad encoding, odd token length, wrong checksum, invalid item data) throws an `Error` synchronously. To decode or create inspect links without a steam-user client at all, for example in a browser, use [cs2-inspect-lib](https://sak0a.github.io/cs2-inspect-lib/).

## The item

Every result is normalized the same way, whether it came from the GC or an embedded link. Absent scalar fields are `null`; arrays are always arrays.

| Field                                             | Type             | Notes                                                                       |
| ------------------------------------------------- | ---------------- | --------------------------------------------------------------------------- |
| `itemid`                                          | `string`         | 64-bit item ID                                                              |
| `accountid`                                       | `number \| null` | 32-bit owner account ID                                                     |
| `defindex`                                        | `number`         | Item definition (weapon, knife, glove…)                                     |
| `paintindex`                                      | `number`         | Paint kit                                                                   |
| `paintseed`                                       | `number`         | Pattern seed                                                                |
| `paintwear`                                       | `number \| null` | Float value as a 32-bit float, e.g. `0.15000000596046448`; `null` if absent |
| `rarity`, `quality`, `origin`, `inventory`        | `number`         |                                                                             |
| `killeaterscoretype`, `killeatervalue`            | `number \| null` | StatTrak type and count                                                     |
| `customname`                                      | `string \| null` | Last entry of `customnames` (compatibility alias)                           |
| `customnames`                                     | `string[]`       | All custom names, in order; `[]` if unnamed                                 |
| `stickers`, `keychains`, `variations`             | `StickerLike[]`  | See below                                                                   |
| `style`, `upgrade_level`                          | `number \| null` |                                                                             |
| `musicindex`, `entindex`, `questid`, `dropreason` | `number \| null` |                                                                             |
| `pet_food_expiration_date`                        | `number \| null` | Raw uint32 value                                                            |
| `blobdata`                                        | `Buffer \| null` | Opaque bytes, not interpreted                                               |

The result also contains `petindex` (`number | null`), which the TypeScript `ItemInfo` type doesn't declare yet.

Stickers, keychains and variations share one shape:

| Field                                          | Type             |
| ---------------------------------------------- | ---------------- |
| `slot`, `sticker_id`                           | `number`         |
| `wear`, `scale`, `rotation`, `tint_id`         | `number \| null` |
| `offset_x`, `offset_y`, `offset_z`             | `number \| null` |
| `pattern`, `highlight_reel`, `wrapped_sticker` | `number \| null` |

Wear is a 32-bit float on the wire. Compare it approximately, not with `===`.

## Callbacks and events

Every call also emits `inspectItemInfo` (all items) and `inspectItemInfo#<itemid>` (one item) when data arrives.

The callback form receives only successful results:

```js
cs2.inspectItem(link, (item) => console.log(item.paintwear));
cs2.on('inspectItemTimedOut', (assetid) => console.warn(`No answer for ${assetid}`));
```

On a timeout the callback is never called; node-cs2 emits `inspectItemTimedOut` and `inspectItemTimedOut#<assetid>` instead. Other failures are only visible through the Promise form, so prefer `await cs2.inspectItem(...)`.

## Timeouts and repeated requests

- The GC has 10 seconds to answer by default. Change it with `cs2._inspectTimeout = 20000` (milliseconds).
- Requests for different asset IDs run in parallel. Requests for the same asset ID are queued and sent one at a time.
- After a request for an asset ID has been sent and then failed (for example `TIMEOUT`), that asset ID is quarantined for the lifetime of the `NodeCS2` instance: later requests for it reject with `UNCERTAIN_PREVIOUS_RESULT` without being sent. To try again, `dispose()` the instance, create a new one and relaunch CS2 with `user.gamesPlayed([])` followed by `user.gamesPlayed([730])` so the new instance connects.

See [events, errors & timeouts](./events-and-errors.md) for all error codes.
