// Where the owner enters their usage dashboard's address, and what is read there.
import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	InputRow,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Usage } from "./contract.ts";
import { messages } from "./messages.ts";

type HeldUsage = Held<typeof Usage, readonly ["on", "plans", "since", "hours", "dashboardAddress", "dashboard"]>;

export function DashboardSetting({ held, address }: { readonly held: HeldUsage; readonly address: string }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	// What is typed until it is saved; undefined: nothing is, and the field shows the address kept.
	const [draft, setDraft] = useState<string>();
	const value = draft ?? address;
	const save = async (next: string) => {
		const result = await action.run((ctx) => held.plain.setDashboard({ address: next }, ctx));
		if (result.kind === "done") setDraft(undefined);
	};
	return (
		<section data-usage-dashboard={address === "" ? "none" : "set"}>
			<RowHeading>{t("dashboard")}</RowHeading>
			<RowList>
				<InputRow
					data={{ "data-usage-dashboard-address": "" }}
					end={
						<Stack direction="row" gap="xxSmall">
							<Button
								data-usage-dashboard-save=""
								disabled={value.trim() === address}
								hierarchy="secondary"
								onClick={() => void save(value)}
								pending={action.pending}
							>
								{t("save")}
							</Button>
							{address === "" ? null : (
								<Button
									data-usage-dashboard-remove=""
									disabled={action.pending}
									hierarchy="tertiary"
									onClick={() => void save("")}
								>
									{t("removeDashboard")}
								</Button>
							)}
						</Stack>
					}
					label={t("dashboardAddress")}
					onChange={setDraft}
					onSubmit={() => void save(value)}
					placeholder="https://usage.example.com"
					value={value}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			<RowNote>{t("dashboardNote")}</RowNote>
		</section>
	);
}
