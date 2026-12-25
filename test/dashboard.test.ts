// The dashboard's answer read, and how gently it is asked, without a server.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import type { DashboardReading } from "../plugin/contract.ts";
import { dashboardAddress, dashboardServices, voucherRows } from "../plugin/dashboard.ts";
import { DashboardReader } from "../plugin/dashboard-reader.ts";
import { POLL_MS, REFRESH_GAP_MS } from "../plugin/limits-reader.ts";
import { zhHant } from "../plugin/messages-zh-hant.ts";
import { DASHBOARD, DASHBOARD_URL, dashboardAnswer, PRIVATE } from "./dashboard-fakes.ts";
import { fakeProviders } from "./fakes.ts";

let fake: ReturnType<typeof fakeProviders> | undefined;
afterEach(() => fake?.restore());

const MINUTE = 60_000;

it("keeps an https address only, without what this plugin adds itself", () => {
	for (const [typed, kept] of [
		["", ""],
		["  ", ""],
		[" https://usage.example.com/ ", DASHBOARD],
		["https://usage.example.com/api/usage", DASHBOARD],
		["https://example.com/team/usage/", "https://example.com/team/usage"],
		["https://example.com:8443", "https://example.com:8443"],
		["http://usage.example.com", undefined],
		["usage.example.com", undefined],
		["https://me:secret@usage.example.com", undefined],
		["https://usage.example.com/?key=1", undefined],
		["https://usage.example.com/#top", undefined],
		["file:///etc/passwd", undefined],
	] as const)
		assert.equal(dashboardAddress(typed), kept, typed);
});

it("reads each service's limits, their reset counted from the answer", () => {
	const now = Date.now();
	const services = dashboardServices(dashboardAnswer(), now)!;
	assert.deepEqual(
		services.map(({ id }) => id),
		["claude-max", "codex", "zai", "grok", "kimi", "copilot", "cursor"],
		"the retired are left out",
	);
	const by = (id: string) => services.find((one) => one.id === id)!;
	const [week] = by("claude-max").limits;
	assert.deepEqual([week!.label, week!.usedPercent, week!.detail], ["7 天", 12, undefined]);
	assert.ok(Math.abs(week!.resetsAt! - (now + 3000 * MINUTE)) <= MINUTE);
	assert.equal(by("zai").limits[0]!.detail, "650 / 5000", "what says more than the percent stays");
	assert.deepEqual(by("grok").limits[0], { label: "每週", usedPercent: 35, resetText: "Monday at 8:00 AM" });
	assert.deepEqual(by("kimi").limits[0], { label: "短期額度", usedPercent: 4 }, "an old reading's words are left out");
	assert.deepEqual(
		by("copilot").limits[0],
		{ label: "Premium", usedPercent: 12, detail: "120 / 1000", resetText: "2099/01/01" },
		"no time of day where only a day is known",
	);
	assert.deepEqual([by("kimi").failing, by("codex").failing], [true, false]);
	assert.deepEqual(by("cursor").limits, []);
	for (const secret of PRIVATE) assert.ok(!JSON.stringify(services).includes(secret));
});

it("tells vouchers left from none and from not known, the first to expire first", () => {
	const now = Date.now();
	const services = dashboardServices(dashboardAnswer(), now)!;
	const of = (id: string) => services.find((one) => one.id === id)!.vouchers;
	assert.equal(of("codex")!.count, 2, "neither the redeemed nor the expired one");
	assert.deepEqual(of("zai"), { known: true, count: 0, items: [] });
	assert.deepEqual(of("grok"), { known: false, count: 0, items: [] });
	assert.equal(of("claude-max"), undefined);
	assert.deepEqual(
		voucherRows(services, now).map(({ voucher }) => voucher.title),
		["Full reset (Weekly + 5 hr)", "Weekly reset"],
	);
	assert.equal(voucherRows(services, now + 31 * 60 * MINUTE).length, 1, "one expired since the reading");

	const counted = dashboardServices(
		{ models: [{ name: "zai", data: { reset_credits: { available_count: 3 } } }] },
		now,
	)!;
	assert.deepEqual(
		voucherRows(counted, now).map(({ more }) => more),
		[3],
		"a count without a list",
	);
});

