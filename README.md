# DriveQuizizz — 600 Câu Hỏi Sát Hạch Lái Xe Cơ Giới Đường Bộ (2025)

🌐 **Bản web trực tuyến (GitHub Pages):** https://zck1412.github.io/Car-driving-B/

Ứng dụng web mô phỏng giao diện luyện tập tương tác **Quizizz**, trích xuất nguyên bản toàn bộ **600 câu hỏi** và **318 hình ảnh minh họa gốc** từ tài liệu Bộ Công An — Cục Cảnh sát giao thông (Hà Nội - 2025).

## Cách chạy trên máy tính (Offline)

- **Cách 1 (khuyên dùng):** Nhấp đúp file `start.bat` — tự động khởi chạy server và mở trình duyệt tại `http://localhost:8766`.
- **Cách 2 (dòng lệnh):**
  ```powershell
  cd D:\Antigravity\Projects\lai-xe-600-quizizz
  python server.py --port 8766 --open
  ```

## Tính năng chính
- **Luyện tập kiểu Quizizz (đầy đủ 600 câu):** 4 ô đáp án màu đặc trưng, phím tắt `1`–`4`, đếm ngược thời gian (hoặc bật chế độ học không giới hạn giờ), điểm thưởng tốc độ & chuỗi combo, hiệu ứng âm thanh, phóng to ảnh gốc trực tiếp.
- **Thi thử theo hạng GPLX:** Đề tổng hợp từ 6 chương cho **Hạng B (30 câu / 20 phút)**, **Hạng C1 (35 câu / 22 phút)**, **Hạng C (40 câu / 24 phút)**, và **Hạng D1–D (45 câu / 26 phút)**.
- **Luyện 318 câu có hình ảnh**, **Luyện theo 6 chương** (180 / 25 / 58 / 37 / 185 / 115 câu), **Ôn lại các câu hay sai** (lưu trên `localStorage`), và **Tra cứu nhanh 600 câu & đáp án**.

## Cấu trúc thư mục
```text
lai-xe-600-quizizz/
├── scripts/            # Script trích xuất nguyên bản PDF -> JSON & PNG
├── web/                # Giao diện web (HTML/CSS/JS), data/questions.json và 318 ảnh PNG
├── tests/              # Kiểm thử toàn vẹn dữ liệu & hình ảnh
├── docs/               # Tài liệu kiến trúc
├── server.py           # Localhost server (Python chuẩn, không cần thư viện ngoài)
├── start.bat           # File khởi chạy 1 chạm trên Windows
└── README.md
```
