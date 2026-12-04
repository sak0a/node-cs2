import { defineConfig } from 'vitepress';
import llmstxt, { copyOrDownloadAsMarkdownButtons } from 'vitepress-plugin-llms';
import { groupIconMdPlugin, groupIconVitePlugin } from 'vitepress-plugin-group-icons';

const repo = 'https://github.com/sak0a/node-cs2';
const inspectLib = 'https://github.com/sak0a/cs2-inspect-lib';
const inspectLibDocs = 'https://sak0a.github.io/cs2-inspect-lib/';
const sponsor = 'https://github.com/sponsors/sak0a';
const paypal = 'https://www.paypal.com/paypalme/sakoacom';

const heart =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 21.35 10.55 20C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z"/></svg>';

export default defineConfig({
	title: 'node-cs2',
	description: 'Node.js client for the Counter-Strike 2 Game Coordinator, built on steam-user.',
	base: '/node-cs2/',
	cleanUrls: false,
	lastUpdated: true,
	vite: {
		plugins: [
			groupIconVitePlugin(),
			llmstxt({
				description:
					'CommonJS Node.js library for the Counter-Strike 2 Game Coordinator (GC), used on top of steam-user: item inspection, inventory and storage units, item customization, match data, profiles, XP shop, missions and headless Steam login with automatic Steam Guard codes.',
				details: [
					'- Package: `node-cs2` on npm. Node.js 14+ runtime; peer dependency `steam-user` >= 4.2.0 (>= 4.28 for refresh-token login).',
					"- Entry points: `require('node-cs2')` (the `NodeCS2` class, also `NodeCS2.login`) and `require('node-cs2/auth')` (login helpers only). CLI: `node-cs2 login`.",
					'- Connection: log in with `NodeCS2.login(user)`, call `user.gamesPlayed([730])`, wait for the `connectedToGC` event. The GC hello is sent automatically.',
					'- Requests return Promises (or take callbacks) and fail with `NodeCS2.RequestError` (`code`, `uncertain`). Never retry a mutation automatically.',
					`- Inspect-link encoding/decoding without Steam: [cs2-inspect-lib](${inspectLib}).`
				].join('\n')
			})
		]
	},
	markdown: {
		config(md) {
			md.use(copyOrDownloadAsMarkdownButtons);
			md.use(groupIconMdPlugin);
		}
	},
	themeConfig: {
		siteTitle: 'node-cs2',
		nav: [
			{ text: 'Guide', link: '/guide/getting-started' },
			{ text: 'API', link: '/api' },
			{ text: 'Protocol', link: '/guide/protocol' },
			{
				text: 'More',
				items: [
					{ text: 'cs2-inspect-lib (inspect links)', link: inspectLibDocs },
					{ text: 'Changelog', link: `${repo}/blob/master/CHANGELOG.md` },
					{ text: 'llms.txt (for AI tools)', link: 'https://sak0a.github.io/node-cs2/llms.txt' },
					{ text: 'Sponsor on GitHub', link: sponsor },
					{ text: 'Donate via PayPal', link: paypal }
				]
			}
		],
		sidebar: [
			{
				text: 'Start here',
				items: [
					{ text: 'Getting started', link: '/guide/getting-started' },
					{ text: 'Steam login & Steam Guard', link: '/guide/steam-login' },
					{ text: 'Inspecting items', link: '/guide/inspecting-items' }
				]
			},
			{
				text: 'Guides',
				items: [
					{ text: 'Inventory & item operations', link: '/guide/inventory' },
					{ text: 'Matches & profiles', link: '/guide/matches-and-profiles' },
					{ text: 'XP shop, missions & Premier', link: '/guide/xp-shop-and-missions' },
					{ text: 'Events, errors & timeouts', link: '/guide/events-and-errors' }
				]
			},
			{
				text: 'Reference',
				items: [
					{ text: 'API reference', link: '/api' },
					{ text: 'Protocol & feature support', link: '/guide/protocol' },
					{ text: 'Migrating from globaloffensive', link: '/guide/migration' }
				]
			},
			{
				text: 'Project',
				items: [
					{ text: 'cs2-inspect-lib', link: inspectLibDocs },
					{ text: 'Changelog', link: `${repo}/blob/master/CHANGELOG.md` },
					{ text: 'Sponsor ♥', link: sponsor },
					{ text: 'PayPal', link: paypal }
				]
			}
		],
		search: { provider: 'local' },
		socialLinks: [
			{ icon: 'github', link: repo },
			{ icon: { svg: heart }, link: sponsor, ariaLabel: 'Sponsor on GitHub' }
		],
		editLink: { pattern: `${repo}/edit/master/docs/:path` },
		outline: [2, 3],
		footer: {
			message: `Released under the MIT License. Forked from DoctorMcKay's <a href="https://github.com/DoctorMcKay/node-globaloffensive">globaloffensive</a>. <a href="${sponsor}">Sponsor</a> or <a href="${paypal}">donate via PayPal</a>.`,
			copyright: 'node-cs2 · Community tooling for Counter-Strike 2'
		}
	}
});
