// What a usage dashboard's `/api/usage` answers, read into what the page and the agents show. The dashboard is anyone's
// own (README, "Dashboard JSON"), so everything is checked: what isn't plainly a percent, a count or a time is left out,
// never guessed. Its host names and error texts are left behind here.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { DashboardService, ServiceLimit, Voucher, Vouchers } from "./contract.ts";

const SERVICES_MAX = 60;
const LIMITS_MAX = 20;
const VOUCHERS_MAX = 50;
const MINUTE_MS = 60_000;

/** The services known to have reset vouchers: one that says nothing of them is unknown, not without. */
const HAVE_VOUCHERS: ReadonlySet<string> = new Set(["codex", "grok", "zai"]);

/**
 * The dashboard's address as kept: https, with no sign-in, query or fragment, and without the path this plugin adds.
 * `""` for none, `undefined` for what is no such address.
 */
export function dashboardAddress(text: string): string | undefined {
	const typed = text.trim();
	if (typed === "") return "";
	if (!URL.canParse(typed)) return undefined;
	const url = new URL(typed);
	if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return undefined;
	if (url.search !== "" || url.hash !== "") return undefined;
	return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/api\/usage$/, "")}`;
}

/** Where the dashboard at `address` is read. */
export function usageUrl(address: string): string {
	return `${address}/api/usage`;
}

/** The services of an answer that came at `now`; `undefined` when it is no dashboard's. */
export function dashboardServices(body: unknown, now: number): DashboardService[] | undefined {
	const { models } = record(body);
	if (!Array.isArray(models)) return undefined;
	const services = new Map<string, DashboardService>();
	for (const model of models.slice(0, SERVICES_MAX)) {
		const service = serviceOf(record(model), now);
		if (service !== undefined && !services.has(service.id)) services.set(service.id, service);
	}
	return [...services.values()];
}

function serviceOf(model: Record<string, unknown>, now: number): DashboardService | undefined {
	const id = line(model.name, 60);
	if (id === undefined) return undefined;
	const data = dataOf(model.data);
	const plan = line(data.plan, 80);
	const updatedAt = isoTime(model.updatedAt);
	const vouchers = vouchersOf(data.reset_credits, now) ?? (HAVE_VOUCHERS.has(id) ? UNKNOWN : undefined);
	const failing = model.ok === false;
	return {
		id,
		name: line(model.display, 80) ?? id,
		...(plan === undefined ? {} : { plan }),
		limits: limitsOf(data.rows, failing, now),
		...(vouchers === undefined ? {} : { vouchers }),
		...(updatedAt === undefined ? {} : { updatedAt }),
		failing,
	};
}

function limitsOf(rows: unknown, failing: boolean, now: number): ServiceLimit[] {
	if (!Array.isArray(rows)) return [];
	return rows.slice(0, LIMITS_MAX).flatMap((entry) => {
		const row = record(entry);
		const label = line(row.label, 60);
		if (label === undefined) return [];
		const percent = row.pct;
		const usedPercent =
			typeof percent === "number" && Number.isFinite(percent) && percent >= 0 ? Math.min(percent, 100) : undefined;
		// "9% used" says the percent again; "120 / 1000" says more.
		const said = line(row.detail, 80);
		const detail = said === undefined || /^\d+(\.\d+)?\s*%\s*(已用|used)?$/i.test(said) ? undefined : said;
		if (usedPercent === undefined && detail === undefined) return [];
		// Minutes left as the dashboard answered. 0 is one long past, or none known.
		const minutes = row.reset_minutes;
		// Where the provider named only a day, the minutes would make up a time of day.
		const day = calendarDay(row.reset_day, now);
		const resetsAt =
			row.reset_day === undefined && typeof minutes === "number" && minutes > 0
				? time(Math.round((now + minutes * MINUTE_MS) / MINUTE_MS) * MINUTE_MS)
				: undefined;
		// Words copied from the provider's page. Of an old reading they may count from a time long past.
		const words = day ?? (failing || typeof minutes === "number" ? undefined : line(row.reset_label, 80));
		return [
			{
				label,
				...(usedPercent === undefined ? {} : { usedPercent }),
				...(detail === undefined ? {} : { detail }),
				...(resetsAt === undefined ? {} : { resetsAt }),
				...(words === undefined ? {} : { resetText: words }),
			},
		];
	});
}

/** "2027/01/01" as it came, unless that day is over everywhere. */
function calendarDay(value: unknown, now: number): string | undefined {
	const [day, year, month, date] = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(typeof value === "string" ? value : "") ?? [];
	return day !== undefined && Date.UTC(Number(year), Number(month) - 1, Number(date) + 2) > now ? day : undefined;
}

const UNKNOWN: Vouchers = { known: false, count: 0, items: [] };

/** The vouchers still to be had; `undefined` when the service says nothing of any. */
function vouchersOf(value: unknown, now: number): Vouchers | undefined {
	const credits = record(value);
	const count = credits.available_count;
	if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return undefined;
	const listed = Array.isArray(credits.credits) ? credits.credits.slice(0, VOUCHERS_MAX) : [];
	if (listed.length === 0) return { known: true, count, items: [] };
	const items = listed.flatMap((entry): Voucher[] => {
		const credit = record(entry);
		if (credit.status !== "available") return [];
		const expiresAt = isoTime(credit.expires_at);
		if (expiresAt !== undefined && expiresAt <= now) return [];
		return [{ title: line(credit.title, 80) ?? "", ...(expiresAt === undefined ? {} : { expiresAt }) }];
	});
	// The list says which are still good; the count alone may include used ones.
	return { known: true, count: items.length, items };
}

/** One voucher with its service, or `more` of a service's that no list names. */
export type VoucherRow = { readonly service: DashboardService; readonly voucher: Voucher; readonly more: number };

/** Every voucher still good at `now`, the first to expire first, those of unknown expiry last. */
export function voucherRows(services: readonly DashboardService[], now: number): VoucherRow[] {
	return services
		.flatMap((service) => {
			const { count, items } = service.vouchers ?? UNKNOWN;
			const rows = items
				.filter(({ expiresAt }) => expiresAt === undefined || expiresAt > now)
				.map((voucher): VoucherRow => ({ service, voucher, more: 0 }));
			const more = count - items.length;
			return more > 0 ? [...rows, { service, voucher: { title: "" }, more }] : rows;
		})
		.sort((a, b) => (a.voucher.expiresAt ?? Infinity) - (b.voucher.expiresAt ?? Infinity) || 0);
}

/** A row's `data`: JSON in a string, as the dashboard's page reads it, or the object itself. */
function dataOf(value: unknown): Record<string, unknown> {
	if (typeof value !== "string") return record(value);
	try {
		return record(JSON.parse(value));
	} catch {
		return {};
	}
}

function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

/** One line of text of at most `max` characters. */
function line(value: unknown, max: number): string | undefined {
	if (typeof value !== "string") return undefined;
	const text = value.replace(/\s+/g, " ").trim();
	return text === "" || text.length > max ? undefined : text;
}

function isoTime(value: unknown): EpochMs | undefined {
	return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) ? time(Date.parse(value)) : undefined;
}

function time(ms: number): EpochMs | undefined {
	return ms > 0 && ms <= 8_640_000_000_000_000 ? (Math.round(ms) as EpochMs) : undefined;
}
