# 全站健康巡檢與警報儀表板

每天自動檢查全部公開網站是否正常運作，記錄回應時間與安全標頭，並和前一次紀錄比較，找出效能或資安退化。

## 檔案

| 檔案 | 用途 |
|---|---|
| `health/sites.json` | 站點清單：正式網址、分類、託管平台、回滾點、預期安全標頭 |
| `scripts/site-health-check.mjs` | 巡檢程式（Node.js 18 以上，零額外依賴） |
| `health/status.json` | 最近一次巡檢結果 |
| `health/history.json` | 每日巡檢快照 |
| `health/trend.js` | 趨勢圖座標計算 |
| `health/summary.md` | 簡明 Markdown 摘要 |
| `health/index.html` | 一頁式儀表板 |
| `.github/workflows/site-health-monitor.yml` | 每日排程 |

## 本機執行

```bash
node scripts/site-health-check.mjs
node --test
```

常用參數：`--sites`、`--previous`、`--out`、`--summary`、`--concurrency`、`--no-previous`（不和前一次比較）、`--history`（指定歷史檔）、`--no-history`（不讀寫歷史檔）。

## 判定規則

- **異常**：HTTP 狀態碼不是預期的 200、請求失敗或逾時、缺少該站預期的安全標頭。
- **提醒（退化）**：回應時間比前一次增加一倍以上且差距至少 500 ms、回應時間超過 3000 ms、前一次有的安全標頭這次遺失、前一次有的 Service Worker 這次找不到。
- **資訊**：Service Worker 版本改變、未列入本輪優化的站點尚未設定 CSP 或 X-Frame-Options。這些只顯示在站點卡片，不算警報。
- 「一生」放在 GitHub Pages，無法送出自訂標頭，CSP 以頁面裏的 meta 標籤判定。

## 儀表板

開啟 `health/index.html` 會自動載入同目錄的 `status.json`。也可以按「載入 status.json 檔案」手動選擇其他巡檢結果。上方先列出異常與退化警報，下方可依判定、分類篩選，或搜尋站名與網址。

## 歷史紀錄與趨勢

歷史紀錄以台北日期區分，每日重複巡檢會覆蓋當日快照。以最新快照日期為基準，保留最近 30 天，最多 30 筆。總覽下方顯示全站平均回應時間與警報次數，各站卡片可展開回應時間與狀態走勢。歷史檔缺失或損毀時，儀表板仍可顯示目前狀態。

## 排程行為

排程每天台北時間 05:17 執行，也可手動觸發。巡檢以前一次儲存庫裏的 `health/status.json` 為比較基準，並將摘要寫入執行摘要。只有在 main 上由排程或手動觸發時，才會將 `health/status.json` 與 `health/history.json` 提交並推送回 main；不再使用 Artifact。若更新衝突或推送失敗，會略過該次更新及部署。成功推送或資料沒有變動時，會在同一個 workflow 部署最新 main；部署前會檢查 Cloudflare 的兩個 repository secrets，缺少時會在執行摘要提醒並略過。一般 main 推送也會先測試再部署；兩種部署共用鎖，並以最新 main 的提交打包所有已追蹤檔案。
