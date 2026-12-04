---
description: Log a steam-user client on headlessly with NodeCS2.login() - refresh tokens, token stores, automatic Steam Guard mobile codes, error codes and the one-time `node-cs2 login` command.
---

# Steam login & Steam Guard

`NodeCS2.login(user, options)` logs a steam-user client on without ever blocking on a Steam Guard prompt, so bots, containers and AI agents can start unattended. This page covers how it picks credentials, where tokens are stored, how Steam Guard codes are answered, its errors and the `node-cs2 login` command for accounts that can't generate codes.

The same function is available without the GC client:

```js
const { login, SteamAuthError, fileTokenStore } = require('node-cs2/auth');
```

`NodeCS2.login` and `NodeCS2.SteamAuthError` are the same objects as `login` and `SteamAuthError` from `node-cs2/auth`.

## How it logs in

1. **Refresh token first.** It tries `refreshToken` / `STEAM_REFRESH_TOKEN` and the token from the token store, the longest-lived one first. No password or Steam Guard code is needed. Steam refresh tokens last about 200 days; with a token store, they are renewed automatically.
2. **Then password with automatic Steam Guard.** Mobile codes are generated from the authenticator's `sharedSecret` / `STEAM_SHARED_SECRET`, or from an unencrypted Steam Desktop Authenticator `.maFile`. The clock is synced with Steam's servers. A rejected code is retried once in the next 30-second window.
3. **Every new token is saved** to the token store, so the next start skips the password.

Expired or rejected stored tokens are deleted from the store, and login falls back to the password. If the client is already logged in, `login()` resolves immediately with `method: 'existing'`.

Refresh tokens need steam-user **4.28 or newer**. With older versions, tokens and the token store are ignored and only password login is used.

## Environment variables

Every option defaults to an environment variable, so `await NodeCS2.login(user)` is enough when they are set.

| Variable                                   | Option         | Purpose                                                      |
| ------------------------------------------ | -------------- | ------------------------------------------------------------ |
| `STEAM_REFRESH_TOKEN`                      | `refreshToken` | Log in with a refresh token                                  |
| `STEAM_ACCOUNT_NAME` (or `STEAM_USERNAME`) | `accountName`  | Account name for password login; also the token-store key    |
| `STEAM_PASSWORD`                           | `password`     | Password login                                               |
| `STEAM_SHARED_SECRET`                      | `sharedSecret` | Base64 shared secret of the Steam Mobile Authenticator       |
| `STEAM_MAFILE`                             | `maFile`       | Path to an unencrypted Steam Desktop Authenticator `.maFile` |
| `STEAM_TOKEN_STORE`                        | `tokenStore`   | Directory where refresh tokens are saved                     |

Explicit options win over environment variables. Pass `env: false` to ignore the environment, or `env: { ... }` to read from another object.

## Options

| Option               | Default                                                                  | Description                                                                                                     |
| -------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `accountName`        | `STEAM_ACCOUNT_NAME`, `STEAM_USERNAME`, then the maFile's `account_name` | Account name                                                                                                    |
| `password`           | `STEAM_PASSWORD`                                                         | Password                                                                                                        |
| `sharedSecret`       | `STEAM_SHARED_SECRET`                                                    | Mobile authenticator shared secret (base64)                                                                     |
| `maFile`             | `STEAM_MAFILE`                                                           | Path to, or parsed object of, an unencrypted `.maFile`; supplies `shared_secret` and `account_name`             |
| `refreshToken`       | `STEAM_REFRESH_TOKEN`                                                    | Steam refresh token                                                                                             |
| `tokenStore`         | `STEAM_TOKEN_STORE`                                                      | Directory path, custom store object, or `false` to disable                                                      |
| `renewRefreshTokens` | `true` (with a token store)                                              | Sets steam-user's `renewRefreshTokens` option                                                                   |
| `onSteamGuard`       | none                                                                     | `({ type, domain, lastCodeWrong }) => code` for email codes, or mobile codes without a shared secret            |
| `timeOffset`         | queried from Steam, cached for an hour                                   | Seconds to add to the local clock for mobile codes                                                              |
| `timeout`            | `90000`                                                                  | Per-attempt timeout in ms                                                                                       |
| `maxCodeAttempts`    | `2`                                                                      | Steam Guard codes to try per password login                                                                     |
| `logOnOptions`       | `{}`                                                                     | Extra steam-user `logOn()` details such as `machineName` or `logonID`; credential and identity keys are ignored |
| `env`                | `process.env`                                                            | Object to read the defaults from; `false` ignores the environment                                               |

