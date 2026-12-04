---
description: Complete node-cs2 API reference - module exports, the NodeCS2 constructor, static members, properties, every method with parameters and return values, events, enums and the node-cs2/auth module.
---

# API reference

This page lists the public API of node-cs2. Signatures match the TypeScript declarations shipped in `types/index.d.ts` and `types/auth.d.ts`. The guides explain each area with complete examples.

IDs of items, assets and SteamIDs are 64-bit values: pass them as decimal strings. `SteamID` means an instance of the [steamid](https://www.npmjs.com/package/steamid) package, such as `user.steamID`.

## Module exports

| Import                     | Contains                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `require('node-cs2')`      | The `NodeCS2` class with the static members below                                   |
| `require('node-cs2/auth')` | `login`, `SteamAuthError`, `fileTokenStore` — see [`node-cs2/auth`](#node-cs2-auth) |

## Constructor

```js
const SteamUser = require('steam-user');
const NodeCS2 = require('node-cs2');

const cs2 = new NodeCS2(new SteamUser());
```

### `new NodeCS2(steam)`

| Parameter | Type        | Description                |
| --------- | ----------- | -------------------------- |
| `steam`   | `SteamUser` | A steam-user 4.2.0+ client |

Throws an `Error` (`globaloffensive v2 only supports steam-user v4.2.0 or later…`) for anything else. Construct it before the client launches CS2; see the [connection lifecycle](./guide/getting-started.md#connection-lifecycle).

## Static members

| Member                                  | Description                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `NodeCS2.login(steam, options?)`        | Headless Steam login. Same function as `require('node-cs2/auth').login`. See [Steam login](./guide/steam-login.md) |
| `NodeCS2.SteamAuthError`                | Error class rejected by `login()`                                                                                  |
| `NodeCS2.RequestError`                  | Error class for failed GC requests: `code`, `uncertain`                                                            |
| `NodeCS2.GCConnectionStatus`            | Enum, see [enums](#enums)                                                                                          |
| `NodeCS2.ItemCustomizationNotification` | Enum, see [enums](#enums)                                                                                          |

## Properties

| Property                                                                                                                                                | Type                       | Description                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `haveGCSession`                                                                                                                                         | `boolean`                  | `true` between `connectedToGC` and the session ending                                                                                                                        |
| `inventory`                                                                                                                                             | `EconItem[]`               | Your inventory, loaded when the session starts and kept up to date. `undefined` before the first session. See [inventory fields](./guide/inventory.md#reading-the-inventory) |
| `accountData`                                                                                                                                           | `AccountData \| undefined` | Your matchmaking hello (rank, level, XP…); set when `accountData` is emitted                                                                                                 |
| `_inspectTimeout`, `_profileTimeout`, `_missionTimeout`, `_stickerTimeout`, `_rewardTimeout`, `_casketTimeout`, `_volatileItemTimeout`, `_crateTimeout` | `number`                   | Request timeouts in ms; unset means the default. See [timeouts](./guide/events-and-errors.md#timeouts)                                                                       |

## Request methods

These methods wait for a GC answer. Called without a callback they return a Promise; with a callback they return `undefined`. Failures are `RequestError`s with a `code`; see [RequestError](./guide/events-and-errors.md#requesterror). Requests with the same key are queued, and a key whose sent request failed is quarantined; see [request lifecycle](./guide/events-and-errors.md#request-lifecycle).

### `inspectItem(inspectLink[, callback])` / `inspectItem(owner, assetid, d[, callback])`

Inspects an item. See [Inspecting items](./guide/inspecting-items.md).

| Parameter     | Type                | Description                                                                                  |
| ------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| `inspectLink` | `string`            | Full inspect link: legacy `S…A…D…` / `M…A…D…` (sent to the GC) or embedded (decoded locally) |
| `owner`       | `string \| SteamID` | Owner SteamID64 (`S`) or market listing ID (`M`)                                             |
| `assetid`     | `string`            | Asset ID (`A`)                                                                               |
| `d`           | `string`            | `D` value                                                                                    |
| `callback`    | `(item) => void`    | Called only on success                                                                       |

- **Resolves:** `ItemInfo` — fields are listed in [the item](./guide/inspecting-items.md#the-item).
- **Throws synchronously:** `RangeError` for IDs that aren't uint64 values; `Error` for malformed embedded links.
- **Events:** `inspectItemInfo`, `inspectItemInfo#<itemid>`; on timeout `inspectItemTimedOut`, `inspectItemTimedOut#<assetid>`.
- **Timeout:** `_inspectTimeout`, default 10000. **Key:** the asset ID.

### `requestPlayersProfile(steamid[, callback])`

| Parameter  | Type                       | Description                        |
| ---------- | -------------------------- | ---------------------------------- |
| `steamid`  | `string \| SteamID`        | A public individual account        |
| `callback` | `(profileOrError) => void` | Receives the profile or an `Error` |

- **Resolves:** `PlayerProfile` (decoded `CMsgGCCStrike15_v2_MatchmakingGC2ClientHello` with `account_id`).
- **Rejects:** `Error('Invalid SteamID')` unless `steamid` is a public individual account; `RequestError` for request failures. A string that can't be parsed as a SteamID throws synchronously.
- **Events:** `playersProfile`, `playersProfile#<steamid64>`.
- **Timeout:** `_profileTimeout`, default 10000. **Key:** the SteamID.

### `getCasketContents(casketId[, callback])`

Loads the contents of a storage unit.

| Parameter  | Type                   | Description          |
| ---------- | ---------------------- | -------------------- |
| `casketId` | `string`               | Storage unit item ID |
| `callback` | `(err, items) => void` | Error-first          |

- **Resolves:** `EconItem[]`, the inventory items whose `casket_id` is `casketId`. Answers from `inventory` without a request when all items are loaded, and with `[]` for an empty unit.
- **Rejects:** `Error` if no item with that ID is in `inventory`.
- **Timeout:** `_casketTimeout`, default 30000. **Key:** the casket ID.

### `loadVolatileItemContents(volatileItemId[, callback])`

| Parameter        | Type                   | Description               |
| ---------------- | ---------------------- | ------------------------- |
| `volatileItemId` | `string`               | Volatile (rental) item ID |
| `callback`       | `(err, items) => void` | Error-first               |

- **Resolves:** `EconItem[]`: inventory items whose `volatile_item_id` or `id` equals `volatileItemId`, after a `CasketContents` notification for that item.
- **Rejects:** `Error` if the item isn't in `inventory`.
- **Timeout:** `_volatileItemTimeout`, default 30000. **Key:** the item ID.

### `requestRecurringMissionSchedule([callback])`

- **Resolves:** `RecurringMissionSchema`: `{ missions: { period, mission_templates: Uint8Array[] }[] }`.
- **Callback:** `(err, schema)`.
- **Event:** `recurringMissionSchema`.
- **Timeout:** `_missionTimeout`, default 10000. **Key:** shared by all schedule requests.

### Item mutations

Each resolves with the item IDs (`string[]`) from the matching `itemCustomizationNotification`, or calls `(err, itemIds)`. A sent request that fails has `uncertain: true`. Never retry automatically.

| Method                                                                                                 | Parameters                                      | Matches notification                        | Timeout (default)              | Key                |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------- | ------------------------------ | ------------------ |
| `openCrate(toolItemId, subjectItemId[, forRental, pointsRemaining, volatileLimit][, callback])`        | key ID, crate ID, `boolean`, `number`, `number` | `UnlockCrate` containing `subjectItemId`    | `_crateTimeout` (30000)        | `subjectItemId`    |
| `extractSticker(itemId, stickerSlot[, callback])`                                                      | item ID, slot `number`                          | `ExtractSticker` containing `itemId`        | `_stickerTimeout` (10000)      | `itemId`           |
| `encapsulateSticker(stickerId[, callback])`                                                            | sticker item ID                                 | `EncapsulateSticker` containing `stickerId` | `_stickerTimeout` (10000)      | `stickerId`        |
| `applyPatch(itemId, patchId[, patchSlot][, callback])`                                                 | item ID, patch item ID, slot `number`           | `ApplyPatch` containing `itemId`            | `_stickerTimeout` (10000)      | `itemId`           |
| `removePatch(itemId, patchSlot[, callback])`                                                           | item ID, slot `number`                          | `RemovePatch` containing `itemId`           | `_stickerTimeout` (10000)      | `itemId`           |
| `applyKeychain(itemId, keychainId[, keychainSlot][, callback])`                                        | item ID, keychain item ID, slot `number`        | `ApplyKeychain` containing `itemId`         | `_stickerTimeout` (10000)      | `itemId`           |
| `claimVolatileItemReward(defindex[, callback])`                                                        | definition index `number`                       | `ClientRedeemFreeReward`                    | `_volatileItemTimeout` (30000) | shared reward key  |
| `redeemFreeReward(generationTime, redeemableBalance, items[, callback])`                               | `number`, `number`, `number[]` (uint64 `items`) | `ClientRedeemFreeReward`                    | `_rewardTimeout` (10000)       | shared reward key  |
| `redeemMissionReward(campaignId, redeemId, redeemableBalance, expectedCost[, bidControl][, callback])` | `number` × 4, optional `number`                 | `ClientRedeemMissionReward`                 | `_rewardTimeout` (10000)       | mission reward key |

Optional arguments can be left out before a callback: `openCrate(key, crate, cb)`, `applyPatch(item, patch, cb)`, `redeemMissionReward(a, b, c, d, cb)`.

## Fire-and-forget methods

These send one message and return `undefined`. They don't wait for, or report, a GC answer.

| Method                                                      | Description                                                                                                                                                                                                                    | Throws                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `helloGC()`                                                 | Starts the hello loop if CS2 is running and no session or loop is active. Normally automatic after `appLaunched`                                                                                                               | —                                               |
| `requestGame(shareCodeOrDetails)`                           | Full match info for a share code string or `{ matchId, outcomeId, token }`. Answer: `matchList`                                                                                                                                | `Error` for invalid input                       |
| `requestLiveGames()`                                        | Current live games. Answer: `matchList`                                                                                                                                                                                        | —                                               |
| `requestRecentGames(steamid)`                               | A player's recent games. Returns `false` (nothing sent) unless `steamid` is a public individual account. Answer: `matchList`                                                                                                   | —                                               |
| `requestLiveGameForUser(steamid)`                           | A player's live game. Returns `false` unless `steamid` is a public individual account. Answer: `matchList`                                                                                                                     | —                                               |
| `nameItem(nameTagId, itemId, name)`                         | Renames an item with a name tag                                                                                                                                                                                                | —                                               |
| `deleteItem(itemId)`                                        | Permanently deletes an item                                                                                                                                                                                                    | —                                               |
| `craft(items, recipe)`                                      | Crafts `items` (`string[]`) with recipe `number`. Answer: `craftingComplete`                                                                                                                                                   | —                                               |
| `addToCasket(casketId, itemId)`                             | Moves an item into a storage unit                                                                                                                                                                                              | —                                               |
| `removeFromCasket(casketId, itemId)`                        | Moves an item out of a storage unit                                                                                                                                                                                            | —                                               |
| `removeKeychain(itemId)`                                    | Removes the keychain from an item                                                                                                                                                                                              | —                                               |
| `acknowledgeRentalExpiration(crateItemId)`                  | Acknowledges an expired rental                                                                                                                                                                                                 | —                                               |
| `acknowledgeXPShopTracks()`                                 | Acknowledges the XP shop tracks                                                                                                                                                                                                | —                                               |
| `setLeaderboardSafeName(leaderboardSafeName)`               | Sets your Premier leaderboard name                                                                                                                                                                                             | `Error` unless a non-empty string               |
| `commendPlayer(accountId, commendation, matchId?, tokens?)` | Commends a player: `accountId` is the 32-bit account ID, `commendation` is `{ cmd_friendly?, cmd_teaching?, cmd_leader? }`, `matchId` a `number \| string`. See [commendations](./guide/matches-and-profiles.md#commendations) | `Error` without `accountId` or without any flag |
| `ackPetEvent(petItemId)`                                    | Acknowledges a pet event (`CMsgAckPetEvent`, 2538). No response is defined                                                                                                                                                     | `Error` unless a non-zero uint64 decimal string |

## Lifecycle methods

| Method                                      | Description                                                                                                                               |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `cancelPendingRequests(code = 'CANCELLED')` | Rejects all active and queued requests with `RequestError(code)` and clears their timers and listeners. Sent keys stay quarantined        |
| `dispose()`                                 | Cancels pending requests, stops the hello loop and permanently detaches from the steam-user client. Later requests reject with `DISPOSED` |

## Events

`NodeCS2` is an `EventEmitter`; the declarations type `on`, `once`, `off`, `emit` and `removeListener` for these events. See [events](./guide/events-and-errors.md#events) for when each is emitted.

| Event                           | Listener                                                       |
| ------------------------------- | -------------------------------------------------------------- |
| `connectedToGC`                 | `() => void`                                                   |
| `disconnectedFromGC`            | `(reason: GCConnectionStatus) => void`                         |
| `connectionStatus`              | `(status: GCConnectionStatus, data: ConnectionStatus) => void` |
| `accountData`                   | `(data: AccountData) => void`                                  |
| `matchList`                     | `(matches: MatchList['matches'], data: MatchList) => void`     |
| `inspectItemInfo`               | `(item: ItemInfo) => void`                                     |
| `inspectItemTimedOut`           | `(assetid: string) => void`                                    |
| `itemAcquired`                  | `(item: EconItem) => void`                                     |
| `itemChanged`                   | `(oldItem: EconItem, newItem: EconItem) => void`               |
| `itemRemoved`                   | `(item: EconItem) => void`                                     |
| `itemCustomizationNotification` | `(itemIds: string[], notificationType: number) => void`        |
| `playersProfile`                | `(profile: PlayerProfile) => void`                             |
| `craftingComplete`              | `(recipe: number, itemIds: string[]) => void`                  |
| `xpShopNotification`            | `(data: XPShopNotification) => void`                           |
| `recurringMissionSchema`        | `(schema: RecurringMissionSchema) => void`                     |
| `premierSeasonSummary`          | `(data: PremierSeasonSummary) => void`                         |
| `matchmakingSearchStats`        | `(data: MatchmakingSearchStats) => void`                       |
| `debug`                         | `(message: string) => void`                                    |
| `error`                         | `(error: Error) => void` — always attach a listener            |

Per-request events: `inspectItemInfo#<itemid>`, `inspectItemTimedOut#<assetid>`, `playersProfile#<steamid64>`.

The payload types (`AccountData`, `MatchList`, `XPShopNotification`…) are exported in the `NodeCS2` namespace and generated from the protobuf schema in `types/responses.d.ts`.

## Enums

### `NodeCS2.GCConnectionStatus`

| Name                        | Value |
| --------------------------- | ----- |
| `HAVE_SESSION`              | 0     |
| `GC_GOING_DOWN`             | 1     |
| `NO_SESSION`                | 2     |
| `NO_SESSION_IN_LOGON_QUEUE` | 3     |
| `NO_STEAM`                  | 4     |

### `NodeCS2.ItemCustomizationNotification`

| Name                 | Value | Name                        | Value |
| -------------------- | ----- | --------------------------- | ----- |
| `NameItem`           | 1006  | `ApplySticker`              | 1086  |
| `UnlockCrate`        | 1007  | `StatTrakSwap`              | 1088  |
| `XRayItemReveal`     | 1008  | `RemovePatch`               | 1089  |
| `XRayItemClaim`      | 1009  | `ApplyPatch`                | 1090  |
| `CasketTooFull`      | 1011  | `ApplyKeychain`             | 1091  |
| `CasketContents`     | 1012  | `RemoveKeychain`            | 1092  |
| `CasketAdded`        | 1013  | `ActivateFanToken`          | 9178  |
| `CasketRemoved`      | 1014  | `ActivateOperationCoin`     | 9179  |
| `CasketInvFull`      | 1015  | `GraffitiUnseal`            | 9185  |
| `NameBaseItem`       | 1019  | `GenerateSouvenir`          | 9204  |
| `RemoveItemName`     | 1030  | `ClientRedeemMissionReward` | 9209  |
| `RemoveSticker`      | 1053  | `ClientRedeemFreeReward`    | 9219  |
| `ExtractSticker`     | 1054  | `XpShopUseTicket`           | 9221  |
| `EncapsulateSticker` | 1055  | `XpShopAckTracks`           | 9222  |

## `RequestError`

```ts
class RequestError extends Error {
	name: 'RequestError';
	code:
		| 'TIMEOUT'
		| 'CANCELLED'
		| 'DISCONNECTED'
		| 'DISPOSED'
		| 'NOT_CONNECTED'
		| 'SEND_FAILED'
		| 'UNCERTAIN_PREVIOUS_RESULT';
	uncertain: boolean; // a sent mutation may have completed
}
```

The codes are explained in [RequestError](./guide/events-and-errors.md#requesterror).

## `node-cs2/auth`

```js
const { login, SteamAuthError, fileTokenStore } = require('node-cs2/auth');
```

| Export           | Signature                                                            | Description                                                                                              |
| ---------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `login`          | `(steam: SteamUser, options?: LoginOptions) => Promise<LoginResult>` | Refresh token first, then password with automatic Steam Guard. [Options](./guide/steam-login.md#options) |
| `SteamAuthError` | `class extends Error { code; eresult?; retryable }`                  | [Error codes](./guide/steam-login.md#errors)                                                             |
| `fileTokenStore` | `(directory: string) => TokenStore`                                  | The built-in store: `<directory>/<key>.refresh-token`, mode `0600`                                       |

`LoginResult` is `{ steamID: string, method: 'refreshToken' | 'password' | 'existing', tokenSaved: boolean, warnings: string[] }`. A `TokenStore` is `{ get(key), set(key, token), delete?(key) }`; each may return a Promise. The types `LoginOptions`, `LoginResult`, `TokenStore`, `SteamGuardRequest` and `SteamAuthErrorCode` are also available in the `NodeCS2` namespace.

## CLI

`node-cs2 login [--account <name>] [--mafile <path>] [--token-store <dir>] [--print-token]` logs in once interactively and saves a refresh token. See [the `node-cs2 login` command](./guide/steam-login.md#the-node-cs2-login-command).
