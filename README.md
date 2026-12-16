# Volumetric Micro-Matter · Kiến tạo thể tích từ vi vật chất

**§72 · Volumetric Form Lab.** Đây là phòng kiểm mẫu 3D độc lập, không phải bản thế giới mở. Không nhập mã hoặc tài sản dự án cũ.

## Dựng và kiểm từ nguồn sạch

Node 20 trở lên, không cần tải gói. Chạy `npm test`, `node qa/worker.mjs` rồi `npm run build`. Đưa **nội dung dist/** lên máy chủ tĩnh HTTPS, phục vụ .js dạng JavaScript; không mở file: trực tiếp. Cần WebGL 2 và stencil để xem mặt cắt. Các thư viện nằm trong web/vendor: Three.js 0.169.0 (MIT, khóa SHA-256 trong package.json), Newsreader và Manrope (Fontsource Variable 5.1.1, SIL OFL). Xem giấy phép cạnh từng tệp.

Build in SHA-256 của web/, package.json và tools/build.mjs, không phụ thuộc giờ dựng. Bản ở Git sạch lấy HEAD tự động. Với nguồn xuất không có .git, chỉ sau khi đối chiếu đúng nguồn mới dùng `SITE_COMMIT=<SHA-đầy-đủ> npm run build`; nếu chưa đối chiếu thì để trống. Chỉ dist/version.js được đóng dấu, không ghi ngược vào nguồn.

## Cách khám nghiệm

- Chọn một trong bảy mẫu. Thời gian tự tiến ở +1× khi mở; thanh **Tốc độ** chạy từ −200× qua 0× tới +200×. Bên trái xem ngược, giữa đứng yên, bên phải tiến. Tên trạng thái thay cho thang mốc. Tốc độ điều khiển thời gian của mẫu, không cam kết số khung vẽ; máy chậm có thể bỏ qua những trạng thái trung gian không có sự kiện. Kéo nền để xoay. Chụm/mở bằng hai ngón bắt đầu ở vùng trống, hoặc dùng nút cộng trừ hay cuộn chuột để đổi khoảng cách. Chạm để dò, chạm đúp để lấy tâm. Bay tự do bằng hai cần hoặc WASD, Q/E.
- So hình tự nhiên, khối mộc không vân, mật độ tương đối, cấu trúc và mặt cắt. Dò một điểm trên lát để kiểm tra phần đặc. Ở góc nhìn Tự nhiên hoặc Đơn sắc, chạm và kéo nhẹ mô còn liền để cảm nhận độ mềm. Với Thiên Dung, Trúc Liên và Vân San Hô, giữ Shift và kéo nút trái, hoặc giữ một ngón rồi rạch bằng ngón thứ hai. Nhả Shift hoặc kết thúc nét để giữ vết rạch trong 3 giây. Nắm hoặc nắm lại đúng phần cần lấy rồi kéo ra; giữ yên, thả sớm hoặc chọn nhầm không tách. Thả phần đang nắm để đặt. Kéo nền trống để xoay. Bích Tuyền giữ cách tỉa theo vạch và chọn đúng mô như trước; phần đá vẫn dùng Đục mẫu. Hoàn tác phục hồi tác động gần nhất.
- Nhịp tiến và lùi lấy thời gian thực trên trang, không cộng thời gian khi tab ẩn. Tất cả mẫu dừng theo diễn tiến hữu hạn của chính mẫu. Tỉa có thể mở thêm một đợt hồi phục hoặc chồi thật nếu mô còn sống; hết biến đổi thì dừng. Các mẫu đá giữ nguyên quy luật. Xem ngược không sửa lịch; muốn tỉa hoặc kéo trực tiếp mảnh đã nằm, đưa tốc độ về 0× hoặc hướng tiến. Công cụ giữ một hình hợp lệ trong lúc thao tác.
- Tác động mới tại mốc lùi thay các tác động thủ công ở những mốc phía sau. Hoàn tác khôi phục nhật ký trước đó, kể cả khi tải lại. Vết từ bản trước không có thời điểm nên không gán ngày giả. Nhật ký nằm trong trình duyệt, không có tài khoản đồng bộ. Một thao tác không đổi mẫu không được ghi đè lịch.
- Thiên Dung mới có khoang xuyên tự nhiên của mẫu đầu khi đủ tuổi, chỉ dùng **Tỉa mạch** và không mọc lại phần thân đã tỉa. Cây ở mốc 1 đã bén rễ; đây không phải giai đoạn nảy mầm. Lịch Thiên Dung đã ghi trước đó vẫn xem và hoàn tác theo cơ chế đã lưu; dùng Biến thể mới để bắt đầu theo cơ chế khôi phục.
- Ở Thiên Dung, Trúc Liên, Vân San Hô và Bích Tuyền, thao tác có mô thực vật thật sự tách ra sẽ cho thấy phần đó rơi rồi nằm trên nền trong Tự nhiên và Đơn sắc. Phần rơi không phải điểm tỉa mới. Tua về trước dấu hoặc hoàn tác thì không còn mảnh; tua về sau hay tải lại thấy tư thế đã nằm, không phát lại cú rơi. Bích Tuyền hiển thị tối đa một mảnh có chứng cứ hình học mỗi lần tác động; không tạo mảnh đá. Không có nhặt đồ, phân hủy hoặc va chạm giữa các mảnh.
- Ví dụ đường kiểm: `/?mau=rock&seed=1731&mode=cut`. Thử tree, plant, fantasy, rock, mineral, cliff, dense với mã khác và xoay nhiều phía. Mỗi lần chỉ dựng một mẫu. Hình thu nhỏ được kết xuất từ mẫu, không dùng thay cho hình 3D.
- web/forms.js: mạng dẫn sinh trưởng nuôi thân, rễ, lá và phiến mô khép kín. web/fields.js: trường áp lực, địa tầng và xói mòn trích mặt bằng Surface Nets; tinh thể mọc từ giao các nửa không gian kiểu Wulff. web/dense.js: quần thể bám theo nền ẩm. web/worker.js và wire.js chuyển dữ liệu hình học; studio.js, inspection.js và input.js phụ trách quan sát, phân lớp và thao tác.

## Nhật ký và tái lập

Bản ghi gồm mã seed, pha đã lưu và dãy thao tác có vị trí, bán kính, `at` (mốc nội bộ), mã mô/cành nếu cần và loại can thiệp. Ngày nội bộ `at` giữ nguyên, dù giao diện không còn hiện mốc. Cả bảy mẫu không còn giới hạn số lần tỉa, cắt hay đục trên cùng mã mẫu. Vẫn phải chạm vào vật chất có thể thay đổi. Lịch sử tác động giữ nguyên; cửa sổ hoàn tác và ghi chép dời mảnh là hai giới hạn riêng. Bộ nhớ và dung lượng lưu phụ thuộc vào trình duyệt. Trình tạo nhận `previewPhase` thập phân khi xem giữa hai thời điểm; tham số này không được lưu. Worker trả `stats.phase` theo yêu cầu và `stats.evolutionEnd` theo biến đổi vật chất của mẫu. Mẫu mặc định không tự mở thời kỳ tăng trưởng vô hạn. Lịch trưởng thành từ bản cũ vẫn giữ mã mô, hình và thời điểm đã thu hoặc đặt mảnh; phần tăng trưởng tự động cũ không được gia hạn ngoài lịch đã lưu. Archive.view tách thời điểm quan sát khỏi Archive.current; tua xem không gọi bộ lưu. Nhật ký cũ giữ thời điểm không rõ. Worker chỉ nhận tác động vượt qua phép kiểm thay đổi, và không xóa điểm thăm dò hiện tại khi ứng viên bị từ chối. Cùng seed, mốc, cấu hình và lịch cho cùng hình học. Khôi phục lịch đã lưu không phải mô phỏng chạy nền.

## Giới hạn nghiệm thu

Xem qa/README.md về kiểm hình học, Worker và dựng ảnh Mesa/GLES ngoài trình duyệt. Linux không đại diện cho Safari. Chưa xác nhận cảm ứng, FPS, nhiệt và bộ nhớ trên iPhone 15 Pro Max. Mở đo hiệu năng, thử xoay, bay sát, cắt, thay mẫu, xuất JSON và ghi điều kiện máy; không lấy nhịp đứng yên khi dừng vẽ để báo FPS.

Sau khi duyệt chất lượng mẫu mới mở Living Surface, chất lỏng, khí quyển và các vùng liên tục. Chưa có thế giới tích hợp, bảo toàn vật chất toàn cục hay lịch sử diễn tiến dài hạn.