`login()` resolves with:

```js
{
	steamID: '7656119...', // string
	method: 'refreshToken', // 'refreshToken' | 'password' | 'existing'
	tokenSaved: true, // a new refresh token was written during this call
	warnings: [] // non-fatal problems, e.g. a rejected stored token or an unwritable store
}
```

## Token store

A string `tokenStore` is a directory. Each account gets a file `<account>.refresh-token` with mode `0600`, where `<account>` is the lower-cased account name, or `default` when no account name is known. Writes are atomic.

Without a token store, nothing is written to disk. New refresh tokens are then lost when the process exits, so the next start needs the password again.

To keep tokens in Redis or a database, pass an object with `get`, `set` and, optionally, `delete`. Each method may return a Promise:

```js
await NodeCS2.login(user, {
	tokenStore: {
		get: (account) => redis.get(`steam:token:${account}`),
		set: (account, token) => redis.set(`steam:token:${account}`, token),
		delete: (account) => redis.del(`steam:token:${account}`)
	}
});
```

`fileTokenStore(directory)` from `node-cs2/auth` returns the built-in file store, for example to read a saved token yourself.

## Steam Guard

| Account setup                                     | What `login()` does                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Valid refresh token                               | No Steam Guard involved                                                                       |
| Mobile authenticator + `sharedSecret` or `maFile` | Generates codes automatically                                                                 |
| Mobile authenticator, no secret                   | Calls `onSteamGuard({ type: 'mobile' })`, or rejects with `TWO_FACTOR_REQUIRED`               |
| Email Steam Guard                                 | Calls `onSteamGuard({ type: 'email', domain })`, or rejects with `STEAM_GUARD_EMAIL_REQUIRED` |

Accounts with email Steam Guard can't produce codes headlessly. Log in once with the [`node-cs2 login`](#the-node-cs2-login-command) command and keep the refresh token, or answer codes yourself:

```js
await NodeCS2.login(user, {
	tokenStore: '.steam-tokens',
	onSteamGuard: async ({ type, domain, lastCodeWrong }) => getCodeFromYourInbox(domain)
});
```

After a successful login, node-cs2 keeps answering Steam Guard for steam-user's automatic relogins with the same secret or callback. It never lets steam-user fall back to its own stdin prompt.

## Errors

`login()` rejects with a `SteamAuthError` that has `code`, `eresult` (the Steam EResult, when Steam returned one) and `retryable`.

| Code                         | Meaning                                                | Retry?                                     |
| ---------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| `MISSING_CREDENTIALS`        | No usable refresh token and no account name + password | No: configure credentials                  |
| `INVALID_CREDENTIALS`        | Wrong account name or password                         | No                                         |
| `STEAM_GUARD_EMAIL_REQUIRED` | Steam emailed a code and no `onSteamGuard` was given   | No: use `node-cs2 login` or `onSteamGuard` |
| `TWO_FACTOR_REQUIRED`        | Mobile authenticator, but no shared secret or callback | No: set `STEAM_SHARED_SECRET`              |
| `TWO_FACTOR_MISMATCH`        | Steam kept rejecting generated codes                   | No: check the secret and the clock         |
| `RATE_LIMITED`               | Too many logins from this IP or account                | No: wait at least 30 minutes               |
| `ACCOUNT_UNAVAILABLE`        | Account or IP banned, disabled or locked               | No                                         |
| `INVALID_MAFILE`             | maFile missing, encrypted or without `shared_secret`   | No                                         |
| `TIMEOUT`                    | An attempt didn't finish within `timeout`              | Yes                                        |
| `LOGIN_FAILED`               | Any other failure                                      | Yes                                        |

