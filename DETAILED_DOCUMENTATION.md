# node-cs2 Detailed Documentation

Comprehensive technical documentation for the `node-cs2` library.

## Table of Contents

- [Architecture](#architecture)
- [API Reference](#api-reference)
- [Event Reference](#event-reference)
- [Protobuf Messages](#protobuf-messages)
- [Field Reference](#field-reference)
- [Error Handling](#error-handling)
- [Performance Considerations](#performance-considerations)
- [Troubleshooting](#troubleshooting)

---

## Architecture

### Overview

`node-cs2` is built on top of `steam-user` and communicates with the CS2/CS:GO Game Coordinator (GC) using protobuf messages. The library provides a high-level API that abstracts away the complexity of protobuf encoding/decoding and message routing.

### Core Components

1. **NodeCS2 Class** (`index.js`)
   - Main entry point
   - Manages GC connection
   - Provides public API methods
   - Handles message sending

2. **Message Handlers** (`handlers.js`)
   - Processes incoming GC messages
   - Decodes protobuf data
   - Emits events for application use

3. **Message IDs** (`language.js`)
   - Maps message names to numeric IDs
   - Used for routing messages

4. **Enums** (`enums.js`)
   - Defines constants (GCConnectionStatus, ItemCustomizationNotification)
   - Used throughout the library

5. **Constants** (`constants.js`)
   - Named constants replacing magic numbers (timeouts, attribute indices, app IDs, etc.)
   - Improves readability and maintainability

6. **Protobuf Definitions** (`protobufs/generated/`)
   - Auto-generated from `.proto` files
   - Provides message encoding/decoding

7. **TypeScript Definitions** (`types/index.d.ts`)
   - Full type definitions for all public APIs, events, and data structures
   - Enables IntelliSense and compile-time checking in TypeScript projects

### Message Flow

```
Application → NodeCS2 → steam-user → Game Coordinator
                ↓
            EventEmitter
                ↓
         Application Handlers
```

---

## API Reference

### Constructor

```javascript
new NodeCS2(steamUser);
```

**Parameters:**

- `steamUser` (SteamUser) - An instance of `steam-user` v4.2.0+

**Throws:**

- `Error` if `steam-user` version is incompatible

### `NodeCS2.login(steamUser, options?)`

Logs `steamUser` on without ever waiting on a Steam Guard prompt (also exported as `require('node-cs2/auth').login`).

```javascript
const { method, steamID, tokenSaved, warnings } = await NodeCS2.login(user, { tokenStore: '.steam-tokens' });
```

**Order of attempts:** refresh tokens (`refreshToken`, `STEAM_REFRESH_TOKEN`, token store; longest-lived first), then
`accountName` + `password`. Steam Guard mobile codes are generated from `sharedSecret` / `maFile`. Email codes and
codes without a secret go to `onSteamGuard`, or the call rejects.

**Options** (each defaults to the environment variable in brackets): `accountName` [`STEAM_ACCOUNT_NAME`, `STEAM_USERNAME`],
`password` [`STEAM_PASSWORD`], `sharedSecret` [`STEAM_SHARED_SECRET`], `maFile` [`STEAM_MAFILE`], `refreshToken`
[`STEAM_REFRESH_TOKEN`], `tokenStore` [`STEAM_TOKEN_STORE`]: a directory, `{ get, set, delete }`, or `false`.
Also `renewRefreshTokens` (default `true` with a store), `onSteamGuard({ type, domain, lastCodeWrong })`,
`timeOffset`, `timeout` (default 90000 ms per attempt), `maxCodeAttempts` (default 2), `logOnOptions`, `env`
(`false` ignores the environment).

**Resolves:** `{ steamID, method: 'refreshToken' | 'password' | 'existing', tokenSaved, warnings }`

**Rejects:** `NodeCS2.SteamAuthError` with `code`, `eresult` and `retryable`. Only `TIMEOUT` and `LOGIN_FAILED` are
retryable. Retrying the others can't succeed, and repeated logins trigger Steam's rate limit (`RATE_LIMITED`).

### Methods

#### Connection Methods

##### `helloGC()`

Starts or retries the Game Coordinator hello loop. The library also starts this automatically after `steam-user` emits `appLaunched` for app 730.

```javascript
cs2.helloGC();
```

**Returns:** `undefined`

---

#### Match Data

##### `requestGame(shareCodeOrDetails)`

Requests full match information from a CS share code or decoded share-code details.

**Parameters:**

- `shareCodeOrDetails` (string|object) - A share code string, or an object with `matchId`, `outcomeId`, and `token`

**Returns:** `undefined`

**Throws:**

- `Error` if the argument is not a valid share code or complete details object

**Events Emitted:**

- `matchList` - When the GC returns match data

---

##### `requestLiveGames()`

Requests the current live games list.

**Returns:** `undefined`

**Events Emitted:**

- `matchList` - When the GC returns match data

---

##### `requestRecentGames(steamid)`

Requests recent games for a player.

**Parameters:**

- `steamid` (string|SteamID) - Public individual SteamID

**Returns:**

- `false` if the SteamID is invalid
- `undefined` after sending a valid request

**Events Emitted:**

- `matchList` - When the GC returns match data

---

##### `requestLiveGameForUser(steamid)`

Requests live game information for a player.

**Parameters:**

- `steamid` (string|SteamID) - Public individual SteamID

**Returns:**

- `false` if the SteamID is invalid
- `undefined` after sending a valid request

**Events Emitted:**

- `matchList` - When the GC returns match data

---

#### Item Inspection

##### Inspection fields added in September 2026

`customnames: string[]` contains every name from the current protocol. `customname: string | null` remains a compatibility alias for the last name (the behavior of the former singular protobuf decoder). Unnamed items expose `[]` and `null`, respectively. Both embedded links and GC responses follow this behavior.

`pet_food_expiration_date: number | null` exposes the upstream uint32 value; `blobdata: Buffer | null` preserves opaque bytes without interpretation. `style` and `upgrade_level` are also declared in `ItemInfo`.

##### `ackPetEvent(petItemId)`

Sends `CMsgAckPetEvent` (2538). Pass a non-zero uint64 decimal string, for example `cs2.ackPetEvent('9007199254740993')`. Invalid or out-of-range IDs throw synchronously. Returns `void`; no response or success event is defined by the protocol. Live pet behavior has not been verified.

##### `inspectItem(owner, assetid, d, callback)`

Inspects an item from another player's inventory. The `inspectItem(inspectLink[, callback])` overload also accepts CS2 embedded/masked links and decodes them locally without a GC connection. Both callbacks and Promises receive the same normalized item data as GC inspection, including float wear and string item IDs. Success emits `inspectItemInfo` and `inspectItemInfo#<itemid>` asynchronously. Invalid embedded token lengths, checksums, encoding, or protobuf payloads throw synchronously; legacy S/M links continue to use the GC.

**Parameters:**

- `owner` (string|number) - SteamID64 of the item owner
- `assetid` (string|number) - Asset ID of the item
- `d` (string|number) - D parameter (usually class ID)
- `callback` (function, optional) - Callback function `(item) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Object>` - Resolves with item data

**Item Object Structure:**

```javascript
{
    itemid: number,
    defindex: number,
    paintindex: number,
    paintseed: number,
    paintwear: number,
    rarity: number,
    quality: number,
    musicindex: number,
    entindex: number,
    petindex: number,
    style: number,
    upgrade_level: number,
    stickers: Array<StickerObject>,
    keychains: Array<KeychainObject>,
    variations: Array<VariationObject>
}
```

**Events Emitted:**

- `inspectItemInfo` - When item data is received
- `inspectItemInfo#<assetid>` - Specific item event
- `inspectItemTimedOut` - When inspection times out
- `inspectItemTimedOut#<assetid>` - Specific timeout event

---

#### Item Operations

##### `nameItem(nameTagId, itemId, name)`

Renames an item using a name tag.

**Parameters:**

- `nameTagId` (number|string) - Name tag item ID
- `itemId` (number|string) - Target item ID
- `name` (string) - New item name

**Returns:** `undefined`

---

##### `deleteItem(itemId)`

Permanently deletes an item from inventory.

**Parameters:**

- `itemId` (number|string) - Item ID to delete

**Returns:** `undefined`

---

##### `craft(items, recipe)`

Crafts items using a recipe.

**Parameters:**

- `items` (Array<number|string>) - Item IDs to craft
- `recipe` (number) - Recipe ID

**Returns:** `undefined`

---

#### Casket Operations

##### `addToCasket(casketId, itemId)`

Moves an inventory item into a storage unit.

**Parameters:**

- `casketId` (number|string) - Storage unit item ID
- `itemId` (number|string) - Item ID to add

**Returns:** `undefined`

---

##### `removeFromCasket(casketId, itemId)`

Moves an item out of a storage unit and back into inventory.

**Parameters:**

- `casketId` (number|string) - Storage unit item ID
- `itemId` (number|string) - Item ID to extract

**Returns:** `undefined`

---

##### `getCasketContents(casketId, callback)`

Gets the contents of a casket (container item).

**Parameters:**

- `casketId` (number) - ID of the casket item
- `callback` (function, optional) - Callback function `(err, items) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of items

**Events Emitted:**

- `itemCustomizationNotification` - When casket contents are loaded

---

#### Volatile Items

##### `loadVolatileItemContents(volatileItemId, callback)`

Loads the contents of a volatile item (rental/temporary item).

**Parameters:**

- `volatileItemId` (number) - ID of the volatile item
- `callback` (function, optional) - Callback function `(err, items) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of items

**Timeout:** Configurable via `_volatileItemTimeout` (default: 30000ms)

---

##### `claimVolatileItemReward(defindex, callback)`

Claims a reward from a volatile item.

**Parameters:**

- `defindex` (number) - Definition index of the volatile item
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_volatileItemTimeout` (default: 30000ms)

---

##### `acknowledgeRentalExpiration(crateItemId)`

Acknowledges rental expiration for a crate/item.

**Parameters:**

- `crateItemId` (number) - ID of the crate/item

**Returns:** `undefined`

---

#### Recurring Missions

##### `requestRecurringMissionSchedule(callback)`

Requests the recurring mission schedule.

**Parameters:**

- `callback` (function, optional) - Callback function `(err, schema) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Object>` - Resolves with mission schema

**Schema Structure:**

```javascript
{
    missions: [
        {
            period: number,
            mission_templates: Array<Buffer>
        }
    ]
}
```

**Events Emitted:**

- `recurringMissionSchema` - When schema is received

**Timeout:** Configurable via `_missionTimeout` (default: 10000ms)

---

#### XP Shop & Rewards

##### `acknowledgeXPShopTracks()`

Acknowledges XP shop tracks.

**Parameters:** None

**Returns:** `undefined`

---

##### `redeemFreeReward(generationTime, redeemableBalance, items, callback)`

Redeems a free reward.

**Parameters:**

- `generationTime` (number) - Generation time of the reward
- `redeemableBalance` (number) - Redeemable balance
- `items` (Array<number>) - Array of item IDs
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_rewardTimeout` (default: 10000ms)

---

##### `redeemMissionReward(campaignId, redeemId, redeemableBalance, expectedCost, bidControl, callback)`

Redeems a mission reward.

**Parameters:**

- `campaignId` (number) - Campaign ID
- `redeemId` (number) - Redeem ID
- `redeemableBalance` (number) - Redeemable balance
- `expectedCost` (number) - Expected cost
- `bidControl` (number, optional) - Bid control value
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_rewardTimeout` (default: 10000ms)

---

#### Premier Season & Leaderboards

##### `setLeaderboardSafeName(leaderboardSafeName)`

Sets the player's leaderboard safe name.

**Parameters:**

- `leaderboardSafeName` (string) - The safe name for leaderboards

**Returns:** `undefined`

**Throws:**

- `Error` if `leaderboardSafeName` is not a non-empty string

---

#### Crate Opening

##### `openCrate(toolItemId, subjectItemId, forRental, pointsRemaining, volatileLimit, callback)`

Opens a crate using a key.

**Parameters:**

- `toolItemId` (number) - The ID of the tool (key) item
- `subjectItemId` (number) - The ID of the crate item
- `forRental` (boolean, optional) - Whether this is for a rental
- `pointsRemaining` (number, optional) - Points remaining
- `volatileLimit` (number, optional) - Volatile limit
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_crateTimeout` (default: 30000ms)

---

#### Sticker Operations

##### `extractSticker(itemId, stickerSlot, callback)`

Extracts a sticker from an item.

**Parameters:**

- `itemId` (number) - The ID of the item with the sticker
- `stickerSlot` (number) - The slot number of the sticker to extract
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_stickerTimeout` (default: 10000ms)

---

##### `encapsulateSticker(stickerId, callback)`

Encapsulates a sticker.

**Parameters:**

- `stickerId` (number) - The ID of the sticker to encapsulate
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_stickerTimeout` (default: 10000ms)

---

#### Patch Operations

##### `applyPatch(itemId, patchId, patchSlot, callback)`

Applies a patch to an item.

**Parameters:**

- `itemId` (number) - The ID of the item to apply patch to
- `patchId` (number) - The ID of the patch item
- `patchSlot` (number, optional) - The slot number for the patch
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_stickerTimeout` (default: 10000ms)

---

##### `removePatch(itemId, patchSlot, callback)`

Removes a patch from an item.

**Parameters:**

- `itemId` (number) - The ID of the item with the patch
- `patchSlot` (number) - The slot number of the patch to remove
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_stickerTimeout` (default: 10000ms)

---

#### Keychain Operations

##### `applyKeychain(itemId, keychainId, keychainSlot, callback)`

Applies a keychain to an item.

**Parameters:**

- `itemId` (number) - The ID of the item to apply keychain to
- `keychainId` (number) - The ID of the keychain item
- `keychainSlot` (number, optional) - The slot number for the keychain
- `callback` (function, optional) - Callback function `(err, itemIds) => {}`

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Array>` - Resolves with array of item IDs

**Timeout:** Configurable via `_stickerTimeout` (default: 10000ms)

---

##### `removeKeychain(itemId)`

Removes a keychain from an item. This is a fire-and-forget operation — it sends the removal request to the Game Coordinator without waiting for a response.

**Parameters:**

- `itemId` (string) - The ID of the item with the keychain

**Returns:** `undefined`

---

#### Commendations

##### `commendPlayer(accountId, commendation, matchId, tokens)`

Sends a player commendation request to the Game Coordinator.

This method is a low-level protobuf send for `CMsgGCCStrike15_v2_ClientCommendPlayer`. The library can encode and send the message, but Valve can still reject or silently ignore it server-side.

**Parameters:**

- `accountId` (number) - The target player's 32-bit account ID
- `commendation` (object) - Commendation flags: `cmd_friendly`, `cmd_teaching`, `cmd_leader`
- `matchId` (number|string, optional) - Match ID associated with the commendation
- `tokens` (number, optional) - Commendation token count

**Behavioral Notes:**

- `accountId` must be the 32-bit account ID, not the SteamID64.
- `matchId` is optional in the protobuf schema, but may be required by the GC in practice.
- The target likely needs to be from a valid recent or live match involving the sender.
- `tokens` may depend on hidden GC eligibility state and should not be treated as an arbitrary counter.
- Profile commendation totals may not update immediately, even after a request is accepted.
- Watch `debug` output for unhandled `ClientReportResponse`, `ClientCommendPlayerQuery`, or `ClientCommendPlayerQueryResponse` messages when testing.

**Returns:** `undefined`

**Throws:**

- `Error` if `accountId` is missing
- `Error` if no commendation flag is set

---

#### Profile Methods

##### `requestPlayersProfile(steamid, callback)`

Requests a player's profile data.

**Parameters:**

- `steamid` (string|SteamID) - SteamID of the player
- `callback` (function, optional) - Callback function. Receives the profile on success; invalid SteamIDs call it with an `Error`.

**Returns:**

- If callback provided: `undefined`
- If no callback: `Promise<Object>` - Resolves with profile data

**Timeout:** Configurable via `_profileTimeout` (default: 10000ms)

**Events Emitted:**

- `playersProfile` - When profile is received
- `playersProfile#<steamid64>` - Specific profile event

---

### Instance Properties

#### Connection Status

- `haveGCSession` (boolean) - Whether GC session is active
- `_isInCSGO` (boolean) - Whether CS2/CS:GO is launched

#### Timeouts (Configurable)

- `_inspectTimeout` (number) - Inspection timeout in ms (default: 10000)
- `_casketTimeout` (number) - Casket loading timeout in ms (default: 30000)
- `_profileTimeout` (number) - Profile request timeout in ms (default: 10000)
- `_volatileItemTimeout` (number) - Volatile item timeout in ms (default: 30000)
- `_missionTimeout` (number) - Mission request timeout in ms (default: 10000)
- `_rewardTimeout` (number) - Reward redemption timeout in ms (default: 10000)
- `_crateTimeout` (number) - Crate opening timeout in ms (default: 30000)
- `_stickerTimeout` (number) - Sticker/patch/keychain operations timeout in ms (default: 10000)

---

## Event Reference

### Connection Events

#### `connectedToGC`

Emitted when connected to the Game Coordinator.

**No parameters**

---

#### `disconnectedFromGC`

Emitted when disconnected from the Game Coordinator.

**Parameters:**

- `reason` (number) - GC connection status code

---

#### `connectionStatus`

Emitted when GC connection status changes.

**Parameters:**

- `status` (number) - Connection status code
  - `0` = HAVE_SESSION
  - `1` = GC_GOING_DOWN
  - `2` = NO_SESSION
  - `3` = NO_SESSION_IN_LOGON_QUEUE
  - `4` = NO_STEAM
- `data` (Object) - Raw decoded connection status message

---

### Item Events

#### `inspectItemInfo`

Emitted when item inspection data is received.

**Parameters:**

- `item` (Object) - Item data object

---

#### `inspectItemInfo#<assetid>`

Emitted for a specific item inspection.

**Parameters:**

- `item` (Object) - Item data object

---

#### `inspectItemTimedOut`

Emitted when an item inspection times out.

**Parameters:**

- `assetid` (number) - Asset ID that timed out

---

#### `itemCustomizationNotification`

Emitted when an item customization notification is received.

**Parameters:**

- `itemIds` (Array<number>) - Array of affected item IDs
- `notificationType` (number) - Notification type (see ItemCustomizationNotification enum)

---

### Profile Events

#### `playersProfile`

Emitted when player profile data is received.

**Parameters:**

- `profile` (Object) - Profile data object

---

#### `playersProfile#<steamid64>`

Emitted for a specific player profile.

**Parameters:**

- `profile` (Object) - Profile data object

---

### New Feature Events

#### `xpShopNotification`

Emitted when XP shop notification is received.

**Parameters:**

- `data` (Object) - XP shop data
  - `prematch` (Object) - Prematch XP shop data
  - `postmatch` (Object) - Postmatch XP shop data
  - `current_xp` (number) - Current XP
  - `current_level` (number) - Current level

---

#### `recurringMissionSchema`

Emitted when recurring mission schema is received.

**Parameters:**

- `schema` (Object) - Mission schema object

---

#### `premierSeasonSummary`

Emitted when premier season summary is received.

**Parameters:**

- `summary` (Object) - Premier season summary data

---

#### `matchmakingSearchStats`

Emitted when matchmaking search statistics are received.

**Parameters:**

- `stats` (Object) - Search statistics object

---

### System Events

#### `error`

Emitted when an error occurs.

**Parameters:**

- `error` (Error) - Error object

---

#### `debug`

Emitted for debug messages.

**Parameters:**

- `message` (string) - Debug message

---

## Protobuf Messages

### Message IDs

All message IDs are defined in `language.js`. Common message IDs:

- `ClientHello: 4006`
- `Client2GCEconPreviewDataBlockRequest: 9156`
- `Client2GCEconPreviewDataBlockResponse: 9157`
- `CasketItemLoadContents: 1094`
- `VolatileItemLoadContents: 2536`
- `GC2ClientNotifyXPShop: 9221`
- `RequestRecurringMissionSchedule: 9225`
- `RecurringMissionSchema: 9226`
- `PremierSeasonSummary: 9224`

See `language.js` for complete list.

---

## Field Reference

### Item Fields

#### Basic Fields

- `itemid` (number) - Item ID
- `defindex` (number) - Definition index
- `paintindex` (number) - Paint/skin index
- `paintseed` (number) - Paint seed
- `paintwear` (number) - Wear value (0-1)
- `rarity` (number) - Rarity level
- `quality` (number) - Quality level

#### Modern CS2 Fields

- `musicindex` (number) - Music kit index
- `entindex` (number) - Entity index
- `petindex` (number) - Pet/companion index
- `style` (number) - Style variation index
- `upgrade_level` (number) - Item upgrade level

### Sticker/Keychain/Variation Fields

All sticker-like items (stickers, keychains, variations) share the same structure:

```javascript
{
    slot: number,              // Slot number
    sticker_id: number,         // Sticker/item ID
    wear: number,              // Wear value (0-1)
    scale: number,             // Scale factor
    rotation: number,          // Rotation angle
    tint_id: number,          // Tint color ID
    offset_x: number,          // X offset
    offset_y: number,          // Y offset
    offset_z: number,          // Z offset
    pattern: number,           // Pattern index
    highlight_reel: number,    // Highlight reel ID
    wrapped_sticker: number    // Wrapped sticker ID
}
```

---

## Error Handling

### Error Types

1. **Timeout Errors**
   - Occur when operations exceed timeout duration
   - Message: `"<operation> timed out"`
   - Solution: Increase timeout or retry

2. **Protobuf Decoding Errors**
   - Occur when received data is malformed
   - Emitted via `error` event
   - Solution: Check network connection, retry

3. **Validation Errors**
   - Occur when invalid parameters are provided
   - Thrown immediately
   - Solution: Validate input before calling

4. **Connection Errors**
   - Occur when GC connection is lost
   - Emitted via `error` event
   - Solution: Reconnect to GC

### Best Practices

1. Always handle errors in Promise chains
2. Listen for `error` events
3. Validate input before calling methods
4. Use appropriate timeouts for operations
5. Implement retry logic for transient failures

---

## Performance Considerations

### Timeouts

Default timeouts are conservative. Adjust based on your use case:

- **Inspection:** 10s (usually fast)
- **Casket Loading:** 30s (can be slow)
- **Profile Requests:** 10s (usually fast)
- **Volatile Items:** 30s (can be slow)
- **Missions:** 10s (usually fast)
- **Rewards:** 10s (usually fast)

### Batch Operations

When inspecting multiple items, add delays between requests:

```javascript
for (const item of items) {
	await cs2.inspectItem(item.owner, item.assetid, item.classid);
	await new Promise((resolve) => setTimeout(resolve, 1000)); // 1s delay
}
```

### Memory Management

The library keeps a current inventory snapshot on `cs2.inventory` from GC shared-object updates. Long-running processes should avoid retaining old item snapshots indefinitely.

---

## Troubleshooting

### Common Issues

#### "Item not found or timed out"

- **Cause:** Item doesn't exist, owner is offline, or GC is slow
- **Solution:** Verify item exists, check owner status, increase timeout

#### "Failed to decode protobuf"

- **Cause:** Malformed data received from GC
- **Solution:** Retry operation, check network connection

#### "Invalid SteamID"

- **Cause:** Invalid SteamID format provided
- **Solution:** Use valid SteamID64 or SteamID object

#### "GC connection lost"

- **Cause:** Network issues or GC restart
- **Solution:** Reconnect to GC, check network

### Debug Mode

Enable debug logging:

```javascript
cs2.on('debug', (message) => {
	console.log('[CS2]', message);
});
```

This will log all GC messages and connection status changes.

---

For usage examples, see [EXAMPLES.md](./EXAMPLES.md).
