/*
 * Headless Steam login for steam-user, built so that a bot or agent never hangs on a
 * Steam Guard prompt. Order of attempts:
 *   1. refresh token (explicit option/env or token store), newest expiry first
 *   2. account name + password, answering Steam Guard automatically from the
 *      mobile authenticator shared secret (or an onSteamGuard callback)
 * New refresh tokens are persisted to the token store so later logins skip 2FA.
 */
const fs = require('fs');
const path = require('path');
const SteamTotp = require('steam-totp');

const EResult = {
	InvalidPassword: 5,
	AccessDenied: 15,
	Banned: 17,
	Revoked: 26,
	Expired: 27,
	AccountDisabled: 43,
	AccountLogonDenied: 63,
	InvalidLoginAuthCode: 65,
	ExpiredLoginAuthCode: 71,
	AccountLockedDown: 73,
	RateLimitExceeded: 84,
	AccountLoginDeniedNeedTwoFactor: 85,
	AccountLoginDeniedThrottle: 87,
	TwoFactorCodeMismatch: 88,
	IPBanned: 105,
	InvalidSignature: 121
};

// A refresh-token logon failing with one of these means the token itself is unusable.
const TOKEN_REJECTED = new Set([
	EResult.InvalidPassword,
	EResult.AccessDenied,
	EResult.Revoked,
	EResult.Expired,
	EResult.InvalidSignature
]);

const DEFAULT_TIMEOUT = 90000;
const DEFAULT_CODE_ATTEMPTS = 2;
const TIME_OFFSET_TTL = 60 * 60 * 1000;
const TIME_OFFSET_TIMEOUT = 5000;

class SteamAuthError extends Error {
	constructor(code, message, eresult) {
		super(message);
		this.name = 'SteamAuthError';
		this.code = code;
		if (eresult !== undefined) this.eresult = eresult;
		// Only transient failures are worth an immediate retry. Retrying the others
		// either cannot succeed or makes Steam's login rate limit worse.
		this.retryable = code === 'TIMEOUT' || code === 'LOGIN_FAILED';
	}
}

function errorForEResult(eresult, fallbackMessage) {
	switch (eresult) {
		case EResult.InvalidPassword:
			return new SteamAuthError('INVALID_CREDENTIALS', 'Steam rejected the account name or password', eresult);
		case EResult.RateLimitExceeded:
		case EResult.AccountLoginDeniedThrottle:
			return new SteamAuthError(
				'RATE_LIMITED',
				'Steam is rate limiting logins from this IP/account. Wait at least 30 minutes before trying again',
				eresult
			);
		case EResult.AccountLogonDenied:
		case EResult.InvalidLoginAuthCode:
		case EResult.ExpiredLoginAuthCode:
			return new SteamAuthError('STEAM_GUARD_EMAIL_REQUIRED', 'Steam requires an email Steam Guard code', eresult);
		case EResult.AccountLoginDeniedNeedTwoFactor:
			return new SteamAuthError('TWO_FACTOR_REQUIRED', 'Steam requires a mobile authenticator code', eresult);
		case EResult.TwoFactorCodeMismatch:
			return new SteamAuthError('TWO_FACTOR_MISMATCH', 'Steam rejected the mobile authenticator code', eresult);
		case EResult.Banned:
		case EResult.AccountDisabled:
		case EResult.AccountLockedDown:
		case EResult.IPBanned:
			return new SteamAuthError(
				'ACCOUNT_UNAVAILABLE',
				'Steam refused this account or IP (banned, disabled or locked)',
				eresult
			);
		default:
			return new SteamAuthError('LOGIN_FAILED', fallbackMessage || 'Steam login failed', eresult);
	}
}

// ─── Option resolution ───────────────────────────────────────────────────────

function readMaFile(source) {
	let data = source;
	if (typeof source === 'string') {
		try {
			data = JSON.parse(fs.readFileSync(source, 'utf8'));
		} catch (error) {
			throw new SteamAuthError(
				'INVALID_MAFILE',
				`Could not read maFile as JSON (${error.code || error.name}). Encrypted Steam Desktop Authenticator files must be decrypted first`
			);
		}
	}
	if (!data || typeof data !== 'object' || typeof data.shared_secret !== 'string' || !data.shared_secret) {
		throw new SteamAuthError('INVALID_MAFILE', 'maFile does not contain a shared_secret');
	}
	return data;
}

