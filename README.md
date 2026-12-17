# HPC Lab 運算資源

東海大學高效能計算實驗室的 GPU、實體機與機房叢集彙整網站。資料來自實驗室網站的兩個公開 API：

- 算力監控 https://hpclab.thu.edu.tw/gpus（`/api/gpus`，即時遙測）
- 運算基礎設施 https://hpclab.thu.edu.tw/infrastructure（`/api/cluster-status`，盤點快照）

這兩個 API 沒有開放跨網域讀取，所以網站不直接連線，而是帶著擷取當下的 `data.js`。

## 檔案

- `index.html`、`app.js`、`data.js`：網站本身，純靜態，不用任何套件。頁面用網址的 `#` 切換：`#overview`、`#gpus`、`#clusters`、`#machines`、`#about`。
- `build/fetch_api.py <資料夾>`：抓兩個 API，存成 `api-gpus.json`、`api-cluster-status.json`。
- `build/build_data.py <api-gpus.json> <api-cluster-status.json> <data.js>`：產生 `data.js`。

## 網站與自動更新

網址：https://ctyangthu.github.io/hpclab-resources/

`.github/workflows/pages.yml` 在三種情況下部署：

- **推送到 main**：抓 API 產生新的 `data.js`。抓不到時，改用 repo 裡的 `data.js`。
- **排程**：每 30 分鐘一次（台北時間每小時 07 分、37 分）。抓不到資料就不部署，網站保留上一次的內容。GitHub 的排程常會延後，有時延後好幾個小時。
- **手動**：在 Actions 頁按 Run workflow。

部署時重新產生的 `data.js` 不會寫回 repo，所以 repo 裡的 `data.js` 只是備用資料。

公開 repo 連續 60 天沒有新的 commit，GitHub 會自動停用排程。停用前 GitHub 會寄信通知，到 Actions 頁按 Enable workflow 就能恢復。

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
