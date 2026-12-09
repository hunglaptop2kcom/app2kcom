# 2KCom ERP (Cloudflare Workers Edition)

Ứng dụng web quản lý bán lẻ, kho linh kiện, sửa chữa (POS & ERP) tích hợp đồng bộ đa thiết bị thời gian thực (WebSocket), sao lưu dữ liệu và Telegram Bot.

## Kiến trúc triển khai trên Cloudflare

- **Frontend:** React + Vite + Tailwind CSS + PWA, phục vụ qua **Cloudflare Workers Static Assets** (`dist/`).
- **Backend & WebSocket:** **Cloudflare Workers** (`worker/index.ts`) + **Durable Objects SQLite** (`worker/ErpDurableObject.ts`) lưu trữ tài khoản, phiên đăng nhập, trạng thái đồng bộ ERP, thiết bị kết nối, bản sao lưu và cấu hình Telegram.
- Worker dùng tên `2kcom-erp` trên Cloudflare và bật `workers.dev`. Với subdomain hiện tại, URL sau khi deploy là `https://2kcom-erp.hunglaptop-2kcom.workers.dev`.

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

Sau khi deploy, mở URL `workers.dev` của Worker trong **Workers & Pages -> 2kcom-erp -> Settings -> Domains & Routes**. Để dùng tên miền riêng, thêm domain đã được quản lý trong Cloudflare tại mục này; tài khoản cần có zone tương ứng. Nếu chưa có zone, URL `workers.dev` vẫn dùng trực tiếp được.

## ID và dữ liệu cửa hàng

- Trên Cloudflare Workers, mỗi cửa hàng tạo một ID riêng; tài khoản, dữ liệu ERP, sao lưu và kết nối thiết bị được lưu tách biệt theo ID. Bản chạy bằng Node.js local hiện chưa tách backend theo ID.
- Khi tạo cửa hàng, lưu lại ID và dùng ID đó trên các thiết bị khác. Có thể quét/chia sẻ link kết nối trong mục **Kết nối nhiều thiết bị**; link đã gắn ID cửa hàng.
- Nhân viên và các chi nhánh cùng một cửa hàng dùng chung ID. Cửa hàng cũ có thể tiếp tục dùng ID `default`.

### 3. Biến môi trường (tuỳ chọn)
Trong **Settings -> Variables and Secrets** của Worker trên Cloudflare Dashboard, có thể thêm:
- `ADMIN_BOOT_PASSCODE`: Mật khẩu dự phòng cho tài khoản `admin`.
- `TELEGRAM_BOT_TOKEN`: Token bot Telegram từ `@BotFather`.
- `TELEGRAM_CHAT_ID`: Chat ID hoặc Group ID nhận báo cáo.

> **Đăng nhập lần đầu:** Tài khoản mặc định là `admin` / `admin123` (nên đổi mật khẩu ngay sau khi đăng nhập).

Trong trang cấu hình Telegram, trạng thái kết nối xác minh token bằng `getMe` và quyền truy cập Chat ID bằng `getChat`. Sau khi triển khai, lưu lại cấu hình Telegram một lần để cập nhật webhook theo ID cửa hàng; nhắn `/start` để bot trả Chat ID. Dùng nút **Gửi tin Test** để xác nhận bot thực sự gửi được tin nhắn. Không gửi Bot Token qua chat; ưu tiên lưu token dưới dạng secret của Worker.

## Ứng dụng Windows

Tải file `2KCom ERP Setup` từ mục Releases trên GitHub và chạy trình cài đặt. Bản cài đặt tự mở ứng dụng Cloudflare Worker tại `https://2kcom-erp.hunglaptop-2kcom.workers.dev`; dữ liệu và API dùng chung với ứng dụng web. Khi chạy Electron trong môi trường phát triển, ứng dụng tiếp tục dùng bản frontend `dist` local. Có thể ghi đè URL bằng tham số `--url=https://...` hoặc biến môi trường `ELECTRON_START_URL`.

## Cập nhật Web và ứng dụng Windows

- **Web/PWA:** sau khi phiên bản mới được triển khai lên Cloudflare, Service Worker kiểm tra mỗi giờ, tự tải và áp dụng bản mới. Ứng dụng cũng kiểm tra GitHub Releases định kỳ và hiển thị liên kết khi có phiên bản mới.
- **Electron/Windows:** ứng dụng kiểm tra GitHub Releases khi khởi động và mỗi 6 giờ, tự tải bản mới ở nền, rồi hiện nút **Khởi động lại & cài đặt**. Không tự thoát khi nhân viên đang làm việc; bản đã tải sẽ tự cài khi thoát ứng dụng.
- Khi phát hành bản Windows, tăng `version` trong `package.json` và tạo GitHub Release với tag trùng phiên bản (ví dụ `v1.1.0`). Workflow `Build Electron release assets` kiểm tra tag, chạy kiểm tra TypeScript, đóng gói Windows và tải lên installer, `latest.yml` cùng `.blockmap` để electron-updater dùng.
- Release `v1.0.0` hiện tại chỉ có installer, chưa có metadata cập nhật tự động. Người đang dùng bản này cần cài thủ công một lần bản đầu tiên có updater; các bản tiếp theo sẽ cập nhật tự động.

## Chạy thử trên máy cá nhân (Local)

```bash
npm install
npm run dev:cf
```
Hoặc chạy server Node truyền thống:
```bash
npm run dev
```
