# Kiến trúc DriveQuizizz (600 Câu Hỏi Sát Hạch Lái Xe 2025)

```mermaid
flowchart LR
    PDF["PDF gốc 186 trang (CSGT 2025)"] --> Extract["scripts/extract_pdf.py"]
    Extract --> JSON["web/data/questions.json (600 câu nguyên văn)"]
    Extract --> Images["web/images/cau_*.png (318 ảnh gốc)"]
    JSON --> Web["web/index.html + styles.css + app.js"]
    Images --> Web
    Server["server.py (localhost:8766)"] --> Web
    Web <--> LS["localStorage (lai_xe_600_quizizz_progress_v1)"]
```

## Quy ước dữ liệu
- **Bảo toàn nguyên văn:** Toàn bộ nội dung câu hỏi và các phương án trả lời được trích xuất trực tiếp từ văn bản PDF, đáp án đúng xác định theo đường gạch chân gốc.
- **Bảo toàn hình ảnh:** 317 câu đơn ảnh trích trực tiếp từ ảnh nhúng gốc trong PDF; Câu 362 (2 ảnh + nhãn `1` `2`) dựng từ vùng PDF ở độ phân giải 3x DPI để giữ nguyên bố cục và chú thích.
- **6 Chương đúng tài liệu:**
  - Chương I: Câu 1–180 (180 câu)
  - Chương II: Câu 181–205 (25 câu)
  - Chương III: Câu 206–263 (58 câu)
  - Chương IV: Câu 264–300 (37 câu)
  - Chương V: Câu 301–485 (185 câu)
  - Chương VI: Câu 486–600 (115 câu)
