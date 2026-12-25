// Reads the owner's dashboard, as gently as the plans' limits: at most once per `POLL_MS`, later after each failure,
// one request at a time whoever asks. It sends no token and nothing about the owner.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { DashboardProblem, DashboardReading } from "./contract.ts";
import { dashboardServices, usageUrl } from "./dashboard.ts";
import {
	LONGEST_HOLD_MS,
	LONGEST_WAIT_MS,
	limitedText,
	POLL_MS,
	REFRESH_GAP_MS,
	REQUEST_MS,
	retryAfter,
} from "./limits-reader.ts";

export const NO_READING: DashboardReading = { services: [] };

type Failure = { readonly problem: DashboardProblem; readonly status?: number; readonly retryAfterMs?: number };

export class DashboardReader {
	readonly #show: (reading: DashboardReading) => void;
	readonly #now: () => number;
	#address = "";
	#reading = NO_READING;
	#askedAt = Number.NEGATIVE_INFINITY;
	#dueAt = 0;
	#heldUntil = 0;
	#failures = 0;
	#pass: Promise<void> | undefined;

	constructor(show: (reading: DashboardReading) => void, now: () => number = Date.now) {
		this.#show = show;
		this.#now = now;
	}

	/** Reads the dashboard at `address` when that is due, or on `force`; another address starts anew, `""` forgets. */
	read(address: string, force: boolean): Promise<void> {
		if (address !== this.#address) {
			this.#address = address;
			this.#reading = NO_READING;
			this.#askedAt = Number.NEGATIVE_INFINITY;
			this.#dueAt = 0;
			this.#heldUntil = 0;
			this.#failures = 0;
			this.#pass = undefined;
			this.#show(NO_READING);
		}
		if (address === "") return Promise.resolve();
		if (this.#pass !== undefined) return this.#pass;
		const now = this.#now();
		const wanted = now >= this.#heldUntil && (now >= this.#dueAt || (force && now - this.#askedAt >= REFRESH_GAP_MS));
		if (!wanted) return Promise.resolve();
		this.#askedAt = now;
		const pass = this.#read(address).finally(() => {
			if (this.#pass === pass) this.#pass = undefined;
		});
		this.#pass = pass;
		return pass;
	}

	async #read(address: string): Promise<void> {
		const outcome = await this.#ask(address);
		// Changed meanwhile: this answer is another dashboard's.
		if (address !== this.#address) return;
		const now = this.#now();
		if ("services" in outcome) {
			this.#failures = 0;
			this.#dueAt = now + POLL_MS;
			this.#reading = { services: outcome.services, readAt: now as EpochMs };
		} else {
			const { problem, status, retryAfterMs } = outcome;
			this.#failures++;
			const wait = Math.min(POLL_MS * 2 ** Math.min(this.#failures, 10), LONGEST_WAIT_MS);
			this.#dueAt = now + wait;
			if (problem === "rateLimited")
				this.#heldUntil = now + Math.max(wait, Math.min(retryAfterMs ?? 0, LONGEST_HOLD_MS));
			const { services, readAt } = this.#reading;
			this.#reading = {
				services,
				...(readAt === undefined ? {} : { readAt }),
				problem,
				...(status === undefined ? {} : { status }),
				...(problem === "rateLimited" ? { retryAt: this.#heldUntil as EpochMs } : {}),
			};
		}
		this.#show(this.#reading);
	}

	async #ask(address: string): Promise<Pick<DashboardReading, "services"> | Failure> {
		let text: string;
		try {
			// A redirect would lead to an address the owner didn't enter.
			const response = await fetch(usageUrl(address), {
				headers: { accept: "application/json", "user-agent": "pi-roam-usage/0.1" },
				redirect: "error",
				signal: AbortSignal.timeout(REQUEST_MS),
			});
			if (!response.ok) {
				response.body?.cancel().catch(() => {});
				return refusal(response, this.#now());
			}
			text = await limitedText(response);
		} catch {
			return { problem: "unreachable" };
		}
		try {
			const services = dashboardServices(JSON.parse(text), this.#now());
			return services === undefined ? { problem: "unreadable" } : { services };
		} catch {
			return { problem: "unreadable" };
		}
	}
}

function refusal({ status, headers }: Response, now: number): Failure {
	if (status === 429) {
		const retryAfterMs = retryAfter(headers.get("retry-after"), now);
		return { problem: "rateLimited", ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };
	}
	return { problem: status === 401 || status === 403 ? "refused" : "failed", status };
}
