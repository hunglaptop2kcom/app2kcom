# 2KCom ERP Web App (Cloudflare Workers Edition)

Ứng dụng web quản lý bán lẻ, kho linh kiện, sửa chữa (POS & ERP) tích hợp đồng bộ đa thiết bị thời gian thực (WebSocket), sao lưu dữ liệu và Telegram Bot.

## Kiến trúc triển khai trên Cloudflare

- **Frontend:** React + Vite + Tailwind CSS + PWA, phục vụ qua **Cloudflare Workers Static Assets** (`dist/`).
- **Backend & WebSocket:** **Cloudflare Workers** (`worker/index.ts`) + **Durable Objects SQLite** (`worker/ErpDurableObject.ts`) lưu trữ tài khoản, phiên đăng nhập, trạng thái đồng bộ ERP, thiết bị kết nối, bản sao lưu và cấu hình Telegram.

## Hướng dẫn đưa lên GitHub & chạy trực tiếp trên Cloudflare

### 1. Đẩy code lên GitHub
```bash
git init
git add .
git commit -m "Initial commit: 2KCom ERP Web App for Cloudflare"
git branch -M main
git remote add origin https://github.com/<tai-khoan>/<ten-repo>.git
git push -u origin main
```

### 2. Kết nối GitHub với Cloudflare Workers
1. Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com/) -> chọn **Workers & Pages**.
2. Nhấn **Create** -> chọn **Import a repository** (hoặc **Connect to Git**).
3. Chọn repository GitHub vừa đẩy lên.
4. Cấu hình build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
5. Nhấn **Save and Deploy**. Cloudflare sẽ tự động đọc `wrangler.jsonc`, build frontend và deploy Worker + Durable Object.

### 3. Biến môi trường (tuỳ chọn)
Trong **Settings -> Variables and Secrets** của Worker trên Cloudflare Dashboard, có thể thêm:
- `ADMIN_BOOT_PASSCODE`: Mật khẩu dự phòng cho tài khoản `admin`.
- `TELEGRAM_BOT_TOKEN`: Token bot Telegram từ `@BotFather`.
- `TELEGRAM_CHAT_ID`: Chat ID hoặc Group ID nhận báo cáo.

> **Đăng nhập lần đầu:** Tài khoản mặc định là `admin` / `admin123` (nên đổi mật khẩu ngay sau khi đăng nhập).

## Chạy thử trên máy cá nhân (Local)

```bash
npm install
npm run dev:cf
```
Hoặc chạy server Node truyền thống:
```bash
npm run dev
```
