# HPC Lab 運算資源

東海大學高效能計算實驗室的 GPU、實體機與機房叢集彙整網站。資料來自實驗室網站的兩個公開 API：

- 算力監控 https://hpclab.thu.edu.tw/gpus（`/api/gpus`，即時遙測）
- 運算基礎設施 https://hpclab.thu.edu.tw/infrastructure（`/api/cluster-status`，盤點快照）

頁面優先由瀏覽器直接讀這兩個 API（每 15 秒），需要實驗室的伺服器開放跨網域讀取，見「開啟即時更新」。讀不到時，改用 GitHub 定期重建的 `data.js`。

## 檔案

- `index.html`、`app.js`、`transform.js`、`data.js`：網站本身，純靜態，不用任何套件。頁面用網址的 `#` 切換：`#overview`、`#gpus`、`#clusters`、`#machines`、`#about`。
- `build/fetch_api.py <資料夾>`：抓兩個 API，存成 `api-gpus.json`、`api-cluster-status.json`。
- `transform.js`：把兩個 API 的 JSON 轉成網站用的資料，頁面與下面的產生程式共用，計算規則只寫在這裡。
- `build/build_data.js <api-gpus.json> <api-cluster-status.json> <data.js>`：用 Node 產生 `data.js`。

## 網站與自動更新

網址：https://ctyangthu.github.io/hpclab-resources/

資料分兩段更新：

1. **GitHub 重建 `data.js`，大約每 6 分鐘一次。** `.github/workflows/pages.yml` 每次部署完，就觸發下一次執行；下一次先在 `refresh-timer` 環境等 5 分鐘（環境的 wait timer，不占用 runner），再抓 API、部署。
2. **開著的頁面每分鐘檢查一次 `data.js`。** 沒有即時連線時才用。有比較新的資料就直接重畫，不重新載入，也保留篩選；頁面在背景時暫停，切回來再檢查。資料超過 45 分鐘沒更新時，首頁會標成延遲，標題也不再寫「此刻」。

部署時機：

- **接力**（上面的第 1 段）：抓不到資料就不部署，網站保留上一次的內容，接力照常繼續。等待中的執行固定用它建立時的程式版本，所以推送新的 commit 後，流程會取消舊的等待、重排一次。建置或部署失敗時接力會停，等排程重新接上。
- **排程**：只當備援。cron 寫的是每 30 分鐘，但 2026-12-17～18 實測每 3～7 小時才跑一次，所以不能只靠它。
- **推送到 main、在 Actions 頁按 Run workflow**：馬上部署；抓不到 API 時改用 repo 裡的 `data.js`。

調整與停止：

- 改間隔：repo 的 Settings → Environments → refresh-timer → Wait timer。
- 停止更新：Actions 頁 → Deploy to GitHub Pages → Disable workflow，並取消正在等待的那一次。
- 公開 repo 連續 60 天沒有新的 commit，GitHub 會自動停用有排程的 workflow，接力也會跟著停。到 Actions 頁按 Enable workflow，再按一次 Run workflow 就能恢復。

部署時重新產生的 `data.js` 不會寫回 repo，所以 repo 裡的 `data.js` 只是備用資料。

## 開啟即時更新（實驗室伺服器）

瀏覽器只有在 API 的回應帶有下面這個標頭時，才准許頁面讀取：

```
Access-Control-Allow-Origin: https://ctyangthu.github.io
```

兩個 API 本來就公開，這個標頭只是准許這個網址的網頁讀它們，不會多開放其他資料。下面兩種做法擇一，設定好之後網站不用改，頁面會自己切成即時。

**做法一：Express（建議，只影響這兩個 API）。** 加在這兩個路由之前：

```js
app.use(['/api/gpus', '/api/cluster-status'], (req, res, next) => {
  res.set('Access-Control-Allow-Origin', 'https://ctyangthu.github.io');
  next();
});
```

**做法二：ingress-nginx 的 annotations（會套用到該 Ingress 的所有路徑）。** 從回應標頭推測前面是 ingress-nginx，請先確認：

```yaml
nginx.ingress.kubernetes.io/enable-cors: "true"
nginx.ingress.kubernetes.io/cors-allow-origin: "https://ctyangthu.github.io"
nginx.ingress.kubernetes.io/cors-allow-methods: "GET, OPTIONS"
nginx.ingress.kubernetes.io/cors-allow-credentials: "false"
```

兩種不要同時用，標頭重複時瀏覽器會拒絕。檢查是否生效（應該只印出一行）：

```bash
curl -sD - -o /dev/null -H "Origin: https://ctyangthu.github.io" https://hpclab.thu.edu.tw/api/gpus | grep -i access-control-allow-origin
```

頁面的行為：

- 算力監控每 15 秒讀一次，和實驗室自己的監控頁相同；機房盤點 10 分鐘讀一次。頁面在背景時暫停。
- 連線中斷超過 1 分鐘，就退回 `data.js`，並繼續重試；恢復後自動接回即時。
- 從沒連上過（伺服器還沒開放）時，每 5 分鐘再試一次。這時瀏覽器主控台會出現 CORS 錯誤，屬於正常。

## 在本機更新資料

```bash
python3 -I build/fetch_api.py raw
node build/build_data.js raw/api-gpus.json raw/api-cluster-status.json data.js
```

本機預覽：`python3 -m http.server 4202`，再開 http://localhost:4202/。

## 計算規則

- GPU 張數與標稱顯存以實體主機計算；VM 直通的 GPU 不重複計算。只當顯示用的卡（GeForce 210、Intel 內顯）不列入。
- 「運算中」是 GPU 使用率達 20%；「顯存被佔住」是使用率低於 20% 但顯存用了一半以上。
- 標稱顯存用 GB（規格容量），已用顯存用 GiB（驅動回報值）。

### 總務處設備

四台 DGX Spark、一台 MIC-743 和一台 Windows 工作站由總務處的系統回報，實驗室的後端再併入 `/api/gpus`（`source` 是 `thu-ga`，地點是「總務處」），合計也已經算進去。所以本站不必另外讀總務處的 API，也不需要它的金鑰；再讀一次會重複計算。

- `util` 是對外占用率，不是 GPU 使用率，頁面上標成「占用率」。運算中與顯存被佔改用來源給的 `busy`、`memoryHeld`，不套用 20% 的規則。
- `memoryType` 是 `unified` 的 GPU 顯示統一記憶體容量，不列入標稱顯存；這部分已計入記憶體合計。
- 資料逾期時，實驗室的 API 把動態值清成 `null`，頁面顯示「狀態未確認」，只留設備清冊。
