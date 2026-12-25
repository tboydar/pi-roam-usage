// What the owner's usage dashboard says: the reset vouchers, the first to expire first, and every subscription's limits.
import { Button, Meter } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	RefreshIcon,
	RowHeading,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useId } from "react";
import type { DashboardReading, DashboardService, ServiceLimit, Usage } from "./contract.ts";
import { type VoucherRow, voucherRows } from "./dashboard.ts";
import { isCurrent } from "./limit-names.ts";
import { messages } from "./messages.ts";
import styles from "./usage.module.css";
import { semanticOf } from "./use-usage.ts";

/** A voucher that expires sooner is marked. */
const SOON_MS = 7 * 24 * 60 * 60 * 1000;

type HeldUsage = Held<typeof Usage, readonly ["on", "plans", "since", "hours", "dashboardAddress", "dashboard"]>;

export function VoucherSection({ reading, now }: { readonly reading: DashboardReading; readonly now: number }) {
	const { t } = useMessages(messages);
	const id = useId();
	const rows = voucherRows(reading.services, now);
	const told = reading.services.filter(({ vouchers }) => vouchers !== undefined);
	const unknown = told.filter(({ vouchers }) => vouchers?.known === false);
	const none = told.filter((service) => !unknown.includes(service) && !rows.some((row) => row.service === service));
	if (told.length === 0) return null;
	return (
		<section aria-labelledby={id} data-usage-vouchers="">
			<div id={id}>
				<RowHeading>{t("vouchers")}</RowHeading>
			</div>
			{rows.length === 0 ? null : (
				<ul className={styles.vouchers}>
					{rows.map((row, index) => (
						<VoucherLine key={`${row.service.id}/${index}`} now={now} row={row} />
					))}
				</ul>
			)}
			{none.length === 0 ? null : <RowNote>{t("voucherNone", namesOf(none))}</RowNote>}
			{unknown.length === 0 ? null : <RowNote>{t("voucherUnknown", namesOf(unknown))}</RowNote>}
			<RowNote>{t("vouchersNote")}</RowNote>
		</section>
	);
}

function namesOf(services: readonly DashboardService[]): string[] {
	return services.map(({ name }) => name);
}

function VoucherLine({ row: { service, voucher, more }, now }: { readonly row: VoucherRow; readonly now: number }) {
	const { t } = useMessages(messages);
	const { expiresAt, title } = voucher;
	const soon = expiresAt !== undefined && expiresAt - now < SOON_MS;
	return (
		<li className={styles.voucher} data-usage-voucher={soon ? "soon" : ""}>
			<span className={styles.line}>
				<span>
					{service.name}
					<span className={styles.muted}> {more > 0 ? t("voucherMore", more) : t("voucherTitle", title)}</span>
				</span>
				{soon ? <strong className={styles.warning}>{t("voucherSoon")}</strong> : null}
			</span>
			<span className={styles.muted}>
				{expiresAt === undefined ? t("voucherNoExpiry") : t("voucherExpires", expiresAt, now)}
			</span>
		</li>
	);
}

