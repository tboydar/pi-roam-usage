// Stands in for `local.details`: serves its sections registry, and keeps a reader so the composed value is visible to
// a test that cannot open the real details card.
import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { DetailsSections } from "./contract.ts";

const fixture = plugin("fixture.details");

declare global {
	var __detailsProbe: string[] | undefined;
}

export default defineFacet((host) => {
	host.serve(DetailsSections, {
		compose: (table) => table.flatMap((entry) => entry.value),
	});
	contribute(host, fixture.id("probe"), (part) => {
		const sections = part.registry(DetailsSections);
		part.on(sections, (call) => {
			if (call.kind !== "value") return;
			globalThis.__detailsProbe = call.value.map((section) => section.section);
		});
	});
});
