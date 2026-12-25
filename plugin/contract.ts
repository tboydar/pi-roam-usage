// The plugin's declarations, imported by every facet. No token, account id or provider answer has a place in any of
// them: a reading is percents and times, a failure one of a fixed set of reasons.

import {
	arr,
	bool,
	EpochMs,
	int,
	listOf,
	method,
	num,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { messages } from "./messages.ts";
import { usagePlugin } from "./plugin.ts";

/**
 * The usage page: one thing in Pi, so it opens inside the coding app beside its rail, as a document does. It holds
 * nothing (`Usage` does); its Read is Admin's, and `Usage` itself admits owners only.
 */
export const UsagePageKind = usagePlugin.thing("page", {
	version: 1,
	ticks: { read: { label: messages.message("tickRead"), for: "people" } },
	seed: { name: "Usage", input: {} },
	input: obj({}),
});

/** The page's view. */
export const UsageView = usagePlugin.view("usage");

/** One limit of a plan: its length in hours when the provider says it, and the model it is for when it is for one. */
export const LimitWindow = obj({
	id: str(),
	hours: opt(num()),
	model: opt(str()),
	usedPercent: num({ min: 0, max: 100 }),
	resetsAt: opt(EpochMs),
});
export type LimitWindow = Static<typeof LimitWindow>;

/** Why a provider has no fresh reading. `unsupported`: it has no way to report limits; the others may pass. */
export const LimitProblem = oneOf(
	"unsupported",
	"signInAgain",
	"configured",
	"noAuth",
	"refused",
	"noPlan",
	"rateLimited",
	"unreachable",
	"failed",
	"unreadable",
	"noLimits",
);
export type LimitProblem = Static<typeof LimitProblem>;

/** A sign-in to a plan: its last good reading (`readAt`, `windows`) and why there is no newer one (`problem`). */
export const PlanLimits = obj({
	provider: ProviderId,
	/** The plan as people say it ("Claude"). */
	plan: str(),
	/** The sign-in's own name in Pi. */
	name: str(),
	windows: arr(LimitWindow),
	readAt: opt(EpochMs),
	problem: opt(LimitProblem),
	/** The HTTP status behind `refused` and `failed`. */
	status: opt(int()),
	/** When the provider may be asked again after `rateLimited`. */
	retryAt: opt(EpochMs),
});
export type PlanLimits = Static<typeof PlanLimits>;

/** A reset a provider gave to use by hand, before it expires. */
export const Voucher = obj({ title: str(), expiresAt: opt(EpochMs) });
export type Voucher = Static<typeof Voucher>;

/** A service's vouchers. Not `known`: the dashboard couldn't tell, which is not none. `count` may exceed `items`. */
export const Vouchers = obj({ known: bool(), count: int(), items: arr(Voucher) });
export type Vouchers = Static<typeof Vouchers>;

/** One limit as the dashboard words it. `resetText`: the provider's own words where the time isn't known. */
export const ServiceLimit = obj({
	label: str(),
	usedPercent: opt(num({ min: 0, max: 100 })),
	detail: opt(str()),
	resetsAt: opt(EpochMs),
	resetText: opt(str()),
});
export type ServiceLimit = Static<typeof ServiceLimit>;

/** A subscription on the owner's dashboard. `failing`: the dashboard's last try failed, so this is an older reading. */
export const DashboardService = obj({
	id: str(),
	name: str(),
	plan: opt(str()),
	limits: arr(ServiceLimit),
	vouchers: opt(Vouchers),
	updatedAt: opt(EpochMs),
	failing: bool(),
});
export type DashboardService = Static<typeof DashboardService>;

/** Why there is no newer reading of the dashboard. */
export const DashboardProblem = oneOf("refused", "rateLimited", "unreachable", "failed", "unreadable");
export type DashboardProblem = Static<typeof DashboardProblem>;

/** The last good reading of the dashboard (`readAt`, `services`), and why there is no newer one. */
export const DashboardReading = obj({
	services: arr(DashboardService),
	readAt: opt(EpochMs),
	problem: opt(DashboardProblem),
	status: opt(int()),
	retryAt: opt(EpochMs),
});
export type DashboardReading = Static<typeof DashboardReading>;

/** What Pi used of one model in one hour (`hour`: hours since 1970). `provider` is empty for a tool's own spend. */
export const SpendRow = obj({
	hour: int(),
	provider: str(),
	name: str(),
	model: str(),
	input: num(),
	output: num(),
	cacheRead: num(),
	cacheWrite: num(),
	cost: num(),
});
export type SpendRow = Static<typeof SpendRow>;

/** The owner's view. While it is held and reading is on, the limits are read again every few minutes. */
export const Usage = usagePlugin.remote("usage", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** Whether the owner lets Pi ask the providers. */
		on: bool(),
		plans: arr(PlanLimits),
		/** When Pi began counting its own use; 0: nothing counted yet. */
		since: EpochMs,
		hours: listOf(SpendRow),
		/** The owner's dashboard; `""`: none, and nothing is asked. */
		dashboardAddress: str(),
		dashboard: DashboardReading,
	},
	methods: {
		setOn: method(obj({ on: bool() })),
		refresh: method(obj({})),
		/** Keeps the dashboard's address (`""`: none any more) and reads it. */
		setDashboard: method(obj({ address: str({ max: 300 }) })),
	},
});

/** One line of a conversation's ledger: everything it ever used of `key` (`provider/model`, or `/tool`). */
export const LedgerLine = obj({
	key: str({ min: 1, max: 500 }),
	input: num({ min: 0 }),
	output: num({ min: 0 }),
	cacheRead: num({ min: 0 }),
	cacheWrite: num({ min: 0 }),
	cost: num({ min: 0 }),
});
export type LedgerLine = Static<typeof LedgerLine>;

/** What an agent is told of one plan, in words it can pass on. */
export const PlanForAgents = obj({
	provider: ProviderId,
	plan: str(),
	name: str(),
	limits: arr(obj({ limit: str(), usedPercent: num(), leftPercent: num(), resetsAt: opt(str()) })),
	readAt: opt(str()),
	problem: opt(str()),
});

/** What an agent is told of the dashboard. */
export const DashboardForAgents = obj({
	services: arr(
		obj({
			service: str(),
			plan: opt(str()),
			limits: arr(
				obj({
					limit: str(),
					usedPercent: opt(num()),
					leftPercent: opt(num()),
					detail: opt(str()),
					resetsAt: opt(str()),
					/** As the provider words it, where the time isn't known. */
					resetText: opt(str()),
				}),
			),
			resetVouchers: opt(
				obj({ known: bool(), count: int(), items: arr(obj({ title: str(), expiresAt: opt(str()) })) }),
			),
			updatedAt: opt(str()),
			stale: bool(),
		}),
	),
	readAt: opt(str()),
	note: str(),
});

/** A session worker's side: its agents' question, and its conversations' ledgers. */
export const SessionUsage = usagePlugin.remote("session", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		limits: method(obj({}), obj({ plans: arr(PlanForAgents), note: str() })),
		dashboard: method(obj({}), DashboardForAgents),
		report: method(obj({ conversation: str({ min: 1, max: 200 }), ledger: arr(LedgerLine, { max: 500 }) })),
	},
});

export const USAGE_SWITCHES = ["limits", "dashboard"] as const;

/** The agents' tools (`tboydar__usage__tools__limits` and `…__dashboard`). */
export const UsageToolsKind = usagePlugin.thing("tools", toolSwitches(USAGE_SWITCHES, "Usage"));
