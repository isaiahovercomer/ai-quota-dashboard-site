# 全站健康巡檢與警報儀表板

每天自動檢查全部公開網站是否正常運作，記錄回應時間與安全標頭，並和前一次紀錄比較，找出效能或資安退化。

## 檔案

| 檔案 | 用途 |
|---|---|
| `health/sites.json` | 站點清單：正式網址、分類、託管平台、回滾點、預期安全標頭 |
| `scripts/site-health-check.mjs` | 巡檢程式（Node.js 18 以上，零額外依賴） |
| `health/status.json` | 最近一次巡檢結果 |
| `health/summary.md` | 簡明 Markdown 摘要 |
| `health/index.html` | 一頁式儀表板 |
| `.github/workflows/site-health-monitor.yml` | 每日排程 |

## 本機執行

```bash
node scripts/site-health-check.mjs
node --test
```

常用參數：`--sites`、`--previous`、`--out`、`--summary`、`--concurrency`、`--no-previous`（不和前一次比較）。

## 判定規則

- **異常**：HTTP 狀態碼不是預期的 200、請求失敗或逾時、缺少該站預期的安全標頭。
- **提醒（退化）**：回應時間比前一次增加一倍以上且差距至少 500 ms、回應時間超過 3000 ms、前一次有的安全標頭這次遺失、前一次有的 Service Worker 這次找不到。
- **資訊**：Service Worker 版本改變、未列入本輪優化的站點尚未設定 CSP 或 X-Frame-Options。這些只顯示在站點卡片，不算警報。
- 「一生」放在 GitHub Pages，無法送出自訂標頭，CSP 以頁面裏的 meta 標籤判定。

## 儀表板

開啟 `health/index.html` 會自動載入同目錄的 `status.json`。也可以按「載入 status.json 檔案」手動選擇其他巡檢結果。上方先列出異常與退化警報，下方可依判定、分類篩選，或搜尋站名與網址。

## 排程行為

排程每天台北時間 05:17 執行，也可手動觸發。結果以 Artifact `site-health-status` 保存 30 天，並寫入執行摘要。下一次執行會先下載前一次的 Artifact 作為比較基準；下載不到時，改用儲存庫裏的 `health/status.json`。

排程只有讀取權限，不會 commit、push 或強制推送到 main。若要把最新結果更新回儲存庫，應另開分支與 PR，經審核後合併。