// Credentials and identity belong to login() itself. Mixed into a refresh-token logon
// they make steam-user throw inside process.nextTick (e.g. a steamID that doesn't match
// the token), which would crash the process.
const CREDENTIAL_KEYS = [
	'accountName',
	'password',
	'refreshToken',
	'authCode',
	'twoFactorCode',
	'anonymous',
	'steamID',
	'webLogonToken'
];
function withoutCredentials(logOnOptions) {
	const copy = Object.assign({}, logOnOptions);
	for (const key of CREDENTIAL_KEYS) delete copy[key];
	return copy;
}

function resolveOptions(options) {
	const env = options.env === false ? {} : options.env || process.env;
	const pick = (value, ...names) => {
		if (value !== undefined && value !== null && value !== '') return value;
		for (const name of names) if (env[name] !== undefined && env[name] !== '') return env[name];
		return undefined;
	};
	const settings = {
		accountName: pick(options.accountName, 'STEAM_ACCOUNT_NAME', 'STEAM_USERNAME'),
		// Password whitespace can be significant. Never normalize credentials.
		password: pick(options.password, 'STEAM_PASSWORD'),
		sharedSecret: pick(options.sharedSecret, 'STEAM_SHARED_SECRET'),
		refreshToken: pick(options.refreshToken, 'STEAM_REFRESH_TOKEN'),
		tokenStore: options.tokenStore === false ? false : pick(options.tokenStore, 'STEAM_TOKEN_STORE'),
		onSteamGuard: options.onSteamGuard,
		timeOffset: options.timeOffset,
		timeout: options.timeout || DEFAULT_TIMEOUT,
		maxCodeAttempts: options.maxCodeAttempts || DEFAULT_CODE_ATTEMPTS,
		renewRefreshTokens: options.renewRefreshTokens,
		logOnOptions: withoutCredentials(options.logOnOptions)
	};
	const maFile = pick(options.maFile, 'STEAM_MAFILE');
	if (maFile) {
		const data = readMaFile(maFile);
		settings.sharedSecret = settings.sharedSecret || data.shared_secret;
		settings.accountName = settings.accountName || data.account_name;
	}
	if (settings.refreshToken !== undefined) settings.refreshToken = String(settings.refreshToken).trim();
	return settings;
}

// ─── Refresh tokens and their store ──────────────────────────────────────────

function decodeJwt(token) {
	try {
		const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
		return JSON.parse(Buffer.from(part, 'base64').toString('utf8'));
	} catch (error) {
		return null;
	}
}

function tokenExpiry(token) {
	const payload = decodeJwt(token);
	return payload && typeof payload.exp === 'number' ? payload.exp * 1000 : null;
}

// Mirror steam-user's own checks. It runs them inside process.nextTick, where a
// failure is an unhandled rejection that crashes the process, so never hand it a
// token that would fail them.
function tokenProblem(token) {
	const payload = decodeJwt(token);
	if (!payload || typeof payload.sub !== 'string' || !/^\d{1,20}$/.test(payload.sub)) return 'is not a valid JWT';
	if (payload.iss !== 'steam') return 'is not a Steam refresh token';
	if (!Array.isArray(payload.aud) || !payload.aud.includes('client')) return 'is not valid for the Steam client';
	// Leave a minute of slack so we never start a logon with a token about to lapse.
	if (typeof payload.exp === 'number' && payload.exp * 1000 - 60000 <= Date.now()) return 'has expired';
	return null;
}

function storeKey(accountName) {
	return accountName
		? String(accountName)
				.toLowerCase()
				.replace(/[^a-z0-9_.-]/g, '_')
		: 'default';
}

