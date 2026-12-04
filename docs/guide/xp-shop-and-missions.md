---
description: Use the CS2 XP shop, redeem free and mission rewards, request the recurring mission schedule, and read Premier season and matchmaking search data with node-cs2.
---

# XP shop, missions & Premier

This page covers the XP shop and reward redemption, recurring missions, Premier season data and matchmaking search statistics. Most of these features are driven by events the GC sends on its own; a few methods request or redeem data.

## XP shop

The GC sends XP shop state as `xpShopNotification`:

```js
cs2.on('xpShopNotification', (data) => {
	console.log('XP', data.current_xp, 'level', data.current_level);
	console.log('Redeemable', data.prematch?.redeemable_balance, 'generated at', data.prematch?.generation_time);
});
```

| Field                         | Type                                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| `current_xp`, `current_level` | `number \| null`                                                       |
| `prematch`, `postmatch`       | `{ generation_time, redeemable_balance, xp_tracks: number[] } \| null` |

`acknowledgeXPShopTracks()` acknowledges the XP shop tracks. It's fire-and-forget.

## Redeeming rewards

Both methods resolve with the item IDs from the GC's customization notification (`string[]`), or call `(err, itemIds)`.

```js
// Free reward: generation_time and redeemable_balance come from an xpShopNotification
const { generation_time, redeemable_balance } = latestXpShop.prematch;
const itemIds = await cs2.redeemFreeReward(generation_time, redeemable_balance, [rewardToRedeem]);

// Mission reward; bidControl is optional
await cs2.redeemMissionReward(campaignId, redeemId, redeemableBalance, expectedCost);
await cs2.redeemMissionReward(campaignId, redeemId, redeemableBalance, expectedCost, bidControl);
```

| Method                                                                                     | Parameters                                                                                                     | Timeout                 |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `redeemFreeReward(generationTime, redeemableBalance, items)`                               | `generationTime`, `redeemableBalance`: uint32; `items`: values for the message's repeated uint64 `items` field | `_rewardTimeout` (10 s) |
| `redeemMissionReward(campaignId, redeemId, redeemableBalance, expectedCost[, bidControl])` | uint32 values; `bidControl` is int32                                                                           | `_rewardTimeout` (10 s) |

These are mutations. A sent request that fails has `uncertain: true` and must not be retried automatically; see [request lifecycle](./events-and-errors.md#request-lifecycle). Free rewards (and `claimVolatileItemReward()`) share one queue, mission rewards another, because the GC's answers carry no request ID.

The exact meaning of `items`, `redeemId` and `bidControl` comes from the protobuf schema and hasn't been verified against a live account. Take the values from the GC's own data rather than guessing them.

## Recurring missions

```js
const schema = await cs2.requestRecurringMissionSchedule();
for (const list of schema.missions) {
	console.log('period', list.period, 'templates', list.mission_templates.length);
}
```

`requestRecurringMissionSchedule([callback])` resolves with `{ missions: [{ period, mission_templates }] }`; each template is an opaque byte array. The default timeout is 10 s (`_missionTimeout`). The answer is also emitted as `recurringMissionSchema(schema)`.

## Premier season

The GC sends a season summary as `premierSeasonSummary`. There is no method to request it.

```js
cs2.on('premierSeasonSummary', (summary) => {
	console.log('Season', summary.season_id);
	for (const week of summary.data_per_week) {
		console.log(`Week ${week.week_id}: rank ${week.rank_id}, ${week.matches_played} matches`);
	}
	for (const map of summary.data_per_map) {
		console.log(`Map ${map.map_id}: ${map.wins}W ${map.ties}T ${map.losses}L, ${map.kills} kills`);
	}
});
```

`data_per_week[].week_id` is a 64-bit value, so it's a string. `setLeaderboardSafeName(name)` sets your leaderboard name; it's fire-and-forget and throws if `name` isn't a non-empty string.

## Matchmaking search statistics

```js
cs2.on('matchmakingSearchStats', (stats) => {
	console.log(
		stats.gs_location_id,
		stats.data_center_id,
		stats.num_locked_in,
		stats.num_found_nearby,
		stats.note_level
	);
});
```

The Premier summary has a schema-derived type but no independent decoding fixture yet. See the [feature support matrix](./protocol.md#feature-support).
