# Google Drive 雲端備份設定指南

本文說明如何設定 Google Drive 自動備份功能，讓系統的證件檔案與資料庫能備份至 Google Drive 雲端。

---

## 步驟一：建立 Google Cloud 專案

1. 前往 [Google Cloud Console](https://console.cloud.google.com/)
2. 點選上方的專案選擇器，選擇「新增專案」
3. 輸入專案名稱（例如：`insurance-backup`），點選「建立」
4. 確認已切換至新建的專案

---

## 步驟二：啟用 API（兩個）

### 2a. 啟用 Google Drive API
1. 在 Google Cloud Console 左側選單，點選「API 和服務」>「程式庫」
2. 搜尋 `Google Drive API`
3. 點選搜尋結果中的「Google Drive API」
4. 點選「啟用」

### 2b. 啟用 Cloud Vision API（用於 AI 證件辨識）
1. 同樣在「程式庫」頁面，搜尋 `Cloud Vision API`
2. 點選搜尋結果中的「Cloud Vision API」
3. 點選「啟用」

> **費用說明：** Cloud Vision API 每月前 1,000 次免費，超過後每 1,000 次 $1.5 美元。以每月處理幾十位照服員的證件，完全在免費額度內。

回到原步驟繼續：
1. 在 Google Cloud Console 左側選單，點選「API 和服務」>「程式庫」
2. 搜尋 `Google Drive API`
3. 點選搜尋結果中的「Google Drive API」
4. 點選「啟用」按鈕

---

## 步驟三：建立 Service Account（服務帳戶）

1. 在左側選單，點選「API 和服務」>「憑證」
2. 點選上方「建立憑證」>「服務帳戶」
3. 填寫服務帳戶名稱（例如：`drive-backup`）
4. 點選「建立並繼續」
5. 角色可以略過（不需要額外角色），點選「繼續」
6. 點選「完成」

---

## 步驟四：下載 JSON 金鑰

1. 在「憑證」頁面，找到剛建立的服務帳戶
2. 點選服務帳戶的 Email 進入詳細頁面
3. 切換到「金鑰」分頁
4. 點選「新增金鑰」>「建立新金鑰」
5. 選擇「JSON」格式，點選「建立」
6. 瀏覽器會自動下載一個 JSON 檔案，請妥善保管

> 金鑰檔案內容大致如下：
> ```json
> {
>   "type": "service_account",
>   "project_id": "your-project-id",
>   "private_key_id": "...",
>   "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
>   "client_email": "drive-backup@your-project-id.iam.gserviceaccount.com",
>   "client_id": "...",
>   ...
> }
> ```

---

## 步驟五：建立並分享 Google Drive 資料夾

1. 登入你的 Google Drive（使用組織的 Google 帳號）
2. 建立一個新資料夾，名稱為 `愛長照保險系統備份`
3. 在該資料夾上按右鍵 >「共用」
4. 將服務帳戶的 Email（例如：`drive-backup@your-project-id.iam.gserviceaccount.com`）加為「編輯者」
5. 點選「傳送」

> 服務帳戶的 Email 可以在下載的 JSON 金鑰中的 `client_email` 欄位找到。

---

## 步驟六：在系統中設定

### 方法一：透過管理介面設定（建議）

1. 進入系統的「系統備份」頁面
2. 在「Google Drive 雲端備份」區域，點選「上傳 Service Account 金鑰」
3. 打開下載的 JSON 金鑰檔案，複製全部內容
4. 貼上至輸入框，點選「儲存金鑰」
5. 看到「已連線」表示設定完成

### 方法二：手動放置金鑰檔案

1. 將下載的 JSON 金鑰檔案重新命名為 `google-service-account.json`
2. 放置到專案根目錄的 `config/` 資料夾中
3. 路徑應為：`config/google-service-account.json`
4. 重新載入系統備份頁面，確認顯示「已連線」

---

## 使用方式

設定完成後，可以使用以下功能：

| 功能 | 說明 |
|------|------|
| **同步所有證件** | 將所有已上傳的證件檔案同步至 Google Drive |
| **備份資料庫** | 將目前的資料庫檔案上傳至 Google Drive |
| **自動同步** | 新上傳的證件會自動同步至 Google Drive（背景執行） |

### Drive 資料夾結構

系統會自動建立以下資料夾結構：

```
愛長照保險系統備份/
├── 證件/
│   ├── 王小明_A123456789/
│   │   ├── 身分證正面_20260408.jpg
│   │   ├── 身分證反面_20260408.jpg
│   │   └── 居服員證_20260408.jpg
│   └── 李大華_B234567890/
│       └── ...
└── 資料庫備份/
    ├── insurance_20260408_120000.db
    └── ...
```

---

## 注意事項

- **金鑰安全**：`config/google-service-account.json` 已加入 `.gitignore`，請勿將金鑰提交至版本控制
- **儲存空間**：Google Drive 免費帳戶有 15GB 限制，如有大量檔案請考慮使用 Google Workspace
- **API 配額**：Google Drive API 每日有請求次數限制，一般使用不會超過
- **同步記錄**：同步狀態記錄在 `data/drive-sync.json`，刪除此檔案將重新同步所有檔案