it("makes up nothing of an answer that is no dashboard's, or an odd one", () => {
	for (const body of [null, "x", 3, [], {}, { models: {} }]) assert.equal(dashboardServices(body, 0), undefined);
	assert.deepEqual(dashboardServices({ models: [null, 1, {}, { name: 5 }, { name: "" }] }, 0), []);
	const [odd] = dashboardServices(
		{
			models: [
				{
					name: "codex",
					updatedAt: "yesterday",
					data: {
						rows: [
							null,
							{ label: "a" },
							{ label: "b", pct: "40" },
							{ label: "c", pct: -1 },
							{ label: "d", pct: 140 },
						],
						reset_credits: { available_count: -1 },
					},
				},
			],
		},
		0,
	)!;
	assert.deepEqual(odd, {
		id: "codex",
		name: "codex",
		limits: [{ label: "d", usedPercent: 100 }],
		vouchers: { known: false, count: 0, items: [] },
		failing: false,
	});
	assert.deepEqual(dashboardServices({ models: [{ name: "x", data: "{broken" }] }, 0)![0]!.limits, []);
});

it("asks without a token, at most once per interval, and starts anew at another address", async () => {
	fake = fakeProviders({ [DASHBOARD_URL]: dashboardAnswer(), "https://other.example.com/api/usage": { models: [] } });
	let now = Date.now();
	let shown: DashboardReading = { services: [] };
	const reader = new DashboardReader(
		(next) => {
			shown = next;
		},
		() => now,
	);
	await reader.read("", true);
	assert.equal(fake.asked.length, 0, "no address, no request");
	await Promise.all([reader.read(DASHBOARD, false), reader.read(DASHBOARD, true)]);
	assert.equal(fake.asked.length, 1);
	const [{ headers, redirect }] = fake.asked as [(typeof fake.asked)[number]];
	assert.deepEqual([...headers.keys()].sort(), ["accept", "user-agent"]);
	assert.equal(redirect, "error");
	assert.equal(shown.services.length, 7);
	await reader.read(DASHBOARD, true);
	assert.equal(fake.asked.length, 1, "a refresh right after");
	now += REFRESH_GAP_MS;
	await reader.read(DASHBOARD, false);
	assert.equal(fake.asked.length, 1, "not due");
	await reader.read(DASHBOARD, true);
	assert.equal(fake.asked.length, 2);
	await reader.read("https://other.example.com", false);
	assert.deepEqual([fake.asked.length, shown.services], [3, []]);
	await reader.read("", false);
	assert.deepEqual(shown, { services: [] });
});

it("keeps the last reading after a failure, says why, and waits longer", async () => {
	fake = fakeProviders({ [DASHBOARD_URL]: dashboardAnswer() });
	let now = Date.now();
	let shown: DashboardReading = { services: [] };
	const reader = new DashboardReader(
		(next) => {
			shown = next;
		},
		() => now,
	);
	const answers = async (answer: unknown, wait: number) => {
		fake!.answers[DASHBOARD_URL] = answer;
		now += wait;
		await reader.read(DASHBOARD, false);
		return shown.problem;
	};
	await reader.read(DASHBOARD, false);
	const { readAt } = shown;
	assert.equal(await answers(new Error("MARKER-error"), POLL_MS), "unreachable");
	assert.deepEqual([shown.readAt, shown.services.length], [readAt, 7]);
	const asked = fake.asked.length;
	await answers(dashboardAnswer(), POLL_MS);
	assert.equal(fake.asked.length, asked, "waits longer after a failure");
	assert.equal(await answers(new Response("MARKER-error", { status: 500 }), POLL_MS), "failed");
	assert.equal(shown.status, 500);
	assert.equal(await answers(new Response("<html>"), 60 * MINUTE), "unreadable");
	assert.equal(
		await answers(new Response("", { status: 429, headers: { "retry-after": "7200" } }), 60 * MINUTE),
		"rateLimited",
	);
	const held = fake.asked.length;
	now += 60 * MINUTE;
	await reader.read(DASHBOARD, true);
	assert.equal(fake.asked.length, held, "as long as it was told to wait, a refresh too");
	assert.equal(await answers(dashboardAnswer(), 61 * MINUTE), undefined);
	assert.ok(!JSON.stringify(shown).includes("MARKER"));
});

it("names the known vouchers in Traditional Chinese, and leaves the others as they came", () => {
	for (const [title, shown] of [
		["Full reset (Weekly + 5 hr)", "完整重置（每週 + 5 小時）"],
		["Full reset", "完整重置"],
		["Weekly reset", "每週重置"],
		["5h reset", "5 小時重置"],
		["Birthday gift", "Birthday gift"],
		["", "重置券"],
	] as const)
		assert.equal(zhHant.voucherTitle(title), shown);
});
