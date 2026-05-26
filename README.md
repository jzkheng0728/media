# media

純前端 MediaPipe 表情辨識示範頁面。

## 功能
- 透過瀏覽器攝影機擷取即時影像
- 使用 MediaPipe FaceLandmarker 偵測表情
- 依照辨識結果用語音提示回饋

## 本機啟動
1. 在專案根目錄執行：
   `python3 -m http.server 8000`
2. 在手機或瀏覽器開啟：
   `http://localhost:8000`
3. 點擊「開啟攝影機」，授權相機權限後即可使用

## 注意事項
- 建議使用 Chrome / Edge / Safari 最新版本
- 手機需允許瀏覽器存取相機
- 語音播放依賴瀏覽器的 `SpeechSynthesis` API