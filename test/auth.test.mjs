import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const SteamTotp = require('steam-totp');
const auth = require('../lib/auth.js');
const CS2 = require('../');
const { parseArgs } = require('../bin/node-cs2.js');
const { login, SteamAuthError } = auth;

const SECRET = Buffer.from('0123456789abcdefghij').toString('base64');
const STEAM_ID = '76561198000000001';
const jwt = (payload) => ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');
const token = (days = 100, extra = {}) =>
	jwt({
		iss: 'steam',
		sub: STEAM_ID,
		aud: ['client', 'web'],
		exp: Math.floor(Date.now() / 1000) + days * 86400,
		...extra
	});

/** steam-user stand-in; `script(details, fake)` decides how each logOn() plays out. */
class FakeSteamUser extends EventEmitter {
	packageName = 'steam-user';
	packageVersion = '5.3.0';
	steamID = null;
	options = {};
	logOns = [];
	logOffs = 0;
	constructor(script) {
		super();
		this.script = script;
	}
	setOption(key, value) {
		this.options[key] = value;
	}
	logOn(details) {
		this.logOns.push(details);
		if (details.refreshToken && details.refreshToken === this.throwOnToken) throw new Error('refreshToken is invalid');
		setTimeout(() => this.script(details, this), 0);
	}
	logOff() {
		this.logOffs++;
	}
	succeed(issued) {
		if (issued) this.emit('refreshToken', issued);
		this.steamID = STEAM_ID;
		this.emit('loggedOn', {});
	}
	fail(eresult) {
		const error = new Error(`EResult ${eresult}`);
		error.eresult = eresult;
		this.emit('error', error);
	}
	guard(domain, lastCodeWrong) {
		return new Promise((resolve) => this.emit('steamGuard', domain, resolve, lastCodeWrong));
	}
}

const base = { env: false, timeOffset: 0 };
let dir;
beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'node-cs2-auth-'));
});
afterEach(() => {
	vi.useRealTimers();
	fs.rmSync(dir, { recursive: true, force: true });
});

// loggedOn/error listeners are per attempt; the steamGuard sink stays so steam-user
// can never fall back to its stdin prompt.
function listenerCounts(steam) {
	return ['loggedOn', 'error', 'steamGuard'].map((event) => steam.listenerCount(event));
}