function fileTokenStore(directory) {
	const file = (key) => path.join(directory, `${key}.refresh-token`);
	return {
		async get(key) {
			try {
				return (await fs.promises.readFile(file(key), 'utf8')).trim() || null;
			} catch (error) {
				if (error.code === 'ENOENT') return null;
				throw error;
			}
		},
		async set(key, token) {
			await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
			// Write then rename so a crash never leaves a truncated token behind.
			const temporary = `${file(key)}.${process.pid}.${Date.now()}.tmp`;
			await fs.promises.writeFile(temporary, `${token}\n`, { mode: 0o600 });
			await fs.promises.rename(temporary, file(key));
		},
		async delete(key) {
			try {
				await fs.promises.unlink(file(key));
			} catch (error) {
				if (error.code !== 'ENOENT') throw error;
			}
		}
	};
}

function createStore(tokenStore) {
	if (!tokenStore) return null;
	if (typeof tokenStore === 'string') return fileTokenStore(path.resolve(tokenStore));
	if (typeof tokenStore.get !== 'function' || typeof tokenStore.set !== 'function') {
		throw new TypeError('tokenStore must be a directory path or an object with get(key) and set(key, token)');
	}
	return tokenStore;
}

const persistence = new WeakMap();

// Persist every refresh token steam-user issues, including renewals after later
// automatic relogins. Installed once per SteamUser; the latest store wins.
function persistTokens(steam, store, key, warnings) {
	let state = persistence.get(steam);
	if (!state) {
		state = { pending: Promise.resolve() };
		steam.on('refreshToken', (token) => {
			const { store: target, key: targetKey } = state;
			state.pending = state.pending.then(() =>
				Promise.resolve(target.set(targetKey, token)).then(
					() => (state.saved = true),
					(error) => {
						state.saved = false;
						state.warnings.push(`Could not save refresh token: ${error.message}`);
					}
				)
			);
		});
		persistence.set(steam, state);
	}
	Object.assign(state, { store, key, warnings, saved: null });
	return state;
}

function supportsRefreshTokens(steam) {
	const [major, minor] = String(steam.packageVersion || '0.0')
		.split('.')
		.map(Number);
	return major > 4 || (major === 4 && minor >= 28);
}

// ─── Mobile authenticator codes ──────────────────────────────────────────────

let cachedOffset = null;

function fetchTimeOffset() {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve(0), TIME_OFFSET_TIMEOUT);
		SteamTotp.getTimeOffset((error, offset) => {
			clearTimeout(timer);
			resolve(error || typeof offset !== 'number' ? 0 : offset);
		});
	});
}

async function timeOffset(settings, refresh) {
	if (typeof settings.timeOffset === 'number') return settings.timeOffset;
	if (refresh || !cachedOffset || Date.now() - cachedOffset.at > TIME_OFFSET_TTL) {
		cachedOffset = { value: await fetchTimeOffset(), at: Date.now() };
	}
	return cachedOffset.value;
}

const codeWindow = (offset) => Math.floor((Date.now() / 1000 + offset) / 30);

function createGuard(settings) {
	let attempts = 0;
	let lastWindow = null;
	return async function nextCode(domain, lastCodeWrong) {
		if (lastCodeWrong && attempts >= settings.maxCodeAttempts) {
			throw new SteamAuthError(
				'TWO_FACTOR_MISMATCH',
				`Steam rejected ${attempts} Steam Guard code(s). Check that the shared secret belongs to this account and the system clock is correct`,
				EResult.TwoFactorCodeMismatch
			);
		}
		attempts++;
		if (domain) {
			if (settings.onSteamGuard) {
				return String(await settings.onSteamGuard({ type: 'email', domain, lastCodeWrong: !!lastCodeWrong }));
			}
			throw new SteamAuthError(
				'STEAM_GUARD_EMAIL_REQUIRED',
				`Steam emailed a Steam Guard code to an address at ${domain}. Run \`npx node-cs2 login\` once to create a refresh token, pass onSteamGuard, or enable the mobile authenticator and set STEAM_SHARED_SECRET`,
				EResult.AccountLogonDenied
			);
		}
		if (settings.sharedSecret) {
			// A rejected code is usually clock drift or a code reused within its window:
			// refresh the server offset and wait for a fresh 30-second window.
			const offset = await timeOffset(settings, !!lastCodeWrong);
			while (lastWindow !== null && codeWindow(offset) <= lastWindow) {
				const remaining = 30000 - (((Date.now() / 1000 + offset) * 1000) % 30000);
				await new Promise((resolve) => setTimeout(resolve, Math.ceil(remaining) + 50));
			}
			lastWindow = codeWindow(offset);
			return SteamTotp.generateAuthCode(settings.sharedSecret, offset);
		}
		if (settings.onSteamGuard) {
			return String(await settings.onSteamGuard({ type: 'mobile', domain: null, lastCodeWrong: !!lastCodeWrong }));
		}
		throw new SteamAuthError(
			'TWO_FACTOR_REQUIRED',
			'This account uses the Steam Mobile Authenticator. Set STEAM_SHARED_SECRET (or sharedSecret/maFile), provide a refresh token, or run `npx node-cs2 login` once',
			EResult.AccountLoginDeniedNeedTwoFactor
		);
	};
}

