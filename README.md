# pi-roam-usage

[Pi Roam](https://pi.dev) 的用量外掛程式：在同一頁查看方案額度、**重置券**、您自己的用量儀表板，以及 Pi 的 Token 與費用。介面有正體中文（zh-TW）與英文。

[English](plugin/README.md) · [更新記錄](CHANGELOG.md) · [授權](LICENSE)

> 本專案由 [jan-bures/pi-roam-plugins](https://github.com/jan-bures/pi-roam-plugins) 的 `usage` 拆出並修改，與原作者、Pi Roam 的開發公司 Earendil 及各家 AI 供應商沒有從屬或合作關係。

## 功能

- **重置券**：最快到期的排最前面，7 天內到期會標示。「0 張」和「未取得資料」分開顯示。
- **其他訂閱**：讀取您自己的用量儀表板，列出每項訂閱的額度、重置時間和資料時間。
- **方案額度**：直接查詢 Claude、Codex 和 OpenCode Go 的登入還剩多少額度。
- **Pi 的用量**：依模型和日期統計 Token 與費用，範圍有 24 小時、7 天和 30 天。
- **Agent 可以查詢**：例如「哪個訂閱該先用？」、「哪張重置券最快到期？」。

> **重置券只供顯示。** 本外掛程式不會、也無法替您兌換，請自行到各家服務操作。

## 安裝

需要 Pi Roam 1.10 以上。先啟動 Pi，再選擇一種安裝方式。

**從 GitHub 安裝（目前可用）：**

```sh
pi-roam plugin install git:github.com/tboydar/pi-roam-usage
```

**從 npm 安裝（套件發佈到 npm 後才可用；目前尚未發佈）：**

```sh
pi-roam plugin install npm:pi-roam-usage
```

如果原本是從 GitHub 安裝，要改用 npm 來源，請先移除舊來源，再安裝 npm 版本：

```sh
pi-roam plugin remove git:github.com/tboydar/pi-roam-usage
pi-roam plugin install npm:pi-roam-usage
```

外掛的識別名稱都是 `tboydar.usage`，已儲存的設定和統計會保留。對應的移除指令：`pi-roam plugin remove git:github.com/tboydar/pi-roam-usage`（GitHub 來源）或 `pi-roam plugin remove npm:pi-roam-usage`（npm 來源），已儲存的資料會保留。

安裝後，在 Coding 的側欄選擇「Usage」。所有對外連線**預設都是關閉的**，由 Pi 的擁有者在這一頁開啟：

| 想看到 | 要做的事 |
| --- | --- |
| 重置券、其他訂閱 | 在頁面最下方的「用量儀表板」輸入網址 |
| 方案額度 | 開啟「讀取方案額度」 |
| Pi 的用量 | 不用設定，從安裝後開始計算 |

如果已安裝原版 `local.usage`，兩者的設定和統計各自獨立。

## 對外接口

### 1. 會連到哪裡

沒有任何連線會送到本專案的作者。

| 對象 | 網址 | 送出什麼 | 開啟條件 |
| --- | --- | --- | --- |
| 您的儀表板 | `<您輸入的網址>/api/usage` | 只有 `accept` 和 `user-agent: pi-roam-usage/0.1`，沒有 Token 或 Cookie | 輸入網址 |
| Claude | `https://api.anthropic.com/api/oauth/usage` | 該登入的存取 Token | 開啟「讀取方案額度」 |
| Codex | `https://chatgpt.com/backend-api/wham/usage` | 存取 Token、ChatGPT 帳號 ID | 同上 |
| OpenCode Go | `https://opencode.ai/zen/go/v1/usage` | 金鑰 | 同上 |

所有連線都遵守同樣的規則：

- 只在擁有者看著 Pi，或 Agent 詢問時讀取，間隔至少 5 分鐘；按「重新整理」則至少間隔 30 秒。
- 失敗後逐次延長等待，最長 1 小時。收到 HTTP 429 時，等候時間不會短於對方的要求（上限 24 小時），按「重新整理」也一樣。
- 不跟隨重新導向；逾時 15 秒；回應上限 256 KB。
- 讀取不會消耗您的方案額度。

三家供應商的網址都沒有公開文件，隨時可能變更或拒絕請求。這時頁面會說明原因，並保留上次的資料和時間，不會猜測數字。

### 2. 儀表板 JSON 格式

任何能以 `GET <網址>/api/usage` 回傳下列格式的 https 服務都可以使用。最小範例：

```json
{
  "models": [
    {
      "name": "codex",
      "display": "Codex",
      "updatedAt": "2026-01-01T08:00:00Z",
      "ok": true,
      "data": {
        "plan": "Pro",
        "rows": [
          { "label": "每週", "pct": 40, "detail": "400 / 1000", "reset_minutes": 600 }
        ],
        "reset_credits": {
          "available_count": 1,
          "credits": [
            { "title": "Weekly reset", "status": "available", "expires_at": "2026-01-15T00:00:00Z" }
          ]
        }
      }
    }
  ]
}
```

**服務（`models[]`）**

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `name` | 是 | 服務代號，不可重複 |
| `display` | | 顯示名稱；省略時使用 `name` |
| `updatedAt` | | 資料時間（ISO 8601） |
| `ok` | | `false` 表示最近一次抓取失敗，會標示為舊資料 |
| `data` | | 物件，或內容相同的 JSON 字串 |
| `data.plan` | | 方案名稱 |

**額度（`data.rows[]`）**

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `label` | 是 | 額度名稱，原樣顯示 |
| `pct` | 與 `detail` 擇一 | 已使用的百分比，0 到 100 |
| `detail` | 與 `pct` 擇一 | 補充數字，例如 `400 / 1000` |
| `reset_minutes` | | 距離重置的分鐘數，從伺服器回應時起算；0 視為未知 |
| `reset_day` | | 只知道日期時使用 `YYYY/MM/DD`，優先於 `reset_minutes` |
| `reset_label` | | 供應商的原文；沒有 `reset_minutes` 時顯示 |

**重置券（`data.reset_credits`）**

| 欄位 | 說明 |
| --- | --- |
| `available_count` | 可用張數；`credits` 是空的時候以此為準 |
| `credits[].title` | 名稱；常見的英文名稱會顯示為中文 |
| `credits[].status` | 只計入 `available` |
| `credits[].expires_at` | 到期時間（ISO 8601），可省略；已過期的不顯示 |

- 已知會發放重置券的 `codex`、`grok` 和 `zai` 若沒有 `reset_credits`，會顯示「未取得資料」，不會當成 0 張。
- 不認識的欄位會忽略，格式不對的資料會略過。`host` 和錯誤訊息收到後立即捨棄，不會儲存、顯示或交給 Agent。
- 如果快取了回應，`reset_minutes` 會有等同快取時間的誤差。

### 3. Agent 工具

兩個工具都不需要參數，只能讀取，可以在 Pi 的「設定」→「Usage」分別停用。

| 工具 | 回傳 |
| --- | --- |
| `tboydar__usage__tools__limits` | `{ plans, note }`：各方案的 `limit`、`usedPercent`、`leftPercent`、`resetsAt`、`readAt`、`problem` |
| `tboydar__usage__tools__dashboard` | `{ services, readAt, note }`：各訂閱的 `plan`、`limits`、`resetVouchers`、`updatedAt`、`stale` |

`resetVouchers` 是 `{ known, count, items: [{ title, expiresAt }] }`。`known: false` 表示不知道有幾張，不是 0 張。時間都是 UTC。

### 4. 給其他外掛程式

- 安裝了 `local.details` 時，會在它的工作階段詳細資訊面板加上「方案額度」。
- `contract.ts` 匯出頁面使用的型別與介面，只有 Pi 的擁有者能存取。0.x 版期間可能變更。

### 5. 資料存在哪裡

| 資料 | 位置 |
| --- | --- |
| 儀表板網址、讀取開關、每小時的 Token 與費用 | 此 Pi 的資料庫 |
| 額度、重置券和訂閱資料 | 只在記憶體中，重新啟動後清除 |
| 登入 Token | 由 Pi 保管；只在查詢當下使用，不另外儲存 |

## 請留意

- **儀表板的內容可能是公開的。** 本外掛程式不支援需要登入的儀表板；知道網址的人是否看得到，由您的儀表板決定。
- 費用以 API 價格計算，不是訂閱方案的實際帳單，也不包含您在其他應用程式的用量。
- 側欄的「Usage」是整部 Pi 共用的項目名稱，Pi 不支援翻譯，因此維持英文。

## 開發

需要 Node.js 26.15.1 以上。

```sh
npm install
npm run check
npm test
```

安裝了 Chrome 或 Chromium 時，測試也會在真實瀏覽器中執行。測試資料都是虛構的，不會連到外部。

## 來源與授權

[MIT](LICENSE)。原始程式 © 2026 Jan Bureš，取自 [`b8b2aee`](https://github.com/jan-bures/pi-roam-plugins/commit/b8b2aee)，並保留原作者的提交記錄；後續修改 © 2026 tboydar。Pi Roam 是相依套件，本專案不包含它的檔案。產品名稱與商標屬於各自的擁有者。