describe('login: password with mobile authenticator', () => {
	it('answers Steam Guard from the shared secret and saves the issued token', async () => {
		const issued = token();
		const codes = [];
		const steam = new FakeSteamUser(async (details, fake) => {
			expect(details).toEqual({ accountName: 'Bot', password: ' pw ' });
			// Without a steamGuard listener steam-user would block on stdin.
			expect(fake.listenerCount('steamGuard')).toBe(1);
			codes.push(await fake.guard(null, false));
			fake.succeed(issued);
		});
		const result = await login(steam, {
			...base,
			accountName: 'Bot',
			password: ' pw ',
			sharedSecret: SECRET,
			tokenStore: dir
		});
		expect(codes).toEqual([SteamTotp.generateAuthCode(SECRET, 0)]);
		expect(result).toEqual({ steamID: STEAM_ID, method: 'password', tokenSaved: true, warnings: [] });
		const file = path.join(dir, 'bot.refresh-token');
		expect(fs.readFileSync(file, 'utf8').trim()).toBe(issued);
		if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
		expect(steam.options.renewRefreshTokens).toBe(true);
		expect(listenerCounts(steam)).toEqual([0, 0, 1]);
	});

	it('waits for a fresh code window after a rejected code, then gives up after maxCodeAttempts', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
		vi.setSystemTime(new Date('2026-12-04T12:00:05Z'));
		const codes = [];
		const steam = new FakeSteamUser(async (details, fake) => {
			codes.push(await fake.guard(null, false));
			codes.push(await fake.guard(null, true));
			fake.guard(null, true);
		});
		const pending = login(steam, { ...base, accountName: 'bot', password: 'pw', sharedSecret: SECRET });
		const outcome = pending.catch((error) => error);
		await vi.advanceTimersByTimeAsync(10);
		expect(codes).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(20000);
		expect(codes).toHaveLength(1); // still inside the rejected code's window
		await vi.advanceTimersByTimeAsync(6000);
		expect(codes).toHaveLength(2);
		expect(codes[1]).not.toBe(codes[0]);
		const error = await outcome;
		expect(error).toBeInstanceOf(SteamAuthError);
		expect(error.code).toBe('TWO_FACTOR_MISMATCH');
		expect(steam.logOffs).toBe(1);
		expect(listenerCounts(steam)).toEqual([0, 0, 1]);
	});

	it('fails fast with TWO_FACTOR_REQUIRED when no secret or callback is configured', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.guard(null, false));
		await expect(login(steam, { ...base, accountName: 'bot', password: 'pw' })).rejects.toMatchObject({
			code: 'TWO_FACTOR_REQUIRED',
			retryable: false
		});
		expect(steam.logOffs).toBe(1);
	});

	it('reads the shared secret and account name from an maFile', async () => {
		const maFile = path.join(dir, 'bot.maFile');
		fs.writeFileSync(maFile, JSON.stringify({ shared_secret: SECRET, account_name: 'fromfile' }));
		let code;
		const steam = new FakeSteamUser(async (details, fake) => {
			expect(details.accountName).toBe('fromfile');
			code = await fake.guard(null, false);
			fake.succeed();
		});
		await login(steam, { ...base, password: 'pw', maFile });
		expect(code).toBe(SteamTotp.generateAuthCode(SECRET, 0));
	});

	it('rejects encrypted or malformed maFiles clearly', async () => {
		const maFile = path.join(dir, 'enc.maFile');
		fs.writeFileSync(maFile, 'U2FsdGVkX1+encrypted');
		await expect(login(new FakeSteamUser(() => {}), { ...base, maFile })).rejects.toMatchObject({
			code: 'INVALID_MAFILE'
		});
		await expect(login(new FakeSteamUser(() => {}), { ...base, maFile: { account_name: 'x' } })).rejects.toMatchObject({
			code: 'INVALID_MAFILE'
		});
	});
});

describe('login: email Steam Guard', () => {
	it('fails with STEAM_GUARD_EMAIL_REQUIRED instead of prompting', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.guard('example.com', false));
		const error = await login(steam, { ...base, accountName: 'bot', password: 'pw', sharedSecret: SECRET }).catch(
			(e) => e
		);
		expect(error.code).toBe('STEAM_GUARD_EMAIL_REQUIRED');
		expect(error.message).toContain('example.com');
		expect(listenerCounts(steam)).toEqual([0, 0, 1]);
	});

	it('uses onSteamGuard when provided', async () => {
		const requests = [];
		const steam = new FakeSteamUser(async (details, fake) => {
			expect(await fake.guard('example.com', false)).toBe('ABCDE');
			fake.succeed();
		});
		await login(steam, {
			...base,
			accountName: 'bot',
			password: 'pw',
			onSteamGuard: (request) => {
				requests.push(request);
				return 'ABCDE';
			}
		});
		expect(requests).toEqual([{ type: 'email', domain: 'example.com', lastCodeWrong: false }]);
	});
});

