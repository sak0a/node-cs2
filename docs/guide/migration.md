---
description: Move from DoctorMcKay's globaloffensive package to node-cs2 - what stays the same, what node-cs2 adds and which behavior changed.
---

# Migrating from globaloffensive

node-cs2 is a fork of DoctorMcKay's [globaloffensive](https://github.com/DoctorMcKay/node-globaloffensive) package. It keeps the original methods, events and constructor, so most code only needs a new `require`. This page lists what stays the same and the behavior changes to check.

## Change the require

```js
// Before
const GlobalOffensive = require('globaloffensive');
const csgo = new GlobalOffensive(user);

// After
const NodeCS2 = require('node-cs2');
const cs2 = new NodeCS2(user);
```

The constructor takes the same steam-user client (4.2.0 or newer).

## What stays the same

- Connection flow: `gamesPlayed([730])`, automatic hello, `connectedToGC` / `disconnectedFromGC` / `connectionStatus`.
- Methods: `requestGame`, `requestLiveGames`, `requestRecentGames`, `requestLiveGameForUser`, `inspectItem`, `requestPlayersProfile`, `nameItem`, `deleteItem`, `craft`, `addToCasket`, `removeFromCasket`, `getCasketContents`.
- Events: `accountData`, `matchList`, `inspectItemInfo`, `inspectItemTimedOut`, `playersProfile`, `itemAcquired`, `itemChanged`, `itemRemoved`, `itemCustomizationNotification`, `craftingComplete`, `debug`, `error`.
- Properties: `haveGCSession`, `inventory`, `accountData`, and the enums `NodeCS2.GCConnectionStatus` and `NodeCS2.ItemCustomizationNotification`.
- Callback signatures, including the success-only `inspectItem` callback and the single-argument `requestPlayersProfile` callback.

## What node-cs2 adds

- Current CS2 protobufs and item fields: `variations`, `highlight_reel`, `wrapped_sticker`, `customnames`, `style`, `upgrade_level`, `pet_food_expiration_date`, `blobdata`. See [inspecting items](./inspecting-items.md#the-item).
- Promises: methods that wait for the GC return a Promise when called without a callback.
- Embedded CS2 inspect links, decoded locally by `inspectItem(link)`. Legacy S/M links work as before.
- `helloGC()` to restart the hello loop manually (rarely needed).
- Item operations: `openCrate`, stickers, patches, keychains, volatile items, rewards and more. See [inventory](./inventory.md) and [XP shop](./xp-shop-and-missions.md).
- Headless login: [`NodeCS2.login()`](./steam-login.md) and the `node-cs2 login` command.
- Request lifecycle: `RequestError`, `cancelPendingRequests()`, `dispose()`.
- TypeScript declarations.

## Behavior to check

| Area                 | node-cs2 behavior                                                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Decoded values       | 64-bit integers are decimal strings; absent fields are `null`. A missing `paintwear` is `null`, not `0`                                                                                                            |
| `ItemInfo.accountid` | A number (the wire's uint32)                                                                                                                                                                                       |
| Custom names         | `customname` is the last entry of `customnames`, or `null`                                                                                                                                                         |
| Failures             | Promises reject with `NodeCS2.RequestError` (`code`, `uncertain`)                                                                                                                                                  |
| Repeated requests    | Requests with the same key are queued; a key whose sent request failed is quarantined for the instance's lifetime (`UNCERTAIN_PREVIOUS_RESULT`). See [request lifecycle](./events-and-errors.md#request-lifecycle) |
| Inventory updates    | Duplicate and out-of-order cache updates are ignored, so `itemChanged` doesn't fire for identical data                                                                                                             |
| Storage unit IDs     | `casket_id` is read as an unsigned 64-bit value                                                                                                                                                                    |
| Inspect IDs          | Invalid IDs throw a `RangeError` before sending                                                                                                                                                                    |

The error message for an unsupported steam-user client still names `globaloffensive`.
