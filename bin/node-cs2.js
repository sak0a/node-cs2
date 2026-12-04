#!/usr/bin/env node
/*
 * One-time interactive Steam login. Answers Steam Guard (email or mobile app code)
 * on the terminal, then stores a refresh token so bots and agents can log in
 * headlessly for ~200 days without any 2FA:
 *
 *   npx node-cs2 login                       # saves .steam-tokens/<account>.refresh-token
 *   npx node-cs2 login --print-token >> .env # prints STEAM_REFRESH_TOKEN=... on stdout
 */
const path = require('path');
const readline = require('readline');
const { login, fileTokenStore, SteamAuthError, _internal } = require('../lib/auth.js');

const USAGE = `Usage: node-cs2 login [options]

Log in to Steam once, answering Steam Guard here, and save a refresh token
that node-cs2's login() uses for headless logins.

Options:
  --account <name>      Steam account name (default: $STEAM_ACCOUNT_NAME or prompt)
  --mafile <path>       Steam Desktop Authenticator .maFile (generates 2FA codes)
  --token-store <dir>   Where to save the token (default: $STEAM_TOKEN_STORE or .steam-tokens)
  --print-token         Also print STEAM_REFRESH_TOKEN=<token> on stdout
  -h, --help            Show this help

The password is read from $STEAM_PASSWORD or prompted without echo.
$STEAM_SHARED_SECRET is used for 2FA codes when set.`;

function parseArgs(argv) {
	const args = {};
	let i = 0;
	if (argv[0] && !argv[0].startsWith('-')) args.command = argv[i++];
	for (; i < argv.length; i++) {
		const flag = argv[i];
		const value = () => {
			if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} needs a value`);
			return argv[++i];
		};
		if (flag === '--account') args.account = value();
		else if (flag === '--mafile') args.maFile = value();
		else if (flag === '--token-store') args.tokenStore = value();
		else if (flag === '--print-token') args.printToken = true;
		else if (flag === '-h' || flag === '--help') args.help = true;
		else throw new Error(`Unknown option ${flag}`);
	}
	return args;
}

function createPrompter() {
	let rl = null;
	let muted = false;
	return {
		ask(question, hidden) {
			if (!rl) {
				rl = readline.createInterface({
					input: process.stdin,
					output: process.stderr,
					terminal: !!process.stdin.isTTY
				});
				rl._writeToOutput = (text) => {
					if (!muted) rl.output.write(text);
				};
			}
			return new Promise((resolve) => {
				rl.question(question, (answer) => {
					if (muted) process.stderr.write('\n');
					muted = false;
					resolve(answer);
				});
				// The question itself was already written; hide what the user types.
				muted = !!hidden && !!process.stdin.isTTY;
			});
		},
		close() {
			if (rl) rl.close();
		}
	};
}

async function main(argv = process.argv.slice(2), env = process.env) {
	let args;
	try {
		args = parseArgs(argv);
	} catch (error) {
		console.error(`${error.message}\n\n${USAGE}`);
		return 2;
	}
	if (args.help || !args.command) {
		console.error(USAGE);
		return args.help ? 0 : 2;
	}
	if (args.command !== 'login') {
		console.error(`Unknown command ${args.command}\n\n${USAGE}`);
		return 2;
	}

	let SteamUser;
	try {
		SteamUser = require('steam-user');
	} catch (error) {
		console.error('steam-user is not installed. Run: npm install steam-user');
		return 1;
	}

	const prompt = createPrompter();
	const steam = new SteamUser({ autoRelogin: false });
	steam.on('error', () => {}); // login() reports errors; keep late ones from crashing.
	let latestToken = null;
	steam.on('refreshToken', (token) => (latestToken = token));
	const tokenStore = args.tokenStore || env.STEAM_TOKEN_STORE || '.steam-tokens';
	try {
		const accountName =
			args.account || env.STEAM_ACCOUNT_NAME || env.STEAM_USERNAME || (await prompt.ask('Steam account name: '));
		const password = env.STEAM_PASSWORD || (await prompt.ask('Password: ', true));
		const result = await login(steam, {
			accountName,
			password,
			maFile: args.maFile,
			tokenStore,
			// Ignore $STEAM_REFRESH_TOKEN: the point of this command is to create a token.
			env: Object.assign({}, env, { STEAM_REFRESH_TOKEN: '' }),
			timeout: 5 * 60 * 1000,
			onSteamGuard: ({ type, domain, lastCodeWrong }) =>
				prompt.ask(
					(lastCodeWrong ? 'That code was rejected. ' : '') +
						(type === 'email'
							? `Steam Guard code sent to your email at ${domain}: `
							: 'Steam Guard code from the Steam mobile app: ')
				)
		});
		const key = _internal.storeKey(accountName);
		const token = latestToken || (await fileTokenStore(path.resolve(tokenStore)).get(key));
		console.error(`Logged in as ${result.steamID} (${result.method === 'password' ? 'new login' : 'existing token'}).`);
		for (const warning of result.warnings) console.error(`Warning: ${warning}`);
		if (result.tokenSaved || result.method === 'refreshToken') {
			console.error(
				`Refresh token ${result.tokenSaved ? 'saved to' : 'already stored in'} ${path.resolve(tokenStore, `${key}.refresh-token`)}`
			);
			console.error('Keep this directory out of version control. Use it with: login(user, { tokenStore })');
		}
		if (args.printToken) {
			if (!token) throw new SteamAuthError('LOGIN_FAILED', 'Steam did not issue a refresh token');
			process.stdout.write(`STEAM_REFRESH_TOKEN=${token}\n`);
		}
		return 0;
	} catch (error) {
		console.error(`Login failed${error.code ? ` [${error.code}]` : ''}: ${error.message}`);
		return 1;
	} finally {
		prompt.close();
		steam.logOff();
	}
}

module.exports = { main, parseArgs };

if (require.main === module) {
	main().then((code) => {
		// steam-user can hold sockets open briefly after logOff.
		setTimeout(() => process.exit(code), 100);
	});
}
