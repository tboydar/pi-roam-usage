// The same registry `local.details` declares, matched by name and version. Its table holds arrays of sections, one
// array per contributing plugin.
import { plugin } from "@earendil-works/pi-roam/v1";

export type FixtureSection = {
	readonly section: string;
	readonly title?: unknown;
	readonly order: number;
	readonly component: unknown;
};

export const DetailsSections = plugin("local.details").registry<readonly FixtureSection[], readonly FixtureSection[]>(
	"sections",
	{ version: 1 },
);