Only `TIMEOUT` and `LOGIN_FAILED` have `retryable: true`. Retrying the others can't succeed, and repeated logins make Steam rate-limit the IP.

```js
const { login, SteamAuthError } = require('node-cs2/auth');

try {
	const { method, warnings } = await login(user, { tokenStore: '.steam-tokens' });
	console.log(`Logged in via ${method}`, warnings);
} catch (err) {
	if (err instanceof SteamAuthError && !err.retryable) {
		console.error(`Fix the login setup [${err.code}]: ${err.message}`);
		process.exit(1);
	}
	throw err;
}
```

## The `node-cs2 login` command

The package includes a `node-cs2` command for a one-time interactive login. It asks for the password (without echo) and the Steam Guard code on the terminal, then saves a refresh token that `login()` uses from then on.

Inside a project that has `node-cs2` and `steam-user` installed:

::: code-group

```sh [npm]
npx node-cs2 login
```

```sh [pnpm]
pnpm exec node-cs2 login
```

```sh [yarn]
yarn node-cs2 login
```

```sh [bun]
bunx node-cs2 login
```

:::

### Run without installing

The command needs `steam-user`, which is a peer dependency. npm 7+, pnpm and Bun install it automatically for one-off runs. Yarn doesn't, so pass both packages:

::: code-group

```sh [npm]
npx node-cs2 login
```

```sh [pnpm]
pnpm dlx node-cs2 login
```

```sh [yarn]
yarn dlx -p node-cs2 -p steam-user node-cs2 login
```

```sh [bun]
bunx node-cs2 login
```

:::

`yarn dlx` requires Yarn 2 or newer. With npm 6 (bundled with Node.js 14), use `npx -p node-cs2 -p steam-user node-cs2 login`. Without `steam-user`, the command exits with `steam-user is not installed`.

### Options

| Option                | Description                                                               |
| --------------------- | ------------------------------------------------------------------------- |
| `--account <name>`    | Account name. Default: `STEAM_ACCOUNT_NAME`, or a prompt                  |
| `--mafile <path>`     | Generate Steam Guard codes from a Steam Desktop Authenticator `.maFile`   |
| `--token-store <dir>` | Where to save the token. Default: `STEAM_TOKEN_STORE`, or `.steam-tokens` |
| `--print-token`       | Also print `STEAM_REFRESH_TOKEN=<token>` on stdout                        |
| `-h`, `--help`        | Show help                                                                 |

The password comes from `STEAM_PASSWORD` or a prompt. `STEAM_SHARED_SECRET` is used for codes when set. The command ignores `STEAM_REFRESH_TOKEN`, because its purpose is to create a new token.

```sh
npx node-cs2 login                       # saves .steam-tokens/<account>.refresh-token
npx node-cs2 login --print-token >> .env  # appends STEAM_REFRESH_TOKEN=... for a deployment
npx node-cs2 login --mafile bot.maFile    # codes from a Steam Desktop Authenticator file
```

Prompts and messages go to stderr, so `--print-token` output can be redirected safely.

::: warning Keep secrets out of version control
Never commit passwords, shared secrets, maFiles or refresh tokens. Add `.steam-tokens/` and `.env` files to `.gitignore`.
:::

## Try it locally

The repository has a read-only smoke test that logs in, connects to the GC, reads your own profile and logs off:

```sh
git clone https://github.com/sak0a/node-cs2.git
cd node-cs2
bun install                               # or npm install
cp examples/.env.example examples/.env   # git-ignored; fill in your credentials
node --env-file=examples/.env examples/login.js
```

`--env-file` needs Node.js 20.6 or newer. Run the script twice: the first run logs in with the password (and Steam Guard) and saves a refresh token; the second should report `method: refreshToken`. When stdin is a terminal, the example asks on the terminal for Steam Guard codes it can't generate, such as email codes.
