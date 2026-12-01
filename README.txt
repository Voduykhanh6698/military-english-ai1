MILITARY ENGLISH — BẢN CẬP NHẬT

Có 2 tệp cần chép vào đúng vị trí trong repository GitHub:
- index.html
- functions/api/ai-chat.js

Thay thế tệp cũ bằng các tệp cùng tên, giữ nguyên cấu trúc thư mục, rồi commit/push lên nhánh main. Cloudflare Pages sẽ tự build/deploy theo kết nối GitHub.

Điểm đã chỉnh:
- Sửa xung đột tên hàm khiến trò ghép cặp không chạy.
- Đưa kho từ vựng trở lại menu, thêm lọc chủ đề/trình độ, tìm kiếm và từ đã lưu.
- Chia màn hình học thành 8 mục: Trò chơi, Từ vựng, Dịch 2 chiều, Giao tiếp AI, Luyện nghe, Luyện nói, Luyện đọc, Luyện viết.
- Chuyển hội thoại AI, dịch và nhận xét bài viết sang Pages Function.

Bảo mật/cấu hình:
- Không đưa API key vào GitHub hoặc index.html.
- Trong Cloudflare Pages > Settings > Variables and secrets, đặt Secret tên chính xác OPENAI_API_KEY cho Production (và Preview nếu cần), sau đó deploy lại.
- AI vẫn cần API key có quyền gọi API và có số dư/định mức API. Gói ChatGPT Go không bao gồm tín dụng API.
