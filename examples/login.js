/*
 * Local smoke test for NodeCS2.login(): logs in, connects to the CS2 Game
 * Coordinator, reads your own profile (read-only), and logs off.
 *
 *   cp examples/.env.example examples/.env   # then fill in examples/.env
 *   node --env-file=examples/.env examples/login.js
 *
 * Run it twice: the first run logs in with the password (+ 2FA) and saves a
 * refresh token; the second should report "method: refreshToken".
 * Credentials only come from the environment; nothing is printed except IDs.
 */
const SteamUser = require('steam-user');
const NodeCS2 = require('..');

const user = new SteamUser();
const cs2 = new NodeCS2(user);
user.on('error', () => {}); // login() reports login errors itself.

function finish(code) {
	cs2.dispose();
	user.logOff();
	setTimeout(() => process.exit(code), 500);
}

async function main() {
	const started = Date.now();
	const result = await NodeCS2.login(user, {
		// Interactive fallback for email Steam Guard when running locally.
		onSteamGuard: process.stdin.isTTY ? askCode : undefined
	});
	console.log(`Logged in: steamID ${result.steamID}, method: ${result.method}, token saved: ${result.tokenSaved}`);
	for (const warning of result.warnings) console.log(`Warning: ${warning}`);

	const connected = new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('No Game Coordinator session within 60 s')), 60000);
		cs2.once('connectedToGC', () => {
			clearTimeout(timer);
			resolve();
		});
	});
	user.gamesPlayed([730]);
	await connected;
	console.log(`Connected to the CS2 Game Coordinator after ${Date.now() - started} ms`);

	const profile = await cs2.requestPlayersProfile(user.steamID);
	console.log(`Profile read OK (account_id ${profile.account_id}, level ${profile.player_level})`);
}

function askCode({ type, domain, lastCodeWrong }) {
	const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
	const where = type === 'email' ? `sent to your email at ${domain}` : 'from the Steam mobile app';
	return new Promise((resolve) =>
		rl.question(`${lastCodeWrong ? 'Code rejected. ' : ''}Steam Guard code ${where}: `, (code) => {
			rl.close();
			resolve(code.trim());
		})
	);
}

main().then(
	() => finish(0),
	(error) => {
		console.error(`Failed${error.code ? ` [${error.code}]` : ''}: ${error.message}`);
		finish(1);
	}
);