// ─── Logon attempts ──────────────────────────────────────────────────────────

const guardSinks = new WeakMap();

// steam-user prompts on stdin whenever a Steam Guard request finds no 'steamGuard'
// listener. That can happen after login() returns: a password session still finishing
// after a timeout, or an automatic relogin. So each client gets one permanent listener.
// It answers the active attempt, answers relogins after a successful login (with the
// same secret/callback), and otherwise leaves the request unanswered instead of blocking.
function guardSink(steam) {
	let sink = guardSinks.get(steam);
	if (!sink) {
		sink = { active: null, relogin: null };
		steam.on('steamGuard', (domain, callback, lastCodeWrong) => {
			if (sink.active) return sink.active(domain, callback, lastCodeWrong);
			if (!sink.relogin) {
				steam.emit('debug', '[node-cs2] Ignoring Steam Guard request outside an active login()');
				return;
			}
			sink
				.relogin(domain, lastCodeWrong)
				.then(callback, (error) =>
					steam.emit('debug', `[node-cs2] Cannot answer Steam Guard during relogin: ${error.message}`)
				);
		});
		guardSinks.set(steam, sink);
	}
	return sink;
}

function reloginGuard(settings) {
	let nextCode = null;
	return (domain, lastCodeWrong) => {
		if (!lastCodeWrong || !nextCode) nextCode = createGuard(settings);
		return nextCode(domain, lastCodeWrong);
	};
}

function attempt(steam, details, settings) {
	const usingToken = !!details.refreshToken;
	const nextCode = createGuard(settings);
	const sink = guardSink(steam);
	return new Promise((resolve, reject) => {
		let settled = false;
		const cleanup = () => {
			clearTimeout(timer);
			steam.removeListener('loggedOn', onLoggedOn);
			steam.removeListener('error', onError);
			if (sink.active === onSteamGuard) sink.active = null;
		};
		const finish = (error) => {
			if (settled) return;
			settled = true;
			cleanup();
			if (error) reject(error);
			else {
				// Let automatic relogins answer Steam Guard the same way this login did.
				sink.relogin = reloginGuard(settings);
				resolve();
			}
		};
		// Abort: also stop steam-user from retrying or waiting on its own.
		const abort = (error) => {
			if (settled) return;
			finish(error);
			try {
				steam.logOff();
			} catch (ignored) {
				// Nothing to log off from.
			}
		};
		const onLoggedOn = () => finish();
		const onError = (error) => {
			const failure = errorForEResult(error.eresult, error.message);
			if (usingToken && TOKEN_REJECTED.has(error.eresult)) failure.tokenRejected = true;
			finish(failure);
		};
		// Routed through the client's permanent guard sink; see guardSink().
		function onSteamGuard(domain, callback, lastCodeWrong) {
			if (usingToken) {
				const failure = new SteamAuthError('LOGIN_FAILED', 'Steam asked for Steam Guard during refresh-token login');
				failure.tokenRejected = true;
				return abort(failure);
			}
			nextCode(domain, lastCodeWrong).then(
				(code) => {
					if (!settled) callback(code);
				},
				(error) => abort(error)
			);
		}
		const timer = setTimeout(
			() => abort(new SteamAuthError('TIMEOUT', `Steam login did not complete within ${settings.timeout} ms`)),
			settings.timeout
		);
		steam.on('loggedOn', onLoggedOn);
		steam.on('error', onError);
		sink.relogin = null;
		sink.active = onSteamGuard;
		try {
			steam.logOn(Object.assign({}, settings.logOnOptions, details));
		} catch (error) {
			// Defensive: some steam-user versions validate refresh tokens synchronously.
			const failure = new SteamAuthError('LOGIN_FAILED', error.message);
			if (usingToken) failure.tokenRejected = true;
			abort(failure);
		}
	});
}

