// The page as the owner sees it: off with what it would send, on with the plans, what Pi used, and the title bar.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Context, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	type TestServer,
} from "@earendil-works/pi-roam/v1/testing";
import { SessionUsage } from "../plugin/contract.ts";
import { DASHBOARD, DASHBOARD_URL, dashboardAnswer, PRIVATE } from "./dashboard-fakes.ts";
import { CLAUDE_URL, CODEX_URL, claudeAnswer, codexAnswer, fakeProviders, GO_URL, SECRETS } from "./fakes.ts";
import { signIn } from "./pi.ts";
import { watchReports } from "./reports.ts";

const ROOT = fileURLToPath(new URL("../plugin/", import.meta.url));
/** The details panel, built beside this plugin: its section is looked at when it is there. */
const DETAILS = fileURLToPath(new URL("../../details/plugin/", import.meta.url));

const RAIL = `document.querySelector("[data-coding-rail]")`;
/** The item's name is one for the whole Pi, as with Pi's own; in another language a word for what it is may follow. */
const LINK = `[...document.querySelectorAll("[data-coding-rail] a")].filter((one) => one.textContent.trim().startsWith("Usage"))`;
const SWITCH = `document.querySelector('[data-usage-page] [role="switch"]')`;
/** What of the page sticks out sideways of what shows it. */
const WIDER = `(() => {
	const page = document.querySelector("[data-usage-page]");
	const edge = page.getBoundingClientRect().right + 1;
	return [...page.querySelectorAll("*")].filter((one) => one.getBoundingClientRect().right > edge).map((one) => one.outerHTML.slice(0, 80));
})()`;

type Page = Awaited<ReturnType<typeof openPage>>;

/** Opens the coding app and presses Usage in its rail. */
async function fromRail(page: Page, narrow: boolean): Promise<void> {
	const { browser: b } = page;
	await page.open("/?app=pi.coding.app");
	if (narrow) {
		await b.wait(`document.querySelector("[data-coding-rail-open]") !== null`);
		await b.evaluate(`document.querySelector("[data-coding-rail-open]").click()`);
		await b.wait(`document.querySelector("[data-coding-drawer]") !== null`);
	}
	await b.wait(`${LINK}.length > 0`);
	assert.equal(await b.evaluate(`${LINK}.length`), 1, "listed once");
	await b.evaluate(`${LINK}[0].click()`);
	await b.wait(`${SWITCH} !== null`);
	if (narrow) await b.wait(`document.querySelector("[data-coding-drawer]") === null`);
}

for (const [name, viewport, colorScheme, acceptLanguage, words] of [
	[
		"en",
		DESKTOP,
		"light",
		"en",
		["Reset vouchers", "Full reset", "expires soon", "Not known: Grok", "last try failed"],
	],
	[
		"zh-hant",
		PHONE,
		"dark",
		"zh-TW,zh",
		["重置券", "完整重置（每週 + 5 小時）", "即將到期", "未取得資料：Grok", "最近一次抓取失敗"],
	],
] as const) {
	it(`shows the owner's dashboard once its address is entered (${name})`, { skip: BROWSER_SKIP }, async () => {
		const fake = fakeProviders({ [DASHBOARD_URL]: dashboardAnswer() });
		const page = await openPage({ plugins: [ROOT], as: owner, viewport, colorScheme }, context);
		try {
			const { browser: b } = page;
			const userAgent = await b.evaluate<string>("navigator.userAgent");
			await b.call("Emulation.setUserAgentOverride", { userAgent, acceptLanguage });
			await fromRail(page, viewport === PHONE);
			await b.wait(`document.querySelector("[data-usage-dashboard='none'] input") !== null`);
			assert.equal(await b.evaluate(`document.querySelector("[data-usage-vouchers], [data-usage-services]")`), null);
			const enter = async (address: string) => {
				await b.evaluate(`document.querySelector("[data-usage-dashboard] input").focus()`);
				await b.evaluate(`document.querySelector("[data-usage-dashboard] input").select()`);
				await b.call("Input.insertText", { text: address });
				await b.wait(`document.querySelector("[data-usage-dashboard-save]").disabled === false`);
				await b.evaluate(`document.querySelector("[data-usage-dashboard-save]").click()`);
			};
			await enter("http://usage.example.com");
			await b.wait(`document.querySelector("[data-usage-dashboard]").innerText.includes("#")`);
			assert.equal(fake.asked.length, 0);
			await enter(DASHBOARD);
			await b.wait(`document.querySelectorAll("[data-usage-service]").length === 7`);
			await b.wait(`document.querySelectorAll("[data-usage-voucher]").length === 2`);
			assert.equal(await b.evaluate(`document.querySelectorAll("[data-usage-voucher='soon']").length`), 1);
			const text = await b.evaluate<string>(`document.querySelector("[data-usage-page]").innerText`);
			for (const one of words) assert.ok(text.includes(one), `${one} in ${text}`);
			for (const secret of PRIVATE) assert.ok(!text.includes(secret));
			assert.deepEqual(await b.evaluate(WIDER), []);
			await settled();
			await b.screenshot(join(SHOTS, `usage-dashboard-${name}.png`));
			await b.evaluate(`document.querySelector("[data-usage-services]").scrollIntoView()`);
			await settled();
			await b.screenshot(join(SHOTS, `usage-dashboard-${name}-services.png`));
			await b.evaluate(`document.querySelector("[data-usage-dashboard]").scrollIntoView()`);
			await settled();
			await b.screenshot(join(SHOTS, `usage-dashboard-${name}-setting.png`));
			await b.evaluate(`document.querySelector("[data-usage-dashboard-remove]").click()`);
			await b.wait(`document.querySelector("[data-usage-vouchers], [data-usage-services]") === null`);
		} finally {
			await page.close(context);
			fake.restore();
		}
	});
}

