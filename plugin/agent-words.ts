// What the agents' tools answer: limits in plain English, with nothing left to interpret.

import type { Static } from "@earendil-works/pi-roam/v1";
import type { DashboardForAgents, DashboardReading, LimitProblem, PlanForAgents, PlanLimits } from "./contract.ts";
import { isCurrent, limitName } from "./limit-names.ts";

const PROBLEMS: Record<LimitProblem, string> = {
	unsupported: "This provider doesn't report limits.",
	signInAgain: "It needs a sign-in again, in its Settings.",
	configured: "It uses an address or key of its own, so its plan isn't asked.",
	noAuth: "Pi couldn't use this sign-in.",
	refused: "The provider refused the request.",
	noPlan: "This account has no such plan.",
	rateLimited: "The provider asked to wait before reading limits again.",
	unreachable: "The provider could not be reached.",
	failed: "The provider answered with an error.",
	unreadable: "The provider's answer could not be read.",
	noLimits: "The provider reported no limits.",
};

export const OFF_NOTE =
	"Reading plan limits is switched off, so nothing is known. The owner can turn it on on the Usage page; don't guess.";
export const ON_NOTE =
	"Percents are the providers' own. A plan with a `problem` has old limits (see `readAt`) or none: say so, never guess.";

export function forAgents(plan: PlanLimits, now: number): Static<typeof PlanForAgents> {
	return {
		provider: plan.provider,
		plan: plan.plan,
		name: plan.name,
		// A limit past its reset says nothing about now.
		limits: plan.windows
			.filter((window) => isCurrent(window, now))
			.map((window) => ({
				limit: limitName(window),
				usedPercent: Math.round(window.usedPercent * 10) / 10,
				leftPercent: Math.round((100 - window.usedPercent) * 10) / 10,
				...(window.resetsAt === undefined ? {} : { resetsAt: new Date(window.resetsAt).toISOString() }),
			})),
		...(plan.readAt === undefined ? {} : { readAt: new Date(plan.readAt).toISOString() }),
		...(plan.problem === undefined ? {} : { problem: PROBLEMS[plan.problem] }),
	};
}

const NO_DASHBOARD = "The owner entered no usage dashboard on the Usage page, so nothing is known; don't guess.";
const DASHBOARD_NOTE =
	"As the owner's own dashboard reports it. `stale`: its last try for that service failed, so say how old `updatedAt` " +
	"is. `resetVouchers` are resets the person may redeem by hand at the provider before they expire; `known: false` " +
	"means the dashboard couldn't tell, not that there are none. Nothing here can redeem one.";

/** The dashboard's last reading; `entered`: whether the owner entered one. */
export function dashboardForAgents(
	entered: boolean,
	{ services, readAt, problem }: DashboardReading,
	now: number,
): Static<typeof DashboardForAgents> {
	if (!entered) return { services: [], note: NO_DASHBOARD };
	const failed = problem === undefined ? "" : ` The last read of the dashboard failed (${problem}); see \`readAt\`.`;
	return {
		services: services.map(({ name, plan, limits, vouchers, updatedAt, failing }) => ({
			service: name,
			...(plan === undefined ? {} : { plan }),
			limits: limits
				.filter((limit) => isCurrent(limit, now))
				.map(({ label, usedPercent, detail, resetsAt, resetText }) => ({
					limit: label,
					...(usedPercent === undefined
						? {}
						: {
								usedPercent: Math.round(usedPercent * 10) / 10,
								leftPercent: Math.round((100 - usedPercent) * 10) / 10,
							}),
					...(detail === undefined ? {} : { detail }),
					...(resetsAt === undefined ? {} : { resetsAt: iso(resetsAt) }),
					...(resetText === undefined ? {} : { resetText }),
				})),
			...(vouchers === undefined
				? {}
				: {
						resetVouchers: {
							known: vouchers.known,
							count: vouchers.count,
							items: vouchers.items
								.filter(({ expiresAt }) => expiresAt === undefined || expiresAt > now)
								.map(({ title, expiresAt }) => ({
									title,
									...(expiresAt === undefined ? {} : { expiresAt: iso(expiresAt) }),
								})),
						},
					}),
			...(updatedAt === undefined ? {} : { updatedAt: iso(updatedAt) }),
			stale: failing,
		})),
		...(readAt === undefined ? {} : { readAt: iso(readAt) }),
		note: DASHBOARD_NOTE + failed,
	};
}

function iso(at: number): string {
	return new Date(at).toISOString();
}
