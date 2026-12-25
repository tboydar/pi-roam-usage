// The dashboard's reading on the server, one for the Pi. Nothing is asked while the owner entered no address.
import {
	BACKGROUND_CONTEXT,
	bool,
	type FacetHost,
	method,
	obj,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { DashboardReading } from "./contract.ts";
import { DashboardReader, NO_READING } from "./dashboard-reader.ts";
import { usagePlugin } from "./plugin.ts";
import { UsageStore } from "./store.ts";

export const DashboardSource = usagePlugin.local("dashboard", {
	version: 1,
	params: {},
	members: {
		reading: DashboardReading,
		/** Reads what is due at the address kept now (`force`: what a person asked for). */
		read: method(obj({ force: bool() })),
	},
});

export function serveDashboard(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(DashboardSource, (_params, self) => {
		const reading = self.writable<DashboardReading>(NO_READING);
		const store = self.get(UsageStore, {});
		const runtime = self.registry(ServerRuntime);
		const reader = new DashboardReader((now) => reading.set(now));
		return {
			reading: self.derive([reading], ([now]) => now),
			read: async ({ force }, ctx) => {
				const address = await store.address({}, ctx);
				// Under the server's own life: whoever asked first may leave while others wait for the same answer.
				await runtime.value.host.root(() => reader.read(address, force), BACKGROUND_CONTEXT);
				return null;
			},
		};
	});
}