for (const [name, viewport, colorScheme] of [
	["desktop-light", DESKTOP, "light"],
	["desktop-dark", DESKTOP, "dark"],
	["phone-light", PHONE, "light"],
	["phone-dark", PHONE, "dark"],
] as const) {
	it(
		`opens inside the coding app and shows the plans once the owner lets it (${name})`,
		{
			skip: BROWSER_SKIP,
		},
		async () => {
			const fake = fakeProviders({
				[CLAUDE_URL]: claudeAnswer(),
				[CODEX_URL]: codexAnswer(),
				[GO_URL]: new Response("no", { status: 500 }),
			});
			const page = await openPage(
				{ plugins: [ROOT], as: owner, viewport, colorScheme, allowWarnings: "the fake sign-ins" },
				context,
			);
			try {
				const { server: t, browser: b } = page;
				const claude = await signIn(t, page.as, "anthropic", "Claude Max", context);
				await signIn(t, page.as, "openai-codex", "OpenAI Codex", context);
				await signIn(t, page.as, "opencode-go", "OpenCode Go", context);
				await signIn(t, page.as, "xai", "xAI", context);
				await used(t, claude, context);

				await fromRail(page, viewport === PHONE);
				assert.equal(await b.evaluate(`${RAIL} !== null`), true, "the rail stays");
				await b.wait(`document.querySelector("[data-usage-spend] table") !== null`);
				assert.equal(await b.evaluate(`document.querySelector("[data-usage-figure]")`), null);
				assert.equal(fake.asked.length, 0);
				assert.deepEqual(await b.evaluate(WIDER), []);
				await settled();
				await b.screenshot(join(SHOTS, `usage-${name}-off.png`));

				await b.evaluate(`${SWITCH}.click()`);
				await b.wait(`document.querySelectorAll("[data-usage-plan]").length === 4`);
				await b.wait(`document.querySelector("[data-usage-figure]") !== null`);
				await b.wait(`document.activeElement === ${SWITCH}`);
				assert.match(
					await b.evaluate<string>(`document.querySelector("[data-usage-figure]").getAttribute("aria-label")`),
					/Claude, Weekly Opus, 97% used/,
				);
				const text = await b.evaluate<string>(`document.querySelector("[data-usage-page]").innerText`);
				for (const words of [
					"Weekly Opus",
					"97% used",
					"almost used up",
					"Resets in 2 h",
					"HTTP 500",
					"Doesn't report",
				])
					assert.ok(text.includes(words), `${words} in ${text}`);
				assert.ok(
					text.indexOf("97% used") < text.indexOf("Read plan limits"),
					"limits first, the switch after them",
				);
				assert.deepEqual(await b.evaluate(WIDER), []);
				await settled();
				await b.screenshot(join(SHOTS, `usage-${name}-on.png`));
				await b.evaluate(`document.querySelector("[data-usage-spend]").scrollIntoView()`);
				await b.screenshot(join(SHOTS, `usage-${name}-spend.png`));
				const html = await b.evaluate<string>(`document.documentElement.outerHTML`);
				for (const secret of SECRETS) assert.ok(!html.includes(secret));

				await b.evaluate("history.back()");
				await b.wait(`document.querySelector("[data-usage-page]") === null && ${RAIL} !== null`);

				// The address the page had as an app of its own.
				await page.open("/?app=tboydar.usage.usage");
				await b.wait(`document.querySelector("[data-usage-figure]") !== null`);
				await settled();
				await b.screenshot(join(SHOTS, `usage-${name}-old-address.png`));
			} finally {
				await page.close(context);
				fake.restore();
			}
		},
	);
}

