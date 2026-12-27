// The host reports problems it wants the page to show as `chord page:` console lines carrying objects; `Browser.errors`
// only has the console's text of them. This reads the objects through a DevTools session of its own.
import type { Browser } from "@earendil-works/pi-roam/v1/testing";
import { pageSession } from "../node_modules/@earendil-works/pi-roam/dist/src/api/v1/testing/browser.js";

/** A report the page's host printed: the error's kind, and what it says (for a registry or an unbound wait). */
export type HostReport = {
	readonly kind?: string;
	readonly waitingFor?: string;
	readonly registry?: string;
	readonly plugins?: readonly string[];
};

/** Serializes the printed object in the page (handling cycles and functions, which JSON alone does not). */
const SERIALIZE = `function () {
	const seen = new WeakSet();
	return JSON.stringify(this, (key, value) => {
		if (typeof value === "function") return "[function]";
		if (typeof value === "object" && value !== null) {
			if (seen.has(value)) return "[circular]";
			seen.add(value);
		}
		return value;
	});
}`;

export type WatchReports = {
	/** What has been read so far; call `done()` first. */
	readonly reports: HostReport[];
	/** Waits for the reads in flight and closes the session; safe to call more than once. */
	done(): Promise<void>;
};

/** Starts listening to the host's reports; call before opening the page, and `done()` before asserting. */
export async function watchReports(browser: Browser): Promise<WatchReports> {
	const session = await pageSession(browser);
	const reports: HostReport[] = [];
	const reading: Promise<void>[] = [];
	session.onEvent((message) => {
		if (message.method !== "Runtime.consoleAPICalled") return;
		const args = message.params?.args ?? [];
		if (args[0]?.value !== "chord page:" || args[1]?.objectId === undefined) return;
		const objectId = args[1].objectId;
		reading.push(
			session
				.call("Runtime.callFunctionOn", { objectId, functionDeclaration: SERIALIZE, returnByValue: true })
				.then((answer) => {
					const text = (answer as { result?: { value?: unknown } }).result?.value;
					const parsed = JSON.parse(String(text)) as { error?: unknown };
					const report = (
						typeof parsed.error === "object" && parsed.error !== null ? parsed.error : parsed
					) as HostReport;
					reports.push(report);
				})
				.catch(() => {
					// The session closed while reading: the report count is checked against what arrived.
				}),
		);
	});
	await session.call("Runtime.enable", {});
	return {
		reports,
		async done() {
			await Promise.all(reading);
			session.close();
		},
	};
}
