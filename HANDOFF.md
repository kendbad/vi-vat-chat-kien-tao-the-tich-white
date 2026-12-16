# Vi Vật Chất · White | Bàn giao Lab A V22

Bản đưa lên GitHub đầu tiên là ảnh chụp nguồn của [Site V22](https://volumetric-micro-matter.hmgw88p5dz.chatgpt.site/), không mang theo lịch sử Git cũ. Commit nguồn bên Sites: `421df00a206b3066f51e5123e4a2d62060f48207`. SHA của commit GitHub khác vì đây là kho mới.

- 140 tệp gốc gồm `web/`, `tools/`, `tests/`, `qa/`, `docs/`, `package.json`, `README.md` và `.gitignore`. Bổ sung duy nhất tài liệu này. Cấu hình `.openai/` gắn riêng với Site không cần để dựng và không phát hành trong kho.
- 7 mẫu độc lập. Chọn [Thiên Dung](https://volumetric-micro-matter.hmgw88p5dz.chatgpt.site/?mau=tree&seed=1731) hoặc [Trúc Liên](https://volumetric-micro-matter.hmgw88p5dz.chatgpt.site/?mau=plant&seed=6787) để kiểm thao tác. Tỉa, tua ngược, tua tiến, dời mảnh đã rơi, tải lại và hoàn tác. Lịch sử nằm trong trình duyệt, không đi theo mã nguồn.
- V22 có mảnh thực vật rơi và dời trực tiếp; **chưa** có va chạm đầy đủ giữa các mảnh. Thử nghiệm va chạm V23 chưa được duyệt, không nằm trong bản này. Chưa nghiệm thu cảm ứng, FPS, bộ nhớ và nhiệt trên iPhone 15 Pro Max thật.

## Từ checkout sạch

Dùng Node.js 20+ (đã kiểm với 24.24.0) và npm. Không cần cài thêm gói, tải tài nguyên hay cung cấp token để dựng và kiểm. Mã Three.js và phông chữ cùng giấy phép nằm trong `web/vendor/`.

```sh
git clone https://github.com/kendbad/vi-vat-chat-kien-tao-the-tich-white.git
cd vi-vat-chat-kien-tao-the-tich-white
npm test
node qa/worker.mjs
npm run build
```

Kết quả: **67 tệp** trong `dist/`. Ở bản nhập V22, trường `sha256` do lệnh build in ra phải là `928faea6b1183208516b683befe9475e7a06bc00fd5ed5d2c94dd5a1a6e1abc5`. SHA này bao gồm `web/`, `package.json` và `tools/build.mjs` trước khi đóng dấu. Xem [README](README.md) và [công cụ kiểm bổ sung](qa/README.md).

Mặc định, bản dựng từ Git sạch in mã commit GitHub vào `dist/version.js`. **Chỉ khi tái lập nguyên V22**, sau khi xác nhận checkout sạch và các mã dưới đây trùng khớp, chạy:

```sh
test -z "$(git status --porcelain)" &&
test "$(git rev-parse HEAD:web)" = d648f786e01ebdc76614bd94669667130d48d067 &&
test "$(git rev-parse HEAD:package.json)" = b466ba4df236e53789518bc20543599475f594ac &&
test "$(git rev-parse HEAD:tools/build.mjs)" = ca370599a7cadb045ff2a29210ffd4778b1ef755 &&
SITE_COMMIT=421df00a206b3066f51e5123e4a2d62060f48207 npm run build
```

## Kiểm và phát hành

Xem cục bộ bằng `python3 -m http.server 8080 --bind 127.0.0.1 --directory dist` rồi mở `http://127.0.0.1:8080/`. Cần WebGL 2. Khi đã duyệt đúng commit, phục vụ **nội dung** `dist/` tại gốc máy chủ HTTPS tĩnh, giữ nguyên thư mục con và kiểu JavaScript cho tệp `.js`. Không đưa cả checkout lên máy chủ tĩnh. Đối chiếu `/version.js` với bản dựng và kiểm 7 mẫu qua đường `/`. Việc đẩy mã lên GitHub không tự xuất bản Site.