it("keeps a link under Search where the rail lists no things", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
	try {
		const { browser: b } = page;
		await page.open("/?app=pi.coding.app");
		await b.wait(`${LINK}.length === 1`);
		assert.equal(await b.evaluate(`document.querySelector("[data-usage-rail-link]")`), null);
		// The rail's things switch goes round: content, all, none.
		for (let press = 0; press < 3; press++) {
			if (await b.evaluate(`document.querySelector("[data-usage-rail-link]") !== null`)) break;
			await b.evaluate(`document.querySelector("[data-coding-things-switch]").click()`);
			await settled();
		}
		await b.wait(`document.querySelector("[data-usage-rail-link]") !== null`);
		await b.evaluate(`document.querySelector("[data-usage-rail-link]").click()`);
		await b.wait(`${SWITCH} !== null`);
		await b.wait(`document.querySelector('[data-usage-rail-link][aria-current="page"]') !== null`);
		assert.equal(await b.evaluate(`${LINK}.length`), 1);
		await settled();
		await b.screenshot(join(SHOTS, "usage-rail-link.png"));
	} finally {
		await page.close(context);
	}
});

const NO_DETAILS = !existsSync(join(DETAILS, "plugin.json"));
for (const [name, viewport, colorScheme] of [
	["desktop-light", DESKTOP, "light"],
	["desktop-dark", DESKTOP, "dark"],
	["narrow-light", { ...DESKTOP, width: 1080 }, "light"],
	["phone-dark", PHONE, "dark"],
] as const)
	it(`opens beside the chat from a session (${name})`, { skip: BROWSER_SKIP }, async () => {
		const fake = fakeProviders({ [CLAUDE_URL]: claudeAnswer(), [CODEX_URL]: codexAnswer() });
		// Both folders are called "plugin", and a test server names a plugin by its folder: a copy under another name, in
		// here so it finds the same packages.
		const copies = await mkdtemp(fileURLToPath(new URL("../.look-", import.meta.url)));
		if (!NO_DETAILS) await cp(DETAILS, join(copies, "details"), { recursive: true });
		const page = await openPage(
			{
				plugins: [ROOT, ...(NO_DETAILS ? [] : [join(copies, "details")])],
				as: owner,
				viewport,
				colorScheme,
				allowWarnings: "the fake sign-ins",
			},
			context,
		);
		try {
			const { server: t, browser: b } = page;
			const claude = await signIn(t, page.as, "anthropic", "Claude Max", context);
			const codex = await signIn(t, page.as, "openai-codex", "OpenAI Codex", context);
			await used(t, claude, context);
			const by = { kind: "person", person: page.as.person } as const;
			const model = { provider: codex as never, model: ids.model("gpt-6.1-sol"), thinking: "off" } as const;
			const { pi, session } = await t.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const made = await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: pi, name: "Look", input: { model }, by },
					ctx,
				);
				return { pi, session: made.workspace };
			}, context);
			await fromRail(page, viewport === PHONE);
			await b.evaluate(`${SWITCH}.click()`);
			await b.wait(`document.querySelector("[data-usage-figure]") !== null`);
			await page.open(`/w/${pi}/${session}`);
			await b.wait(`document.querySelector("[data-usage-figure]") !== null`);
			if (!NO_DETAILS) {
				await b.wait(`document.querySelector("[data-details-toggle], [data-usage-details]") !== null`);
				await b.evaluate(
					`document.querySelector("[data-usage-details]") ?? document.querySelector("[data-details-toggle]").click()`,
				);
				await b.wait(`document.querySelectorAll("[data-usage-details] li").length === 2`);
				assert.match(
					await b.evaluate<string>(`document.querySelector("[data-usage-details] li").innerText`),
					/Codex\s+Weekly\s+50%/,
					"the session's own plan first",
				);
				await settled();
				await b.screenshot(join(SHOTS, `usage-details-${name}.png`));
				await b.evaluate(`document.querySelector("[data-usage-details] a").click()`);
				await opened(b, session);
				await page.open(`/w/${pi}/${session}`);
				await b.wait(`document.querySelector("[data-usage-figure]") !== null`);
			}
			await settled();
			await b.evaluate(`document.querySelector("[data-usage-figure]").click()`);
			await opened(b, session);
			assert.deepEqual(await b.evaluate(WIDER), []);
			await settled();
			await b.screenshot(join(SHOTS, `usage-beside-${name}.png`));
			await b.evaluate("history.back()");
			await b.wait(`!location.pathname.includes("~side")`);
			assert.ok((await b.evaluate<string>("location.pathname")).includes(session), "Back stays in the session");
		} finally {
			await page.close(context);
			await rm(copies, { recursive: true, force: true });
			fake.restore();
		}
	});