describe('login: refresh tokens', () => {
	it('prefers a stored token and never sends the password', async () => {
		const stored = token();
		fs.writeFileSync(path.join(dir, 'bot.refresh-token'), `${stored}\n`);
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		const result = await login(steam, { ...base, accountName: 'bot', password: 'pw', tokenStore: dir });
		expect(steam.logOns).toEqual([{ refreshToken: stored }]);
		expect(result.method).toBe('refreshToken');
		expect(result.tokenSaved).toBe(false);
	});

	it('tries the longest-lived token first', async () => {
		const older = token(10);
		const newer = token(150);
		fs.writeFileSync(path.join(dir, 'default.refresh-token'), newer);
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		await login(steam, { ...base, refreshToken: older, tokenStore: dir });
		expect(steam.logOns[0]).toEqual({ refreshToken: newer });
	});

	it('drops a rejected stored token and falls back to password + 2FA', async () => {
		fs.writeFileSync(path.join(dir, 'bot.refresh-token'), token());
		const fresh = token(200);
		const steam = new FakeSteamUser(async (details, fake) => {
			if (details.refreshToken) return fake.fail(15);
			await fake.guard(null, false);
			fake.succeed(fresh);
		});
		const result = await login(steam, {
			...base,
			accountName: 'bot',
			password: 'pw',
			sharedSecret: SECRET,
			tokenStore: dir
		});
		expect(result.method).toBe('password');
		expect(result.tokenSaved).toBe(true);
		expect(result.warnings[0]).toMatch(/Stored refresh token was rejected/);
		expect(fs.readFileSync(path.join(dir, 'bot.refresh-token'), 'utf8').trim()).toBe(fresh);
	});

	it('never hands steam-user a token it would reject asynchronously', async () => {
		// steam-user validates tokens in process.nextTick; a failure there is an
		// uncatchable unhandled rejection, so malformed tokens must not reach logOn().
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		const wrongAudience = token(100, { aud: ['web'] });
		fs.writeFileSync(path.join(dir, 'bot.refresh-token'), wrongAudience);
		const result = await login(steam, {
			...base,
			refreshToken: 'not-a-jwt',
			accountName: 'bot',
			password: 'pw',
			tokenStore: dir
		});
		expect(result.method).toBe('password');
		expect(steam.logOns).toEqual([{ accountName: 'bot', password: 'pw' }]);
		expect(result.warnings).toEqual([
			'Stored refresh token is not valid for the Steam client',
			'Provided refresh token is not a valid JWT'
		]);
		expect(fs.existsSync(path.join(dir, 'bot.refresh-token'))).toBe(false);
	});

	it('treats synchronous logOn failures as a rejected token', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		steam.throwOnToken = token();
		const result = await login(steam, {
			...base,
			refreshToken: steam.throwOnToken,
			accountName: 'bot',
			password: 'pw'
		});
		expect(result.method).toBe('password');
		expect(steam.logOns.map((d) => Object.keys(d))).toEqual([['refreshToken'], ['accountName', 'password']]);
	});

	it('refuses to start while the client is already logging on', async () => {
		const steam = new FakeSteamUser(() => {});
		steam._connecting = true;
		await expect(login(steam, { ...base, accountName: 'bot', password: 'pw' })).rejects.toMatchObject({
			code: 'LOGIN_FAILED'
		});
		expect(steam.logOns).toEqual([]);
	});

	it('skips expired tokens without contacting Steam', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		const result = await login(steam, { ...base, refreshToken: token(-1), accountName: 'bot', password: 'pw' });
		expect(steam.logOns).toHaveLength(1);
		expect(steam.logOns[0].accountName).toBe('bot');
		expect(result.warnings).toEqual(['Provided refresh token has expired']);
	});

	it('reports MISSING_CREDENTIALS when a token is rejected and no password exists', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.fail(27));
		await expect(login(steam, { ...base, refreshToken: token() })).rejects.toMatchObject({
			code: 'MISSING_CREDENTIALS',
			message: expect.stringMatching(/rejected/)
		});
	});

	it('does not fall back on non-token failures such as rate limiting', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.fail(84));
		await expect(
			login(steam, { ...base, refreshToken: token(), accountName: 'bot', password: 'pw' })
		).rejects.toMatchObject({
			code: 'RATE_LIMITED',
			retryable: false
		});
		expect(steam.logOns).toHaveLength(1);
	});

	it('persists tokens renewed after login and supports custom stores', async () => {
		const saved = [];
		const store = { get: () => null, set: (key, value) => void saved.push([key, value]) };
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		await login(steam, { ...base, refreshToken: token(), tokenStore: store });
		const renewed = token(200);
		steam.emit('refreshToken', renewed);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(saved).toEqual([['default', renewed]]);
	});

	it('ignores refresh tokens on steam-user versions without support', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		steam.packageVersion = '4.27.1';
		await login(steam, { ...base, refreshToken: token(), accountName: 'bot', password: 'pw', tokenStore: dir });
		expect(steam.logOns).toEqual([{ accountName: 'bot', password: 'pw' }]);
		expect(fs.readdirSync(dir)).toEqual([]);
	});
});