export function ServicesSection({
	held,
	address,
	reading,
	now,
}: {
	readonly held: HeldUsage;
	readonly address: string;
	readonly reading: DashboardReading;
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	const refresh = useAction(held);
	const id = useId();
	const why = useWhy(reading, now);
	const { services, readAt } = reading;
	return (
		<section aria-labelledby={id} data-usage-services="">
			<div className={styles.head}>
				<div id={id}>
					<RowHeading>{t("services")}</RowHeading>
				</div>
				<Button
					data-usage-dashboard-refresh=""
					density="compact"
					hierarchy="tertiary"
					iconStart={<RefreshIcon />}
					onClick={() => void refresh.run((ctx) => held.plain.refresh({}, ctx))}
					pending={refresh.pending}
				>
					{refresh.pending ? t("reading") : t("refresh")}
				</Button>
			</div>
			<ErrorLine text={refresh.error} />
			<RowNote>
				{t("servicesFrom", new URL(address).host)}
				{readAt === undefined ? null : ` ${t("servicesRead", readAt, now)}`}
			</RowNote>
			{why === undefined ? null : (
				<p className={`${styles.problem} ${styles.inset}`} data-usage-dashboard-problem={reading.problem}>
					{why}
				</p>
			)}
			{services.length === 0 ? (
				why === undefined ? (
					<RowNote>{readAt === undefined ? t("reading") : t("noServices")}</RowNote>
				) : null
			) : (
				<div className={styles.plans}>
					{services.map((service) => (
						<ServiceCard key={service.id} now={now} service={service} />
					))}
				</div>
			)}
		</section>
	);
}

function ServiceCard({ service, now }: { readonly service: DashboardService; readonly now: number }) {
	const { t } = useMessages(messages);
	const id = useId();
	const { name, plan, limits, updatedAt, failing } = service;
	return (
		<section aria-labelledby={id} className={styles.plan} data-usage-service={service.id}>
			<div className={styles.head}>
				<h4 className={styles.planName} id={id}>
					{name}
					{plan === undefined ? null : <span className={styles.muted}> {plan}</span>}
				</h4>
				{updatedAt === undefined ? null : <span className={styles.muted}>{t("dataFrom", updatedAt, now)}</span>}
			</div>
			{failing ? (
				<p className={styles.problem} data-usage-stale="">
					{t("serviceFailing")}
				</p>
			) : null}
			{limits.length === 0 ? <p className={styles.muted}>{t("serviceNoLimits")}</p> : null}
			{limits.map((limit) => (
				<Limit key={limit.label} limit={limit} now={now} />
			))}
		</section>
	);
}

function Limit({ limit, now }: { readonly limit: ServiceLimit; readonly now: number }) {
	const { t } = useMessages(messages);
	const { label, usedPercent, detail, resetsAt, resetText } = limit;
	const current = isCurrent(limit, now);
	const reset =
		resetsAt !== undefined
			? current
				? t("resets", resetsAt, now)
				: t("hasReset")
			: resetText !== undefined
				? t("resetText", resetText)
				: t("noReset");
	if (usedPercent === undefined)
		return (
			<div className={styles.limit}>
				<span className={styles.line}>
					<span>{label}</span>
					{current ? <span className={styles.figure}>{detail}</span> : null}
				</span>
				<span className={styles.muted}>{reset}</span>
			</div>
		);
	const semantic = current ? semanticOf({ usedPercent }) : "neutral";
	const state = usedPercent >= 100 ? t("full") : semantic === "neutral" ? undefined : t("almost");
	const used = detail === undefined ? t("used", usedPercent) : t("usedDetail", usedPercent, detail);
	return (
		<Meter.Root
			className={styles.limit}
			getAriaValueText={() => used}
			semantic={semantic}
			value={current ? usedPercent : 0}
		>
			<span className={styles.line}>
				<Meter.Label>{label}</Meter.Label>
				{current ? (
					<span className={styles.figure}>
						{used}
						{state === undefined ? null : <strong className={styles[semantic]}> · {state}</strong>}
					</span>
				) : null}
			</span>
			<Meter.Track>
				<Meter.Indicator />
			</Meter.Track>
			<span className={styles.muted}>{reset}</span>
		</Meter.Root>
	);
}

/** Why there is no newer reading, in words. */
function useWhy({ problem, status = 0, retryAt }: DashboardReading, now: number): string | undefined {
	const { t } = useMessages(messages);
	switch (problem) {
		case undefined:
			return undefined;
		case "refused":
		case "failed":
			return t("dashboardFailed", status);
		case "rateLimited":
			return t("dashboardWait", retryAt ?? now, now);
		case "unreachable":
			return t("dashboardUnreachable");
		case "unreadable":
			return t("dashboardUnreadable");
	}
}
