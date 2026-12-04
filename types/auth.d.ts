import SteamUser = require('steam-user');

declare namespace auth {
	type SteamAuthErrorCode =
		/** Neither a usable refresh token nor account name + password was provided. */
		| 'MISSING_CREDENTIALS'
		/** Wrong account name or password. Do not retry. */
		| 'INVALID_CREDENTIALS'
		/** Steam emailed a code and no onSteamGuard callback was given. */
		| 'STEAM_GUARD_EMAIL_REQUIRED'
		/** The account has the mobile authenticator and no shared secret or callback was given. */
		| 'TWO_FACTOR_REQUIRED'
		/** Steam kept rejecting generated codes (wrong secret or clock). */
		| 'TWO_FACTOR_MISMATCH'
		/** Too many logins. Wait at least 30 minutes before trying again. */
		| 'RATE_LIMITED'
		/** The account or IP is banned, disabled or locked. */
		| 'ACCOUNT_UNAVAILABLE'
		/** The maFile is missing, encrypted or has no shared_secret. */
		| 'INVALID_MAFILE'
		| 'TIMEOUT'
		| 'LOGIN_FAILED';

	class SteamAuthError extends Error {
		constructor(code: SteamAuthErrorCode, message: string, eresult?: number);
		code: SteamAuthErrorCode;
		/** Steam EResult, when Steam returned one. */
		eresult?: number;
		/** True only for transient failures (TIMEOUT, LOGIN_FAILED) where an immediate retry may succeed. */
		retryable: boolean;
	}

	/** Persists refresh tokens. Keys are lower-cased account names, or "default". */
	interface TokenStore {
		get(key: string): string | null | undefined | Promise<string | null | undefined>;
		set(key: string, token: string): void | Promise<void>;
		delete?(key: string): void | Promise<void>;
	}

	interface SteamGuardRequest {
		/** "email": code sent by email; "mobile": code from the Steam mobile authenticator. */
		type: 'email' | 'mobile';
		/** Email domain for email codes, otherwise null. */
		domain: string | null;
		lastCodeWrong: boolean;
	}

	interface MaFile {
		shared_secret: string;
		account_name?: string;
		[key: string]: unknown;
	}

	interface LoginOptions {
		/** Default: $STEAM_ACCOUNT_NAME, then $STEAM_USERNAME, then the maFile's account_name. */
		accountName?: string;
		/** Default: $STEAM_PASSWORD. */
		password?: string;
		/** Mobile authenticator shared secret (base64). Default: $STEAM_SHARED_SECRET. */
		sharedSecret?: string;
		/** Path to (or parsed) unencrypted Steam Desktop Authenticator .maFile. Default: $STEAM_MAFILE. */
		maFile?: string | MaFile;
		/** Steam refresh token. Default: $STEAM_REFRESH_TOKEN. Requires steam-user >= 4.28. */
		refreshToken?: string;
		/** Directory path or custom store for refresh tokens; false disables. Default: $STEAM_TOKEN_STORE. */
		tokenStore?: string | TokenStore | false;
		/** With a token store, renew refresh tokens on login (sets steam-user's renewRefreshTokens). Default true. */
		renewRefreshTokens?: boolean;
		/** Answer Steam Guard yourself (email codes, or mobile codes without a shared secret). */
		onSteamGuard?: (request: SteamGuardRequest) => string | Promise<string>;
		/** Seconds to add to the local clock for 2FA codes. Default: queried from Steam once per hour. */
		timeOffset?: number;
		/** Per-attempt timeout in ms. Default 90000. */
		timeout?: number;
		/** Steam Guard codes to try per password login. Default 2. */
		maxCodeAttempts?: number;
		/** Extra steam-user logOn() details (machineName, logonID, ...). Credential and identity keys are ignored. */
		logOnOptions?: Record<string, unknown>;
		/** Environment to read defaults from; false ignores the environment. Default process.env. */
		env?: Record<string, string | undefined> | false;
	}

	interface LoginResult {
		steamID: string;
		/** How the client logged in: "existing" means it already was. */
		method: 'refreshToken' | 'password' | 'existing';
		/** A new refresh token was written to the token store during this call. */
		tokenSaved: boolean;
		/** Non-fatal problems, e.g. a rejected stored token or an unwritable store. */
		warnings: string[];
	}

	/**
	 * Log a steam-user client on without ever blocking on a Steam Guard prompt.
	 * Tries refresh tokens first, then account name + password with automatic 2FA codes.
	 */
	function login(steam: SteamUser, options?: LoginOptions): Promise<LoginResult>;

	/** File-backed TokenStore: `<directory>/<key>.refresh-token`, mode 0600. */
	function fileTokenStore(directory: string): Required<TokenStore>;
}

export = auth;
