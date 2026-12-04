---
description: Request CS2 match data from share codes, live and recent games, read player profiles and account data, and send commendations with node-cs2.
---

# Matches & profiles

This page covers match lookups (share codes, live and recent games), player profiles, your own account data and commendations. Match requests are event-based: you send a request and receive the answer through the `matchList` event. Profile requests return a Promise.

## Match data from a share code

```js
cs2.on('matchList', (matches, data) => {
	for (const match of matches) {
		console.log(match.matchid, new Date(match.matchtime * 1000), match.roundstatsall.length, 'rounds');
	}
});

cs2.requestGame('CSGO-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx'); // a real share code
```

`requestGame()` also accepts the decoded parts of a share code: `{ matchId, outcomeId, token }` (exactly these three keys). It throws an `Error` for anything else.

## Live and recent games

| Method                            | Requests                      |
| --------------------------------- | ----------------------------- |
| `requestLiveGames()`              | Current live games            |
| `requestRecentGames(steamid)`     | A player's recent matches     |
| `requestLiveGameForUser(steamid)` | The live match a player is in |

All three answer through `matchList(matches, data)`. `matches` is `data.matches`; `data` is the full decoded `CMsgGCCStrike15_v2_MatchList`. The two per-user methods take a SteamID64 string or a `SteamID` object, and return `false` without sending anything when it isn't a public individual account.

```js
cs2.once('matchList', (matches) => console.log(`${matches.length} recent matches`));
cs2.requestRecentGames('76561198057249394');
```

Match requests have no Promise or timeout. If the GC doesn't answer, no event is emitted. When several requests are in flight, use the request type or `data.accountid` to tell the answers apart.

## Player profiles

```js
const profile = await cs2.requestPlayersProfile('76561198057249394');
console.log(profile.account_id, profile.player_level, profile.ranking, profile.commendation);
```

`requestPlayersProfile(steamid[, callback])` accepts a SteamID64 string or `SteamID` object and resolves with the profile: a decoded `CMsgGCCStrike15_v2_MatchmakingGC2ClientHello` with `account_id` set. Useful fields include `player_level`, `player_cur_xp`, `ranking`, `rankings`, `commendation` (`cmd_friendly`, `cmd_teaching`, `cmd_leader`) and `medals`.

- An invalid SteamID rejects with `Error('Invalid SteamID')`. A string that isn't a SteamID at all makes the `SteamID` constructor throw synchronously.
- The GC has 10 seconds to answer (`_profileTimeout`). A timeout rejects with `RequestError` code `TIMEOUT`.
- The callback form receives the profile or an `Error` as its only argument: `cs2.requestPlayersProfile(id, (result) => ...)`.

Every profile the GC sends is also emitted as `playersProfile(profile)` and `playersProfile#<steamid64>`.

## Your own account data

Shortly after connecting, the GC sends your matchmaking hello. node-cs2 stores it in `cs2.accountData` and emits `accountData(data)`. It has the same shape as a profile (rank, level, XP, commendations, penalties, `global_stats`).

```js
cs2.on('accountData', (data) => {
	console.log('Level', data.player_level, 'penalty seconds', data.penalty_seconds);
});
```

## Commendations

```js
cs2.commendPlayer(
	123456789, // target's 32-bit account ID, not the SteamID64
	{ cmd_friendly: true, cmd_teaching: false, cmd_leader: true },
	'3412345678901234567', // optional: a real recent match with both players
	1 // optional: tokens
);
```

`commendPlayer(accountId, commendation, matchId?, tokens?)` is a fire-and-forget, low-level send of `CMsgGCCStrike15_v2_ClientCommendPlayer`. It throws if `accountId` is missing or no flag is set.

The library can encode and send the message, but Valve may reject or silently ignore it:

- Expect the GC to require a real recent or live match involving both accounts.
- `tokens` may depend on hidden GC eligibility state; don't treat it as an arbitrary counter.
- Profile commendation totals may not update immediately.
- When testing, listen to `debug` and watch for unhandled `ClientReportResponse`, `ClientCommendPlayerQuery` or `ClientCommendPlayerQueryResponse` messages.