/**
 * Log a steam-user client on without ever blocking on a Steam Guard prompt.
 * @param {import('steam-user')} steam
 * @param {object} [options] See types/auth.d.ts for the full contract.
 */
async function login(steam, options = {}) {
	if (!steam || typeof steam.logOn !== 'function' || typeof steam.on !== 'function') {
		throw new TypeError('login() expects a steam-user instance');
	}
	const settings = resolveOptions(options);
	const warnings = [];
	if (steam.steamID) return { steamID: String(steam.steamID), method: 'existing', tokenSaved: false, warnings };
	// steam-user throws "already attempting to log on" asynchronously, where it can't be caught.
	if (steam._connecting === true)
		throw new SteamAuthError('LOGIN_FAILED', 'This steam-user client is already logging on');

	const tokensSupported = supportsRefreshTokens(steam);
	const store = tokensSupported ? createStore(settings.tokenStore) : null;
	const key = storeKey(settings.accountName);
	const state = store ? persistTokens(steam, store, key, warnings) : null;
	if (store && settings.renewRefreshTokens !== false && typeof steam.setOption === 'function') {
		steam.setOption('renewRefreshTokens', true);
	}

	const candidates = [];
	if (tokensSupported && settings.refreshToken) candidates.push({ token: settings.refreshToken, stored: false });
	if (store) {
		try {
			const stored = await store.get(key);
			if (stored && stored !== settings.refreshToken) candidates.push({ token: String(stored).trim(), stored: true });
		} catch (error) {
			warnings.push(`Could not read token store: ${error.message}`);
		}
	}
	// Prefer the token that lives longest; renewed tokens in the store beat stale env vars.
	candidates.sort((a, b) => (tokenExpiry(b.token) || 0) - (tokenExpiry(a.token) || 0));

	const result = async (method) => {
		if (state) await state.pending;
		return { steamID: String(steam.steamID), method, tokenSaved: !!state && state.saved === true, warnings };
	};
	const forget = async (candidate) => {
		if (!candidate.stored) return;
		try {
			if (typeof store.delete === 'function') await store.delete(key);
		} catch (error) {
			warnings.push(`Could not remove rejected token: ${error.message}`);
		}
	};

	for (const candidate of candidates) {
		const problem = tokenProblem(candidate.token);
		if (problem) {
			warnings.push(`${candidate.stored ? 'Stored' : 'Provided'} refresh token ${problem}`);
			await forget(candidate);
			continue;
		}
		try {
			await attempt(steam, { refreshToken: candidate.token }, settings);
			return await result('refreshToken');
		} catch (error) {
			if (!error.tokenRejected) throw error;
			warnings.push(`${candidate.stored ? 'Stored' : 'Provided'} refresh token was rejected: ${error.message}`);
			await forget(candidate);
		}
	}

	if (!settings.accountName || !settings.password) {
		const reason = candidates.length
			? `No usable refresh token (${warnings.join('; ')}) and no account name/password to fall back to`
			: 'No usable credentials: set STEAM_REFRESH_TOKEN, or STEAM_ACCOUNT_NAME and STEAM_PASSWORD (plus STEAM_SHARED_SECRET for accounts with the mobile authenticator)';
		throw new SteamAuthError('MISSING_CREDENTIALS', reason);
	}
	await attempt(steam, { accountName: settings.accountName, password: settings.password }, settings);
	return result('password');
}

module.exports = {
	login,
	SteamAuthError,
	fileTokenStore,
	// Exposed for tests and tooling; not part of the documented API.
	_internal: {
		resolveOptions,
		decodeJwt,
		tokenExpiry,
		tokenProblem,
		storeKey,
		errorForEResult,
		resetTimeOffset: () => (cachedOffset = null)
	}
};
