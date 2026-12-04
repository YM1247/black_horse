# 公開系列賽

## 公開網址

系列公開頁使用 `?series={publicCode}`，目前模擬賽的固定網址代碼為 `SIM2026`。後台系列首頁會顯示可複製連結及可下載的 QR Code。

單場頁仍使用 `?event={eventCode}`。由公開系列頁進入單場時不需要管理 token；系列中的單場賽事若設為未公開，觀眾無法讀取。

## 公開投影

私人系列設定保存在 `series/{seriesId}`，只允許管理員讀取。公開頁不直接讀取此文件，而是讀取安全投影：

```text
publicSeries/{publicCode}
  publicCode
  name
  description
  isPublic
  events[]
    id
    name
    eventCode
    judgeCount
    doubleElimination
  sourceSeriesId
  sourceRevision
  updatedAt
  clientUpdatedAt
```

管理後台登入並收到系列或賽事公開狀態更新後，會重建投影。只有「系列場次設定仍存在、對應賽事文件已建立、賽事 `isPublic=true`」三個條件同時成立的場次會出現在 `events`。投影不包含選手、比分、內部 audit 或版本資料。

若系列 `isPublic=false`，文件可以保留供重新開放，但 Firestore Rules 會拒絕觀眾讀取。觀眾也不能列出整個 `publicSeries` collection，只能用已知代碼取得單一公開文件。

## 排名資料流

公開頁先訂閱系列投影，再分別訂閱投影列出的公開單場賽事。系列排名直接使用管理頁共用的 `buildSeriesStandings`：

1. 未公開場次不在投影內，因此完全不下載、不顯示、不計分。
2. 公開但尚未完賽的場次顯示狀態及單場連結，但不累加積分。
3. 公開且已完賽的場次依單場排名積分累計。
4. 完賽更正或版本回復更新單場文件後，公開系列頁會由即時訂閱自動重新計算，不保存另一份可能過期的排行榜。

## 公開畫面排名版型

- `?series={publicCode}` 預設開啟排名，首場完賽前顯示公布提示。底部「排名」與「單場賽事」各有獨立網址（`view=ranking`、`view=events`），支援重新整理及瀏覽器上一頁。
- 手機每列先顯示比賽名與總積分，下方列出常用打師名及雙欄單場積分。桌面表格將總積分放在選手欄旁，各站分數往右排列。兩種版面都能用比賽名或常用打師名搜尋。
- 黑馬記念的常用打師名來自 11/21 輔大積分賽「現場簽到用」的常用打師名與比賽名欄。依比賽名去除首尾空白後，與第一場公開名單逐筆比對，28 位參賽選手全部吻合。`src/data/blackHorseCommonNames.json` 以公開選手編號保存常用打師名，讓往後換比賽名的選手仍可被搜尋。此表為本次匯入的快照，新名單需另行核對更新。沒有對照的選手只顯示比賽名。

## 離線狀態

當瀏覽器離線或 Firestore 回傳快取資料時，公開系列頁會顯示醒目警告、最後更新時間及重試按鈕。快取內容只供查看，不會被當成新的排行榜資料寫回雲端。
