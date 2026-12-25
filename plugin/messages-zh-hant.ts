// The texts people read, in Traditional Chinese as used in Taiwan. The words for Pi's own terms (擁有者, 此處及下層) are
// those Pi Roam's own Traditional Chinese uses.
import { formatNumber, formatTime } from "@earendil-works/pi-roam/v1";
import type { LimitWindow } from "./contract.ts";

const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const DAY_CLOCK: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "numeric", ...CLOCK };
const DAY: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "numeric" };
const DOLLARS: Intl.NumberFormatOptions = { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" };
/** 1.2M rather than 120萬: tokens are priced and compared by the million. */
const TOKENS = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const MINUTE = 60_000;
const WEEK = 7 * 24;

/** 「2 小時 5 分鐘」、「3 天 4 小時」: two units at most, never 0 while time is left. */
function duration(ms: number): string {
	const minutes = Math.max(1, Math.ceil(ms / MINUTE));
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const rest = minutes % 60;
	const parts =
		days > 0
			? [`${days} 天`, hours > 0 ? `${hours} 小時` : ""]
			: [hours > 0 ? `${hours} 小時` : "", rest > 0 ? `${rest} 分鐘` : ""];
	return parts.filter((part) => part !== "").join(" ");
}

/** A moment: its time today, else with its day. */
function moment(at: number, now: number): string {
	const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
	return formatTime(at, sameDay ? CLOCK : DAY_CLOCK);
}

const percent = (used: number) => `${formatNumber(used, { maximumFractionDigits: 0 })}%`;

function limitName({ id, hours, model }: LimitWindow): string {
	const span = hours === undefined ? (id === "secondary" ? "第二項額度" : "主要額度") : spanName(hours);
	return model === undefined ? span : `${span} ${model}`;
}

function spanName(hours: number): string {
	if (hours === WEEK) return "每週";
	if (hours >= 28 * 24 && hours <= 31 * 24) return "每月";
	if (hours >= 48 && hours % 24 === 0) return `${hours / 24} 天`;
	return hours >= 1 ? `${Math.round(hours)} 小時` : `${Math.round(hours * 60)} 分鐘`;
}

/** The providers' own names of their vouchers, those known; another stays as it came. */
function voucherTitle(title: string): string {
	const [, kind = "", scope] = /^(.*?)(?:\s*\((.*)\))?$/.exec(title) ?? [];
	const name = VOUCHERS[kind.toLowerCase()];
	if (name === undefined) return title === "" ? "重置券" : title;
	if (scope === undefined) return name;
	return `${name}（${scope.replace(/weekly/i, "每週").replace(/(\d+)\s*-?\s*(?:hr|hour|h)s?\b/i, "$1 小時")}）`;
}

const VOUCHERS: Readonly<Record<string, string>> = {
	"full reset": "完整重置",
	"weekly reset": "每週重置",
	"5h reset": "5 小時重置",
	"5-hour reset": "5 小時重置",
};

export const zhHant = {
	title: "用量",
	tickRead: "讀取",
	loading: "載入中…",
	notYours: "只有此 Pi 的擁有者看得到用量。",

	limits: "方案額度",
	limit: limitName,
	percent,
	used: (used: number) => `已使用 ${percent(used)}`,
	almost: "即將用完",
	full: "已用完",
	resets: (at: number, now: number) => `${duration(at - now)}後重置（${moment(at, now)}）`,
	hasReset: "此額度已重置，下次讀取時更新。",
	noReset: "未回報重置時間",
	read: (at: number, now: number) => `讀取於 ${moment(at, now)}`,
	notRead: "尚未讀取",
	reading: "讀取中…",
	refresh: "重新整理",
	settings: "設定",
	unavailable: (why: string) => `無法取得：${why}`,
	noPlans: "此 Pi 沒有 Claude、Codex 或 OpenCode Go 的登入。請在「設定」的「模型供應商」中新增。",
	signInAgain: "此登入已過期。請在它的「設定」中重新登入。",
	configured: "此供應商使用自訂的網址、標頭或金鑰，因此不查詢它的方案。",
	noAuth: "Pi 無法使用此登入。",
	refused: (status: number) => `供應商拒絕了請求（HTTP ${status}）。`,
	noPlan: "此帳號沒有這個方案。",
	rateLimited: (until: number, now: number) => `供應商要求稍候。${moment(until, now)} 後再試。`,
	unreachable: "無法連線到供應商。",
	failed: (status: number) => `供應商回應錯誤（HTTP ${status}）。`,
	unreadable: "無法解讀供應商的回應，格式可能已變更。",
	noLimits: "供應商沒有回報任何額度。",
	unsupported: "不提供額度資訊",

	readLimits: "讀取方案額度",
	readLimitsOff: "關閉：不會查詢任何供應商，也不會知道額度。",
	readLimitsOn: "開啟：您看著 Pi 時約每五分鐘讀取一次，Agent 詢問時也會讀取。",
	consentSends:
		"開啟後，此 Pi 的伺服器會將每個登入的存取 Token（OpenCode Go 為金鑰）傳送給該登入所屬的供應商，不會傳送其他資料：",
	consentClaude: "Claude：api.anthropic.com/api/oauth/usage",
	consentCodex: "Codex：chatgpt.com/backend-api/wham/usage，連同您的 ChatGPT 帳號 ID",
	consentOpenCode: "OpenCode Go：opencode.ai/zen/go/v1/usage",
	consentRest:
		"這些是供應商自己的網址，但沒有公開文件，隨時可能變更或拒絕請求。讀取不會消耗您的方案額度。頁面、Agent 和記錄檔都不會取得 Token，只有百分比和時間。",

	vouchers: "重置券",
	vouchersNote: "這裡只顯示，不會兌換。請自行到各家服務手動兌換。",
	voucherTitle,
	voucherExpires: (at: number, now: number) => `${duration(at - now)}後到期（${moment(at, now)}）`,
	voucherSoon: "即將到期",
	voucherNoExpiry: "未提供到期時間",
	voucherMore: (count: number) => `另有 ${formatNumber(count)} 張`,
	voucherNone: (names: readonly string[]) => `沒有可用的重置券：${names.join("、")}。`,
	voucherUnknown: (names: readonly string[]) => `未取得資料：${names.join("、")}。這不代表 0 張。`,

	services: "其他訂閱",
	servicesFrom: (host: string) => `來自 ${host}。`,
	servicesRead: (at: number, now: number) => `讀取於 ${moment(at, now)}。`,
	noServices: "用量儀表板沒有列出任何訂閱。",
	dataFrom: (at: number, now: number) => `資料時間 ${moment(at, now)}`,
	serviceFailing: "儀表板最近一次抓取失敗，以下是最後一次成功的資料。",
	serviceNoLimits: "沒有回報額度",
	usedDetail: (used: number, detail: string) => `已使用 ${percent(used)}（${detail}）`,
	resetText: (words: string) => `供應商顯示的重置時間：${words}`,
	dashboardFailed: (status: number) => `儀表板沒有提供資料（HTTP ${status}）。`,
	dashboardWait: (until: number, now: number) => `儀表板要求稍候。${moment(until, now)} 後再試。`,
	dashboardUnreachable: "無法連線到儀表板。請檢查網址。",
	dashboardUnreadable: "無法解讀這個網址的回應，它可能不是用量儀表板。",

	dashboard: "用量儀表板",
	dashboardAddress: "網址",
	save: "儲存",
	removeDashboard: "移除",
	dashboardNote:
		"選填。您看著 Pi 時，此 Pi 的伺服器約每五分鐘讀取一次這個網址下的 /api/usage，Agent 詢問時也會讀取。不會傳送 Token 或您的個人資料。Agent 可以讀到相同的內容，除非您在「設定」中停用該工具。",
	badAddress: "請輸入 https:// 開頭的網址，不可包含帳號密碼、查詢參數或 # 片段。",

	spend: "Pi 的用量",
	spendNote: "此 Pi 的工作階段所使用的量，以 API 價格計算。訂閱方案不會依此收費，也不包含您在其他應用程式的用量。",
	since: (at: number, now: number) => `自 ${moment(at, now)} 開始計算。`,
	range: "範圍",
	range24: "24 小時",
	range7: "7 天",
	range30: "30 天",
	nothingUsed: "這段時間沒有用量。",
	byModel: "依模型",
	byDay: "依日期",
	day: "日期",
	model: "模型",
	tokens: "Token",
	cost: "費用",
	total: "總計",
	tool: (name: string) => `${name}（工具）`,
	tokenCount: (count: number) => TOKENS.format(count),
	money: (amount: number) => (amount > 0 && amount < 0.01 ? "<$0.01" : formatNumber(amount, DOLLARS)),
	dayName: (at: number) => formatTime(at, DAY),

	figure: (plan: string, used: number) => `${plan} ${percent(used)}`,
	figureName: (plan: string, limit: string, used: number) => `用量：${plan}，${limit}，已使用 ${percent(used)}`,
	detailsTitle: "方案額度",

	kindTitle: "供 Agent 使用的用量資訊",
	toolsNote: "Agent 可以查詢您的方案還剩多少額度。",
	toolsHidden: "此處已停用：此處及下層的 Agent 無法讀取用量。",
	toolLimits: "讀取方案額度",
	toolLimitsNote: "擁有者在「用量」頁面開啟讀取後才有作用。",
	toolDashboard: "讀取用量儀表板",
	toolDashboardNote: "包含所有訂閱和重置券。擁有者在「用量」頁面輸入網址後才有作用。",
};
