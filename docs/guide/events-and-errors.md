---
description: node-cs2 events, RequestError codes and the uncertain flag, request queuing and quarantine, timeouts, cancelPendingRequests() and dispose(), plus troubleshooting for GC connections.
---

# Events, errors & timeouts

This page explains how node-cs2 reports results and failures: the events it emits, the `RequestError` type, how requests are queued and quarantined, how to change timeouts and how to debug a connection that doesn't work.

## Always listen for `error`

`NodeCS2` is an `EventEmitter`. It emits `error` when an incoming GC message can't be decoded and when the GC rejects the logon (`ClientLogonFatalError`). Node.js throws an `error` event that has no listener, which would crash your process. Attach one, and one on the steam-user client too:

```js
cs2.on('error', (err) => console.error('GC error:', err.message));
user.on('error', (err) => console.error('Steam error:', err.message));
```

A logon fatal error has `err.code` (the GC's error code) and `err.country`. The hello loop stops after it; see [troubleshooting](#no-connectedtogc).

## Events

| Event                           | Arguments                        | Emitted when                                                          |
| ------------------------------- | -------------------------------- | --------------------------------------------------------------------- |
| `connectedToGC`                 | none                             | A GC session starts; `cs2.inventory` is loaded                        |
| `disconnectedFromGC`            | `reason` (`GCConnectionStatus`)  | An active GC session ends                                             |
| `connectionStatus`              | `status`, `data`                 | The GC reports its connection status                                  |
| `accountData`                   | `data`                           | The GC sends your matchmaking hello; also stored in `cs2.accountData` |
| `inspectItemInfo`               | `item`                           | Any inspection result arrives                                         |
| `inspectItemInfo#<itemid>`      | `item`                           | The result for one item arrives                                       |
| `inspectItemTimedOut`           | `assetid` (string)               | A GC inspection timed out                                             |
| `inspectItemTimedOut#<assetid>` | `assetid`                        | Same, for one asset                                                   |
| `playersProfile`                | `profile`                        | A player profile arrives                                              |
| `playersProfile#<steamid64>`    | `profile`                        | The profile for one SteamID arrives                                   |
| `matchList`                     | `matches`, `data`                | Match data arrives                                                    |
| `itemAcquired`                  | `item`                           | An item is added to the inventory                                     |
| `itemChanged`                   | `oldItem`, `newItem`             | An inventory item changes                                             |
| `itemRemoved`                   | `item`                           | An item leaves the inventory                                          |
| `itemCustomizationNotification` | `itemIds` (`string[]`), `type`   | The GC reports a customization result                                 |
| `craftingComplete`              | `recipe`, `itemIds` (`string[]`) | A craft finishes                                                      |
| `xpShopNotification`            | `data`                           | XP shop state arrives                                                 |
| `recurringMissionSchema`        | `schema`                         | The mission schedule arrives                                          |
| `premierSeasonSummary`          | `summary`                        | A Premier season summary arrives                                      |
| `matchmakingSearchStats`        | `stats`                          | Matchmaking search statistics arrive                                  |
| `debug`                         | `message`                        | Every GC message sent or received, and connection details             |
| `error`                         | `err`                            | See above                                                             |

`GCConnectionStatus` values: `HAVE_SESSION` (0), `GC_GOING_DOWN` (1), `NO_SESSION` (2), `NO_SESSION_IN_LOGON_QUEUE` (3), `NO_STEAM` (4). Statuses newer than the bundled schema are passed through as numbers.

Decoded payloads follow one convention: 64-bit integers are decimal strings, absent scalar fields and messages are `null`, repeated fields are arrays. Their TypeScript types are generated from the protobuf schema (`types/responses.d.ts`).

## RequestError

Methods that wait for the GC reject their Promise, or call their callback, with `NodeCS2.RequestError`:

```js
const { RequestError } = require('node-cs2');

try {
	await cs2.extractSticker(itemId, 0);
} catch (err) {
	if (err instanceof RequestError) console.error(err.code, err.uncertain, err.message);
}
```

| `code`                      | Meaning                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `TIMEOUT`                   | No matching answer within the timeout                                              |
| `CANCELLED`                 | `cancelPendingRequests()` or `dispose()` cancelled the request                     |
| `DISCONNECTED`              | The GC session or the Steam connection was lost                                    |
| `DISPOSED`                  | The request started after `dispose()`                                              |
| `NOT_CONNECTED`             | The steam-user client isn't logged in, so nothing was sent                         |
| `SEND_FAILED`               | Sending threw an error                                                             |
| `UNCERTAIN_PREVIOUS_RESULT` | An earlier request with the same key failed after being sent; this one wasn't sent |

`uncertain` is `true` when a **mutation** (crate, sticker, patch, keychain, reward, volatile reward) was sent and then failed. The GC may have carried it out. Check the inventory before doing anything else, and never retry it automatically.

Validation problems are not `RequestError`s. Invalid inspect IDs throw a `RangeError`, invalid share codes, leaderboard names and commendations throw an `Error` synchronously, and `getCasketContents()` / `loadVolatileItemContents()` reject with a plain `Error` when the item isn't in the inventory.

## Request lifecycle

- **Keys.** Every request has a correlation key: the asset ID for inspections, the SteamID for profiles, the item ID for item operations and storage units, one shared key for free and volatile rewards, one for mission rewards and one for the mission schedule.
- **Queuing.** Requests with the same key are sent one at a time; the next starts after the previous one finishes. Different keys run in parallel.
- **Quarantine.** When a request fails after it was sent, its key is quarantined for the lifetime of the `NodeCS2` instance. Later requests with that key reject with `UNCERTAIN_PREVIOUS_RESULT` without being sent. This also applies to reads: after an inspection of an asset times out, that asset can't be inspected again by this instance. Requests that failed before sending (`NOT_CONNECTED`, queued requests that were cancelled) don't quarantine. A reconnect doesn't reset quarantine.
- **Starting over.** After you have checked what happened, `dispose()` the instance and create a new `NodeCS2`. Because the game is already running, relaunch it so the new instance connects: `user.gamesPlayed([])`, then `user.gamesPlayed([730])`.
- **No retries.** node-cs2 never retries a request on its own.

Fire-and-forget methods (`nameItem`, `deleteItem`, `craft`, `addToCasket`, `removeFromCasket`, `removeKeychain`, `commendPlayer`, `setLeaderboardSafeName`, `acknowledgeRentalExpiration`, `acknowledgeXPShopTracks`, `ackPetEvent`) and the match requests have no lifecycle. Coordinate them yourself.

### Cancelling and disposing

```js
cs2.cancelPendingRequests(); // rejects active and queued requests with CANCELLED
cs2.cancelPendingRequests('DISCONNECTED'); // or with another RequestError code
cs2.dispose(); // cancels, stops the hello loop and detaches from steam-user for good
```

Both clear timers and node-cs2's internal listeners. Your own event listeners stay attached. Neither retries anything.

## Callback conventions

Every method that returns a Promise also accepts a callback as its last argument, and then returns `undefined`. The callback shapes differ for historical reasons:

| Methods                 | Callback                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `inspectItem`           | `(item)`, called only on success. Timeouts emit `inspectItemTimedOut`; other failures are not reported |
| `requestPlayersProfile` | `(profileOrError)`, a single argument                                                                  |
| All others              | `(err, result)`, error first                                                                           |

Prefer Promises: they report every failure as a `RequestError`.

## Timeouts

Timeouts are instance properties in milliseconds. They are unset until you assign them; the defaults apply until then.

| Property               | Default | Used by                                                                              |
| ---------------------- | ------- | ------------------------------------------------------------------------------------ |
| `_inspectTimeout`      | 10000   | `inspectItem`                                                                        |
| `_profileTimeout`      | 10000   | `requestPlayersProfile`                                                              |
| `_missionTimeout`      | 10000   | `requestRecurringMissionSchedule`                                                    |
| `_stickerTimeout`      | 10000   | `extractSticker`, `encapsulateSticker`, `applyPatch`, `removePatch`, `applyKeychain` |
| `_rewardTimeout`       | 10000   | `redeemFreeReward`, `redeemMissionReward`                                            |
| `_casketTimeout`       | 30000   | `getCasketContents`                                                                  |
| `_volatileItemTimeout` | 30000   | `loadVolatileItemContents`, `claimVolatileItemReward`                                |
| `_crateTimeout`        | 30000   | `openCrate`                                                                          |

```js
const cs2 = new NodeCS2(user);
cs2._inspectTimeout = 20000;
cs2._crateTimeout = 60000;
```

## Debug logging

```js
cs2.on('debug', (message) => console.log('[node-cs2]', message));
```

This logs every GC message sent and received (`Sending GC message ClientHello`, `Got handled GC message ClientWelcome`…), hello retries and connection status changes.

## Troubleshooting

### No `connectedToGC`

- Call `user.gamesPlayed([730])` after `loggedOn`. Without it, the GC ignores the client.
- Construct `NodeCS2` before the game launches. An instance created later never sees steam-user's `appLaunched` event, and `helloGC()` does nothing. Relaunch with `gamesPlayed([])` then `gamesPlayed([730])`.
- Turn on `debug` logging. Repeated `Sending hello` lines with no `ClientWelcome` mean the GC isn't answering: it may be down, or the account may lack access to CS2.
- After a logon fatal error (an `error` event with `err.code`), the hello loop stops. Fix the cause, then relaunch the game as above.
- Another session playing a game on the same account blocks yours. steam-user's `gamesPlayed(apps, true)` kicks the other session.

### Every request times out

The request was probably sent without a GC session: node-cs2 only checks that steam-user is logged in. Check `cs2.haveGCSession`, and wait for `connectedToGC` before sending.

### `UNCERTAIN_PREVIOUS_RESULT`

An earlier request with the same key failed after it was sent. See [request lifecycle](#request-lifecycle).

### `NOT_CONNECTED`

steam-user isn't logged in (`user.steamID` is not set), so the request wasn't sent. Wait for `loggedOn` and `connectedToGC`.

### `globaloffensive v2 only supports steam-user v4.2.0 or later`

The constructor received something other than a steam-user 4.2+ client. The message still uses the name of the original package.
