import CS2 = require('../..');
import SteamUser = require('steam-user');
const cs = new CS2(new SteamUser());
const inspection: Promise<CS2.ItemInfo> = cs.inspectItem('M1A2D3');
const patch: Promise<string[]> = cs.applyPatch('1', '2');
const chain: Promise<string[]> = cs.applyKeychain('1', '2');
const crate: Promise<string[]> = cs.openCrate('1', '2');
const reward: Promise<string[]> = cs.redeemMissionReward(1, 2, 3, 4);
const schedule: Promise<CS2.RecurringMissionSchema> = cs.requestRecurringMissionSchedule();
cs.requestPlayersProfile('76561198000000001', (profile) => {
	if (!(profile instanceof Error)) {
		const rank: number | null | undefined = profile.ranking?.rank_id;
	}
});
cs.on('accountData', (data) => {
	const account: number | null = data.account_id;
});
cs.on('matchList', (matches, data) => {
	const same: typeof matches = data.matches;
});
cs.on('connectionStatus', (status, data) => {
	const position: number | null = data.queue_position;
});
cs.requestRecurringMissionSchedule((error, schema) => {
	const typed: CS2.RecurringMissionSchema | undefined = schema;
});
const error = new CS2.RequestError('TIMEOUT', 'Timed out', true);
const uncertain: boolean = error.uncertain;
cs.cancelPendingRequests();
cs.dispose();
// @ts-expect-error Item IDs must not lose precision through number coercion.
cs.applyPatch(9007199254740993, '2');
const loggedOn: Promise<CS2.LoginResult> = CS2.login(new SteamUser(), {
	sharedSecret: 'c2VjcmV0',
	tokenStore: '.steam-tokens',
	onSteamGuard: async ({ type, domain }) => (type === 'email' ? `code-for-${domain}` : '12345')
});
loggedOn.catch((err: unknown) => {
	if (err instanceof CS2.SteamAuthError) {
		const code: CS2.SteamAuthErrorCode = err.code;
		const retry: boolean = err.retryable;
	}
});
import auth = require('../../auth');
const store: auth.TokenStore = auth.fileTokenStore('.steam-tokens');
const viaSubpath: Promise<auth.LoginResult> = auth.login(new SteamUser(), { tokenStore: store, env: false });