/** Stands in for the details panel when it is not built beside this plugin: same registry, its own reader. */
const FIXTURE_DETAILS = fileURLToPath(new URL("./fixtures/details/", import.meta.url));

/** The host prints a wait that outlives five seconds; leave room for it, then a little more to see whether it repeats. */
function waited(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

it(
	"adds no details section without local.details, and reports no undeclared registry",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
		const watch = await watchReports(page.browser);
		try {
			await page.open("/?app=pi.coding.app");
			await waited(8000);
			await watch.done();
			const undeclared = watch.reports.filter((report) => report.kind === "registry_undeclared");
			assert.deepEqual(undeclared, [], "nothing contributed to a registry no one serves");
			const unbound = watch.reports.filter((report) => report.kind === "unbound_long");
			assert.equal(unbound.length, 1, JSON.stringify(watch.reports));
			assert.equal(unbound[0]?.waitingFor, "registry local.details.sections");
		} finally {
			await watch.done();
			await page.close(context);
		}
	},
);

it("adds its limits section once when local.details serves the registry", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT, FIXTURE_DETAILS], as: owner, viewport: DESKTOP }, context);
	const watch = await watchReports(page.browser);
	try {
		await page.open("/?app=pi.coding.app");
		await page.browser.wait(`Array.isArray(globalThis.__detailsProbe) && globalThis.__detailsProbe.length > 0`);
		await waited(6500);
		await watch.done();
		assert.deepEqual(await page.browser.evaluate("globalThis.__detailsProbe"), ["tboydar.usage.limits"]);
		const problems = watch.reports.filter(
			(report) => report.kind === "registry_undeclared" || report.kind === "unbound_long",
		);
		assert.deepEqual(problems, [], "the section is served, so nothing waits or is undeclared");
	} finally {
		await watch.done();
		await page.close(context);
	}
});

/** The page is open in session `session`'s own area. */
async function opened(b: Page["browser"], session: string): Promise<void> {
	await b.wait(`document.querySelector("[data-usage-plan]")?.checkVisibility() === true`);
	const path = await b.evaluate<string>("location.pathname");
	assert.ok(path.includes(session) && path.includes("~side/tboydar.usage.page"), path);
}

/** Lets drawers, popovers and the title bar finish moving before a picture. */
function settled(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 500));
}

/** A conversation's ledger as its session's worker reports it: a starting point, then what it used. */
async function used(t: TestServer, provider: string, ctx: Context): Promise<void> {
	const none = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
	const ledger = [
		{
			key: `${provider}/claude-opus-4-6`,
			input: 5200,
			output: 18_400,
			cacheRead: 1_250_000,
			cacheWrite: 88_000,
			cost: 1.94,
		},
		{ key: `${provider}/claude-haiku-4-5`, input: 900, output: 210, cacheRead: 0, cacheWrite: 0, cost: 0.002 },
		{ key: "/generate_images", ...none, cost: 0.04 },
	];
	await t.host.root(
		async (root) => {
			const usage = await root.get(SessionUsage, {});
			await usage.report({ conversation: "1", ledger: [] }, root);
			await usage.report({ conversation: "1", ledger }, root);
		},
		ctx,
		{ principal: { kind: "worker", session: ids.session("s1") } },
	);
}
