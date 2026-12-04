---
description: Which GameTracking-CS2 protobuf snapshot node-cs2 ships, what recent CS2 protocol syncs changed, how payloads are decoded, and the feature support matrix showing what is verified offline versus live.
---

# Protocol & feature support

node-cs2 encodes and decodes Game Coordinator messages with protobuf definitions from [SteamDatabase/GameTracking-CS2](https://github.com/SteamDatabase/GameTracking-CS2). This page lists the bundled snapshot, recent protocol changes, decoding conventions and what has been verified for each feature.

## Current snapshot

| Property                | Value                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upstream commit         | [`1f0929becf45ae98da160cdc3e62e84745fdeebc`](https://github.com/SteamTracking/GameTracking-CS2/commit/1f0929becf45ae98da160cdc3e62e84745fdeebc) (November 17, 2026) |
| CS2 version when synced | 1.42.0.1 (upstream had no further protobuf changes as of December 3, 2026)                                                                                          |
| Source files            | `protobufs/*.proto` (43 files)                                                                                                                                      |
| Generated modules       | `protobufs/generated/` (one module per file plus a loader, protobufjs 8)                                                                                            |

## Recent protocol syncs

| Release | Snapshot           | Changes                                                                                                                                                                              |
| ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2.7.2   | November 17, 2026  | New `CMsgVolatileContainerPricesheet` message in `base_gcmessages.proto`. No public API or GC message ID changes                                                                     |
| 2.7.1   | November 11, 2026  | Only engine network and Steam stats messages changed. GC schema and public API unchanged                                                                                             |
| 2.7.0   | October 28, 2026   | Upstream marked many legacy item messages `_DEPRECATED` (numeric IDs unchanged) and removed unused definitions, including `steammessages_gc.proto`. Runtime upgraded to protobufjs 8 |
| 2.5.0   | September 25, 2026 | Inspection fields `customnames`, `pet_food_expiration_date` and `blobdata`; pet acknowledgement message (`ackPetEvent()`)                                                            |

The [changelog](https://github.com/sak0a/node-cs2/blob/master/CHANGELOG.md) has the full details, including notes for code that uses the generated protobuf modules directly.

### Custom names (September 2026)

Protobuf field 11 of `CEconItemPreviewDataBlock` is now `repeated string customnames`. Inspection results contain:

- `customnames: string[]`: every name, in order; `[]` for unnamed items.
- `customname: string | null`: the last name, or `null`. This keeps the behavior of the former singular field for existing code.

Code that encodes `CEconItemPreviewDataBlock` with the generated modules must set `customnames`; `customname` no longer exists in the schema.

## Decoding conventions

All decoded payloads, in events and results, follow the same rules:

- 64-bit integers are decimal strings.
- Absent scalar fields and messages are `null`, not `0` or `undefined`. For example, a missing `paintwear` stays `null`.
- Repeated fields are always arrays.
- Enum values newer than the bundled schema are kept as numbers (relevant for `connectionStatus`).
- Malformed wire data, including truncated nested messages, is rejected before decoding and reported through the `error` event.

The TypeScript types for decoded messages are generated from the same snapshot (`types/responses.d.ts`).

## Feature support

“Payload” means the bytes sent match separately written wire fixtures. “Decode” means independent incoming wire bytes reach the public event or result. “Lifecycle” means an offline fake Steam transport exercises real dispatch and cleanup; it does **not** show that the GC accepts the request. No authenticated live evidence was available for the current release, and the fixture corpus is synthetic, not a Steam capture.

| Feature / public API                                                                                               | Outgoing payload                          | Response decoding                                                                                 | Offline lifecycle                                                                                    | Live behavior / prerequisites                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Legacy `inspectItem`                                                                                               | Verified                                  | Verified                                                                                          | Concurrent IDs, same-ID queue, timeout, late/duplicate replies, cancel, disconnect, callback/Promise | Unverified; logged-in account, GC session, valid inspect link                                    |
| Embedded `inspectItem`                                                                                             | Local; no send                            | Verified: masked/unmasked, uint64, float32, Unicode, repeated names, opaque bytes, unknown fields | Callback/Promise parity                                                                              | Local operation; Steam not required                                                              |
| `requestPlayersProfile`                                                                                            | Verified                                  | Verified, including multiple profiles                                                             | Success, callback/Promise timeout cleanup                                                            | Unverified; GC session, valid profile                                                            |
| `requestRecurringMissionSchedule`                                                                                  | Verified                                  | Verified                                                                                          | Shared request lifecycle; response dispatch                                                          | Unverified; account/region mission availability                                                  |
| `getCasketContents`                                                                                                | Verified                                  | Customization notification verified                                                               | Cached/empty behavior; shared request lifecycle                                                      | Unverified; owned storage unit and accessible contents                                           |
| `loadVolatileItemContents`                                                                                         | Verified                                  | Assumes `CasketContents` notification                                                             | Synchronous response, unrelated notification rejection, shared item queue                            | Unverified; owned volatile item. Notification association is a hypothesis                        |
| `extractSticker`, `encapsulateSticker`                                                                             | Verified against schema                   | Notification item/type decoding verified                                                          | Same-item serialization, wrong item/type, duplicate reply, cleanup                                   | Unverified; eligible sticker/item, any required tool. Notification association not live-proven   |
| `applyPatch`, `removePatch`, `applyKeychain`                                                                       | Verified against schema                   | Notification item/type decoding verified                                                          | Same-item serialization, mixed operations, timeout uncertainty, callback/Promise parity              | Unverified; eligible items/slots. Notification association not live-proven                       |
| `removeKeychain`                                                                                                   | Verified                                  | No response awaited                                                                               | Fire-and-forget only                                                                                 | Unverified; attached charm                                                                       |
| `openCrate`                                                                                                        | Verified, including explicit zero/false   | Notification decoder verified; subject-ID association assumed                                     | Shared item queue; callback behavior tested                                                          | Unverified; owned crate/key, account eligibility. A response that omits the subject ID times out |
| `redeemFreeReward`, `claimVolatileItemReward`                                                                      | Verified                                  | Free-reward notification decoded                                                                  | Shared global reward lane; no request ID; sequential replies                                         | Unverified; eligible reward/balance; volatile-to-free-reward association assumed                 |
| `redeemMissionReward`                                                                                              | Verified                                  | Customization decoder verified                                                                    | Shared mission-reward lane                                                                           | Unverified; eligible mission/cost/balance                                                        |
| Inventory create/update/destroy/multiple                                                                           | Incoming only                             | Verified                                                                                          | Duplicate events, reordered versions, tombstones, truncated attributes                               | Unverified; live inventory cache traffic                                                         |
| `requestGame`, `requestLiveGames`, `requestRecentGames`, `requestLiveGameForUser`                                  | Verified                                  | Match-list event verified                                                                         | Event-only; no request Promise                                                                       | Unverified; valid share code/user, available matches                                             |
| `nameItem`, `deleteItem`, `craft`, `addToCasket`, `removeFromCasket`                                               | Verified                                  | Craft parser rejects truncation; inventory decoder verified                                       | Fire-and-forget                                                                                      | Unverified; owned eligible items/tools                                                           |
| `commendPlayer`, `setLeaderboardSafeName`, `acknowledgeRentalExpiration`, `acknowledgeXPShopTracks`, `ackPetEvent` | Verified                                  | No response awaited                                                                               | Fire-and-forget                                                                                      | Unverified; relevant account, item or match prerequisites                                        |
| Account data, XP shop, mission, match, search-stat events                                                          | Incoming only                             | Verified with independent bytes                                                                   | Event dispatch                                                                                       | Unverified                                                                                       |
| Premier season summary                                                                                             | Incoming only                             | Schema-derived type; no independent fixture                                                       | Existing handler only                                                                                | Unverified; eligible Premier season history                                                      |
| GC connect/reconnect                                                                                               | Hello encoding not independently verified | Welcome/status parser exercised                                                                   | Timer teardown, reconnect scheduling, disposal                                                       | Unverified; Steam and GC availability                                                            |

The evidence is in `test/payloads.test.mjs`, `test/lifecycle.test.mjs`, `test/corpus.test.mjs`, `test/live-runner.test.mjs`, `test/types/usage.ts` and `scripts/verify-consumers.js`. CI installs the packed package in separate consumer projects, runs it with steam-user 4.2.0, 4.29.3 and 5.3.0 on Node.js 14, 16, 18, 20, 22 and 24, and compiles the declarations with TypeScript 5.9 and 7.0. The source of this matrix is [FEATURE_SUPPORT.md](https://github.com/sak0a/node-cs2/blob/master/FEATURE_SUPPORT.md).

## Verifying against a live account

The repository includes an opt-in live runner. Nothing authenticates during `npm test`. The default case reads your own profile:

```sh
CS2_LIVE=1 STEAM_REFRESH_TOKEN=... npm run test:live
```

Instead of a refresh token you can set `STEAM_ACCOUNT_NAME` and `STEAM_PASSWORD`, plus `STEAM_SHARED_SECRET` or `STEAM_MAFILE` for accounts with the mobile authenticator, or a one-off `STEAM_TWO_FACTOR_CODE`. The runner logs in through `NodeCS2.login()`, never waits on a Steam Guard prompt and writes no refresh token to disk.

Select one case with `-- --case NAME`; there is no "all mutations" option. `CS2_LIVE_CONFIG` points to a local JSON file:

```json
{
	"testItemIds": ["111", "222"],
	"cases": {
		"inspect-test-item": { "method": "inspect", "args": ["M1A111D3"] },
		"apply-test-patch": {
			"method": "applyPatch",
			"args": ["111", "222", 0],
			"expectedInventory": [{ "id": "222", "present": false }]
		}
	}
}
```

Replace these illustrative IDs with sacrificial items from your own inventory. Every consumed or modified ID must be listed in `testItemIds`, exist before the operation and have an explicit postcondition that doesn't already hold. For a present-item postcondition, give `properties` (exact values of normalized inventory properties). The runner requires both the method's correlated notification and the postcondition, and invokes a mutation exactly once.

- Read methods: `profile`, `inspect`, `missions`, `casket`.
- Mutations, one at a time: `applyPatch`, `removePatch`, `extractSticker`, `encapsulateSticker`, `applyKeychain`, `openCrate`.

Exit codes: `0` passed, `1` assertion failure, `2` missing account/config prerequisite, `3` Steam/GC outage, `4` uncertain mutation. A missing acknowledgement can also mean a protocol mismatch, so an outage result doesn't prove its cause. A successful send never counts as a pass.
