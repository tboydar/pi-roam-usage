# Usage

正體中文說明在[專案首頁](https://github.com/tboydar/pi-roam-usage#readme)。

How much of your Claude, Codex and OpenCode Go plans is used and when the limits reset, your own usage dashboard with
its reset vouchers, and what Pi itself used per day and model. A page inside the coding app (in the sidebar under
Global, or as a tab beside a chat), a small figure in the title bar, a section in the session details panel when
`local.details` is installed, and two tools for agents. In English and Traditional Chinese (zh-TW).

## Plan limits

Off until an owner turns on **Read plan limits** on the Usage page. While it is on, Pi's server sends each sign-in's
access token to that sign-in's own provider, and nothing else:

| Plan | Address | Beside the token |
| --- | --- | --- |
| Claude (subscription) | `https://api.anthropic.com/api/oauth/usage` | |
| Codex (ChatGPT) | `https://chatgpt.com/backend-api/wham/usage` | the ChatGPT account id the token names |
| OpenCode Go | `https://opencode.ai/zen/go/v1/usage` | |

- These addresses are undocumented and may change or refuse. The page then says "Unavailable" with the reason, and
  keeps the last reading with its time. No number is ever guessed.
- Reading makes no model request. A provider is asked at most every 5 minutes, only while an owner has Pi open and
  visible or an agent asks; after a failure it waits longer each time (up to an hour), and after HTTP 429 at least as
  long as the provider says, Refresh included.
- The token comes from the model provider's published `authorize`, as for a model request, and lives in memory for one
  request. Pages, agents, logs and errors get percents, times and a fixed reason.
- A provider with an address, header or key of its own (Configure, `models.json`) is not asked.
- The request names itself `pi-roam-usage`. Anthropic may answer 429 to clients that aren't Claude Code; the plugin
  doesn't pose as it.
- Grok, ChatGPT (API sign-in), GitHub Copilot and Kimi are listed as "Doesn't report limits". Grok has an address, but
  only for requests posing as the Grok CLI.

## Your usage dashboard

Optional. An owner enters the https address of a dashboard at the foot of the Usage page; there is none by default, and
then nothing is asked. Pi's server reads `<address>/api/usage`, and the page shows:

- **Reset vouchers**: resets a provider gave you to use by hand, the first to expire first, marked in their last 7 days.
  They are only shown. Nothing here redeems one. "Not known" is said apart from "None left".
- **Other subscriptions**: each service's plan, limits, resets and how old its data is. What a dashboard failed to
  refresh is marked as old.

The request is a plain `GET` with `accept` and `user-agent: pi-roam-usage/0.1`: no token, no cookie, nothing about you.
It is asked as gently as the providers are (every 5 minutes at most, longer after a failure), follows no redirect, waits
15 seconds at most and takes at most 256 KB. The dashboard's `host` and error texts are dropped on arrival.

### Dashboard JSON

Any server that answers this will do. Unknown fields are ignored, and what is missing or odd is left out, never guessed.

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
        "rows": [{ "label": "Weekly", "pct": 40, "detail": "400 / 1000", "reset_minutes": 600 }],
        "reset_credits": {
          "available_count": 1,
          "credits": [{ "title": "Weekly reset", "status": "available", "expires_at": "2026-01-15T00:00:00Z" }]
        }
      }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `name` | required: the service's id, one of a kind |
| `display`, `data.plan` | its name and plan as shown |
| `updatedAt` | when its data was read (ISO 8601) |
| `ok` | `false`: the last try failed, and this is an older reading |
| `data` | an object, or the same as JSON in a string |
| `rows[].label` | required: the limit's name |
| `rows[].pct` | percent used, 0 to 100; without it `detail` is needed |
| `rows[].detail` | more than the percent says, such as `400 / 1000` |
| `rows[].reset_minutes` | minutes until the reset, counted from this answer; 0 is "not known" |
| `rows[].reset_day` | `YYYY/MM/DD` when only the day is known; goes before `reset_minutes` |
| `rows[].reset_label` | the provider's words, shown when there is no `reset_minutes` |
| `reset_credits.available_count` | vouchers left; used when `credits` is empty |
| `reset_credits.credits[]` | `title`, `status` (only `available` ones count), `expires_at` (ISO 8601, optional) |

For `codex`, `grok` and `zai`, which are known to give vouchers, a missing `reset_credits` is shown as "Not known".

## Used by Pi

Tokens and API-price cost per model and day for 24 hours, 7 and 30 days, from each conversation's own ledger (Durable's
`pi.usage`: answers, compactions, cache refreshes, tools and subagents). A session's worker reports its ledger while the
session runs, so no session is woken. The ledger has no dates: counting starts when the plugin is installed, and what a
conversation used before is not shown. A cache refresh after a run counts at the conversation's next request.

## For agents

`tboydar__usage__tools__limits({})` answers `{ plans, note }`: per plan its limits (`limit`, `usedPercent`, `leftPercent`,
`resetsAt`), `readAt` and a `problem` when there is no fresh reading. Only the providers the session's agents may use.

`tboydar__usage__tools__dashboard({})` answers `{ services, readAt, note }`: per service its `plan`, `limits`,
`resetVouchers` (`known`, `count`, `items` with `expiresAt`), `updatedAt` and `stale`. Both tools only read, and each has
its own switch in Pi's Settings → **Usage**.

## Origin

Split from [jan-bures/pi-roam-plugins](https://github.com/jan-bures/pi-roam-plugins) (`usage`, at commit `b8b2aee`), MIT,
© 2026 Jan Bureš. Not affiliated with that project, with Earendil, the makers of Pi Roam, or with any provider.
