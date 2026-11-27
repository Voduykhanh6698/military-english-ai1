# MILITARY ENGLISH · AI Voice

## Tính năng
- Nói bằng micro (nhận dạng giọng nói của trình duyệt)
- AI trả lời bằng tiếng Anh
- Phụ đề tiếng Việt dễ hiểu
- Gợi ý sửa câu
- Nghe lại câu AI
- Nghe tự động sau phản hồi (bật/tắt)
- Dùng Netlify Function để giữ API key ở phía máy chủ

## Triển khai Netlify (không dùng Netlify Drop đơn file)
1. Giải nén gói này.
2. Tạo repository GitHub mới hoặc cập nhật repository `military-english` hiện tại.
3. Đưa `index.html`, `netlify.toml` và thư mục `netlify/functions/ai-chat.mjs` lên repository.
4. Trên Netlify, kết nối repository GitHub và chọn deploy.
5. Vào Site configuration / Environment variables (hoặc Environment variables trong Project configuration).
6. Thêm biến `OPENAI_API_KEY` với API key của bạn. Không đặt key trong HTML.
7. (Tùy chọn) Thêm `OPENAI_MODEL` = `gpt-4.1-mini`.
8. Deploy lại.
9. Mở website bằng Chrome trên Samsung, cấp quyền microphone.
10. Mở MILI Tutor → AI Voice trực tiếp → Bắt đầu nói.

## Lưu ý
- Nhận dạng giọng nói (`SpeechRecognition`) phụ thuộc trình duyệt/phiên bản và thường cần internet.
- Đọc câu tiếng Anh dùng giọng có sẵn trên thiết bị (`SpeechSynthesis`).
- API OpenAI tính phí riêng theo mức sử dụng; gói ChatGPT không bao gồm API.
- API key phải được giữ trong biến môi trường Netlify.
- Không hỗ trợ hội thoại realtime dạng ngắt lời hoàn toàn; đây là phiên nói-lắng nghe từng lượt.
