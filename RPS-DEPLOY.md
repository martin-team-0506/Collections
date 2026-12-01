# 剪刀石頭布雙人對戰部署

1. 在 Render 建立 Blueprint，選擇 `martin-team-0506/Collections` 與包含本變更的分支，使用根目錄的 `render.yaml`。Blueprint 會建立免費 Node.js Web Service。若手動建立，Root Directory 使用 `rps-server`，Build Command 使用 `npm ci --omit=dev`，Start Command 使用 `npm start`，Health Check Path 使用 `/health`。
2. 從 Render 複製服務公開網址，確認其 `/health` 回傳 `OK`。若網址不同於 `https://martin-rps-duel.onrender.com`，更新 `Rock-paper-scissors-online.html` 的 `data-server`。伺服器預設接受 `https://martin-team-0506.github.io` 的 WebSocket 連線。
3. 將變更合併至 GitHub Pages 的發布分支。用兩個瀏覽器視窗開啟原猜拳網址，建立和加入同一房間，確認雙方以按鈕或鏡頭出拳後，同步揭曉並計入裝備效果。單人模式使用原版頁面。

房間與對戰比分保存在伺服器記憶體。任一玩家離線或伺服器重啟後，雙方可重新建立房間。Render 服務使用單一執行個體。

## 本機測試

進入 `rps-server`，執行 `npm ci` 和 `npm test`。
