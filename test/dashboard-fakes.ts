// A made-up dashboard, shaped as `/api/usage` answers. The host names and error texts in it must reach nobody.
export const DASHBOARD = "https://usage.example.com";
export const DASHBOARD_URL = `${DASHBOARD}/api/usage`;
export const PRIVATE = ["MARKER-host.local", "MARKER-error"];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

type Row = Record<string, unknown>;

function model(name: string, display: string, data: Row, more: Row = {}) {
	return {
		name,
		display,
		color: "#888888",
		priority: 1,
		host: "MARKER-host.local",
		updatedAt: iso(-10 * MINUTE),
		lastAttemptAt: iso(-10 * MINUTE),
		ok: true,
		fetchError: null,
		data: JSON.stringify(data),
		...more,
	};
}

export function dashboardAnswer() {
	return {
		models: [
			model("claude-max", "Claude Max", {
				plan: "Max",
				rows: [{ label: "7 天", pct: 12, detail: "12% 已用", reset_minutes: 3000, window: "weekly" }],
			}),
			model("codex", "Codex Pro", {
				plan: "ChatGPT",
				rows: [{ label: "每週", pct: 96, detail: "96% 已用", reset_minutes: 600, reset_label: "soon" }],
				reset_credits: {
					available_count: 2,
					credits: [
						{ title: "Full reset (Weekly + 5 hr)", status: "available", expires_at: iso(30 * HOUR) },
						{ title: "Weekly reset", status: "available", expires_at: iso(20 * 24 * HOUR) },
						{ title: "Weekly reset", status: "redeemed", expires_at: iso(40 * HOUR) },
						{ title: "Weekly reset", status: "available", expires_at: iso(-HOUR) },
					],
				},
			}),
			model("zai", "Z.ai (GLM)", {
				plan: "Max",
				rows: [{ label: "5h Credit", pct: 13, detail: "650 / 5000", reset_minutes: 53 }],
				reset_credits: { available_count: 0, credits: [] },
			}),
			model("grok", "Grok", {
				plan: "SuperGrok",
				rows: [
					{ label: "每週", pct: 35, detail: "35% 已用", reset_minutes: null, reset_label: "Monday at 8:00 AM" },
				],
			}),
			model(
				"kimi",
				"Kimi",
				{ rows: [{ label: "短期額度", pct: 4, reset_minutes: 0, reset_label: "2h 5min后重置" }] },
				{ ok: false, fetchError: "MARKER-error", updatedAt: iso(-26 * HOUR) },
			),
			model("copilot", "Copilot", {
				rows: [{ label: "Premium", pct: 12, detail: "120 / 1000", reset_minutes: 10080, reset_day: "2099/01/01" }],
			}),
			model("cursor", "Cursor", { plan: "Ultra", rows: [], notes: ["made up"] }),
		],
		retired: [model("gone", "Gone", { rows: [] })],
		updatedAt: iso(0),
	};
}
