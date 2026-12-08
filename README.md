# 🌸 櫻羽艾瑪（伺服器櫻花樹機器人）

> 粉絲自製，與《魔法少女ノ魔女裁判》官方無關；角色圖片版權屬於原作，這裡不附頭像。其他魔女在 [witch-bots](https://github.com/shioneko404/witch-bots)。

和大家一起養一棵櫻花樹。不比誰最活躍，只看有沒有人被落下。

## 怎麼運作

- 每個人每天在伺服器說的第一句話，會讓櫻花多開一朵（每人每天只算一次）。
- 至少 2 個人來過的日子，樹就長大一天：🌰 種子 → 🌱 發芽 → 🌿 幼苗 → 🪴 小樹 → 🌳 櫻花樹 → 🌸 大櫻花樹 → 🌸 百年櫻 → ✨ 千年櫻
- 連續冷清 3 天，樹會有點寂寞、慢慢倒退（不會掉階段）。
- 樹的圖片是程式畫的，每個伺服器的樹形都不一樣（用伺服器 ID 決定）。
- （選用）在開放聊天的伺服器 @艾瑪 或回覆她，她會用原作的口吻跟你聊天，見下方「聊天」。

## 指令

| 指令 | 誰能用 | 說明 |
|---|---|---|
| `/sakura` | 所有人 | 看這個伺服器的櫻花樹、今天來了幾個人、還差幾天長大 |
| `/sakura-setup channel 頻道` | 管理伺服器 | 每天早上 8 點在這個頻道發「櫻花日記」 |
| `/sakura-setup react 開啟` | 管理伺服器 | 每個人每天的第一句話，艾瑪要不要按一朵 🌸 |
| `/sakura-setup off` / `status` | 管理伺服器 | 停發日記／查看設定 |

## 架設

照 [共通架設教學](https://github.com/shioneko404/witch-bots#共通架設教學nodejs-的機器人) 做，這隻要注意：

- **特權 Intent**：不用開（櫻花樹只看「誰今天說過話」，不讀訊息內容）；要用聊天功能才需要開 Message Content Intent。
- **邀請權限數字**：`274878024768`（看頻道、發訊息、嵌入連結、附加檔案、加反應、在討論串發言）
- `.env` 只要填 `DISCORD_TOKEN`（聊天功能的設定見下方）。
- 畫圖用的 `@napi-rs/canvas` 會在 `npm install` 時自動下載，不用另外裝。

## 聊天（選用）

填了 Gemini API 金鑰，艾瑪就能在你指定的伺服器聊天：有人 @艾瑪 或回覆她的訊息時，她會參考頻道最近的對話（6 小時內、最多 15 則），用原作的個性回話。

- 人設在 `chat/persona.md`；白名單外、今天額滿、忙不過來時的固定台詞在 `chat/lines.json`。想改口吻直接改這兩個檔。
- 金鑰到 [Google AI Studio](https://aistudio.google.com/apikey) 申請，填在 `.env` 的 `GEMINI_CHAT_API_KEY`（其他選項看 `.env.example`）。預設模型 `gemini-3.5-flash-lite`，2026 年 12 月實測一則大約 0.001 美元。
- 只在 `WITCH_CHAT_GUILDS` 列出的伺服器聊天，每個伺服器每天最多 `WITCH_CHAT_DAILY_CAP` 句（預設 100）。其他伺服器 @她只會回一句「這裡沒開放」，不會呼叫 AI、不會花錢。
- 要到 Developer Portal → Bot 打開 **Message Content Intent**（沒填金鑰就不需要）。
- 同時架好幾隻魔女、想讓她們共用每日上限和白名單，就填 `WITCH_CHAT_REDIS_URL`。白名單會改存在 Redis 的 `wc:guilds`，可以用 [典獄長](https://github.com/shioneko404/warden-guide-bot) 的 `/聊天開關` 管理。
- 聊天內容會送到 Google Gemini。用免費方案的話，Google 可能拿這些內容改進產品，記得在你的隱私權政策寫清楚。

## 資料

每個伺服器的樹齡、每天來過的人數存在 `sakura.json`。當天說過話的成員 ID 也會暫存在裡面（只用來讓每人每天只算一次，隔天就清空），不記訊息內容。設定存在 `guildConfig.json`。聊天也不保存訊息內容，只記每個伺服器當天聊了幾句。

## 授權

MIT