describe('login: configuration and errors', () => {
	it('reads STEAM_* environment variables', async () => {
		const steam = new FakeSteamUser(async (details, fake) => {
			expect(details).toEqual({ accountName: 'envbot', password: 'envpw' });
			expect(await fake.guard(null, false)).toBe(SteamTotp.generateAuthCode(SECRET, 0));
			fake.succeed();
		});
		await login(steam, {
			timeOffset: 0,
			env: { STEAM_USERNAME: 'envbot', STEAM_PASSWORD: 'envpw', STEAM_SHARED_SECRET: SECRET }
		});
	});

	it('passes logOnOptions through but never lets them override credentials', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.succeed());
		await login(steam, {
			...base,
			refreshToken: token(),
			logOnOptions: { machineName: 'bot-1', accountName: 'x', password: 'y' }
		});
		expect(steam.logOns).toEqual([{ machineName: 'bot-1', refreshToken: expect.any(String) }]);
	});

	it('reports MISSING_CREDENTIALS without contacting Steam', async () => {
		const steam = new FakeSteamUser(() => {});
		await expect(login(steam, base)).rejects.toMatchObject({ code: 'MISSING_CREDENTIALS' });
		expect(steam.logOns).toEqual([]);
	});

	it('maps wrong passwords to INVALID_CREDENTIALS', async () => {
		const steam = new FakeSteamUser((details, fake) => fake.fail(5));
		await expect(login(steam, { ...base, accountName: 'bot', password: 'nope' })).rejects.toMatchObject({
			code: 'INVALID_CREDENTIALS',
			eresult: 5
		});
	});

	it('times out, logs off, and marks the failure retryable', async () => {
		const steam = new FakeSteamUser(() => {});
		await expect(login(steam, { ...base, accountName: 'bot', password: 'pw', timeout: 20 })).rejects.toMatchObject({
			code: 'TIMEOUT',
			retryable: true
		});
		expect(steam.logOffs).toBe(1);
		expect(listenerCounts(steam)).toEqual([0, 0, 1]);
	});

	it('leaves late Steam Guard requests unanswered after a timeout instead of prompting', async () => {
		const steam = new FakeSteamUser(() => {});
		await expect(
			login(steam, { ...base, accountName: 'bot', password: 'pw', sharedSecret: SECRET, timeout: 20 })
		).rejects.toMatchObject({
			code: 'TIMEOUT'
		});
		const answered = vi.fn();
		expect(steam.listenerCount('steamGuard')).toBe(1);
		steam.emit('steamGuard', null, answered, false);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(answered).not.toHaveBeenCalled();
	});

	it('answers Steam Guard during automatic relogins after a successful login', async () => {
		const steam = new FakeSteamUser(async (details, fake) => {
			await fake.guard(null, false);
			fake.succeed();
		});
		await login(steam, { ...base, accountName: 'bot', password: 'pw', sharedSecret: SECRET });
		const code = await new Promise((resolve) => steam.emit('steamGuard', null, resolve, false));
		expect(code).toBe(SteamTotp.generateAuthCode(SECRET, 0));
		// A second login reuses the same sink rather than stacking listeners.
		steam.steamID = null;
		await login(steam, { ...base, accountName: 'bot', password: 'pw', sharedSecret: SECRET });
		expect(steam.listenerCount('steamGuard')).toBe(1);
	});

	it('returns immediately when already logged on', async () => {
		const steam = new FakeSteamUser(() => {});
		steam.steamID = STEAM_ID;
		await expect(login(steam, base)).resolves.toMatchObject({ method: 'existing', steamID: STEAM_ID });
		expect(steam.logOns).toEqual([]);
	});

	it('is exposed on the main export and node-cs2/auth', () => {
		expect(CS2.login).toBe(login);
		expect(CS2.SteamAuthError).toBe(SteamAuthError);
		expect(require('../auth.js')).toBe(auth);
	});
});

describe('node-cs2 CLI', () => {
	it('parses login options', () => {
		expect(parseArgs(['login', '--account', 'bot', '--mafile', 'x.maFile', '--print-token'])).toEqual({
			command: 'login',
			account: 'bot',
			maFile: 'x.maFile',
			printToken: true
		});
		expect(() => parseArgs(['login', '--account'])).toThrow(/needs a value/);
		expect(() => parseArgs(['login', '--nope'])).toThrow(/Unknown option/);
		expect(parseArgs(['--help'])).toEqual({ help: true });
	});
});
