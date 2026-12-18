# HPC Lab 運算資源

東海大學高效能計算實驗室的 GPU、實體機與機房叢集彙整網站。資料來自實驗室網站的兩個公開 API：

- 算力監控 https://hpclab.thu.edu.tw/gpus（`/api/gpus`，即時遙測）
- 運算基礎設施 https://hpclab.thu.edu.tw/infrastructure（`/api/cluster-status`，盤點快照）

這兩個 API 沒有開放跨網域讀取，所以網站不直接連線，而是讀 GitHub 定期重建的 `data.js`。

## 檔案

- `index.html`、`app.js`、`data.js`：網站本身，純靜態，不用任何套件。頁面用網址的 `#` 切換：`#overview`、`#gpus`、`#clusters`、`#machines`、`#about`。
- `build/fetch_api.py <資料夾>`：抓兩個 API，存成 `api-gpus.json`、`api-cluster-status.json`。
- `build/build_data.py <api-gpus.json> <api-cluster-status.json> <data.js>`：產生 `data.js`。

## 網站與自動更新

網址：https://ctyangthu.github.io/hpclab-resources/

資料分兩段更新：

1. **GitHub 重建 `data.js`，大約每 10 分鐘一次。** `.github/workflows/pages.yml` 每次部署完，就觸發下一次執行；下一次先在 `refresh-timer` 環境等 10 分鐘（環境的 wait timer，不占用 runner），再抓 API、部署。
2. **開著的頁面每分鐘檢查一次 `data.js`。** 有比較新的資料就直接重畫，不重新載入，也保留篩選；頁面在背景時暫停，切回來再檢查。資料超過 45 分鐘沒更新時，首頁會標成延遲，標題也不再寫「此刻」。

部署時機：

- **接力**（上面的第 1 段）：抓不到資料就不部署，網站保留上一次的內容，接力照常繼續。建置或部署失敗時接力會停，等排程重新接上。
- **排程**：只當備援。cron 寫的是每 30 分鐘，但 2026-12-17～18 實測每 3～7 小時才跑一次，所以不能只靠它。
- **推送到 main、在 Actions 頁按 Run workflow**：馬上部署；抓不到 API 時改用 repo 裡的 `data.js`。

調整與停止：

- 改間隔：repo 的 Settings → Environments → refresh-timer → Wait timer。
- 停止更新：Actions 頁 → Deploy to GitHub Pages → Disable workflow，並取消正在等待的那一次。
- 公開 repo 連續 60 天沒有新的 commit，GitHub 會自動停用有排程的 workflow，接力也會跟著停。到 Actions 頁按 Enable workflow，再按一次 Run workflow 就能恢復。

部署時重新產生的 `data.js` 不會寫回 repo，所以 repo 裡的 `data.js` 只是備用資料。

想做到秒級即時，要由實驗室的伺服器替兩個 API 加上 `Access-Control-Allow-Origin: https://ctyangthu.github.io`，頁面才能直接讀。

## 在本機更新資料

```bash
python3 -I build/fetch_api.py raw
python3 -I build/build_data.py raw/api-gpus.json raw/api-cluster-status.json data.js
```

本機預覽：`python3 -m http.server 4202`，再開 http://localhost:4202/。

## 計算規則

- GPU 張數與標稱顯存以實體主機計算；VM 直通的 GPU 不重複計算。只當顯示用的卡（GeForce 210、Intel 內顯）不列入。
- 「運算中」是 GPU 使用率達 20%；「顯存被佔住」是使用率低於 20% 但顯存用了一半以上。
- 標稱顯存用 GB（規格容量），已用顯存用 GiB（驅動回報值）。
