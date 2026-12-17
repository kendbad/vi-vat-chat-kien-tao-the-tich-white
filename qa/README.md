# Kiểm độc lập · Lab A

Các công cụ này không thuộc website. Từ thư mục gốc sau checkout sạch, dùng Node 24 (đã thử 24.24.0), không cần trình duyệt hay dịch vụ ngoài.

~~~sh
node --expose-gc qa/geometry.mjs
node qa/worker.mjs
~~~

- **Hình học:** bảy họ × ba seed 1731, 9109, 32129; thêm bảy phép so chữ ký giữa các seed, tổng cộng 28 nhóm. Kiểm số hữu hạn và mật độ trên đỉnh; duyệt cạnh hai phía, tam giác diện tích bằng không, thể tích có hướng, liên thông phần lõi, giao tiết diện. Mặt tinh thể dùng pháp tuyến phẳng nên được nối lại đúng các bộ 3 toạ độ Float32 trùng nhau khi kiểm, không xấp xỉ theo khoảng cách. Khoang rỗng có thể tạo thêm vỏ định hướng âm. Lá, phiến, mầm và tinh thể có thể là nhiều thể kín giao nhau, không yêu cầu toàn bộ mẫu phải là một vỏ. Không dùng tổng thể tích các lớp chồng lấn làm thể tích hợp chính xác.
- **Hiển thị:** đóng gói, chuyển các bộ đệm, dựng lại và so chữ ký vị trí–chỉ số lưới, không tính màu. Kiểm khung mẫu ở tỷ lệ 0,46 và 1,60 bằng phép chiếu đỉnh, không phải kiểm giao diện trên điện thoại. Đổi năm chế độ quan sát không làm đổi lưới. Seed đầu tiên mỗi họ kiểm thêm xoay, zoom, chuyển phi hành, tiến/lùi/ngang/lên/xuống, nhả và hãm.
- **Thay đổi vật chất:** chọn điểm theo tia từ camera, kiểm trong/ngoài, cắt hoặc tỉa mẫu thật, dựng lại từ định dạng lưu của Site trong bộ nhớ rồi hoàn tác. Kiểm đổi kỳ phát triển có thay đổi lưới. Với địa chất kiểm thêm điểm đã đục khi lấy mẫu lại ở hệ số chi tiết 0,7 và cân bằng thể tích theo sổ của bộ sinh ở độ chi tiết ban đầu. Đây không phải chuyển LOD khi bay; không chứng minh đã có lưu bền trên Safari, vận chuyển vật chất hay mô phỏng toàn thế giới.
- **Luồng xử lý:** dùng worker_threads Node để chạy tệp worker thật, kiểm truyền dữ liệu, truy vấn cũ bị loại khi đổi mẫu, đục đá và so với nhánh không có worker. Không phải Web Worker trong Safari.

## Kiểm hình bằng đường dựng thật, ngoại tuyến

Yêu cầu thêm Python 3 với Pillow, Mesa libEGL và libGLESv2 (Linux, llvmpipe, EGL surfaceless, hỗ trợ MSAA 4×). Tệp mesa.mjs gọi trực tiếp Mesa qua bộ xử lý Python chỉ dành cho mã nguồn tin cậy. Dùng chính bộ sinh, camera, scene và shader của Lab; không giả lập trình duyệt, không dựng HTML, không xử lý sự kiện chạm. Chỉ hỗ trợ tập lệnh GLES cần cho Lab, không có extension WebGL. Không dùng chi phí dựng qua bộ kiểm này để suy FPS trên máy thật.

~~~sh
node qa/matrix.mjs /tmp/matter-validation
~~~

Chạy lại mọi phép kiểm trên, dựng 35 ảnh cho 7 mẫu × 5 chế độ, 7 góc cùng camera sau khi tỉa/đục, 7 ảnh đối chiếu đường không truyền bộ đệm và 28 ảnh ở seed/góc khác (tự nhiên và đơn sắc). So 7 cặp ảnh tự nhiên từng byte trên cùng máy. Nếu thành công, summary.json ghi chỉ số và chữ ký nguồn được kiểm, evidence.json thêm SHA-256 từng tệp và ảnh dựng. Chữ ký nguồn chỉ bao phủ các tệp được nêu trong matrix.mjs, không phải mã commit Site. Nếu thay đổi các tệp đó trong khi kiểm phải chạy lại. So ảnh của hai phiên Mesa khác nhau bằng mắt, không so tuyệt đối từng byte giữa hai thiết bị.

~~~sh
node qa/render.mjs rock 1731 beauty,clay,density,network,cut,edited 768x640 .95 /tmp/rock 0,90
node qa/render.mjs all 1731 thumbnail 156x156 .95 /tmp/transparent
node qa/orbit.mjs tree /tmp/vmm-orbit 1731
ffmpeg -framerate 24 -i /tmp/vmm-orbit/%04d.png -an -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags faststart /tmp/orbit.mp4
~~~

Cuối lệnh render có thể thêm hệ số zoom và vị trí mặt cắt từ 0 đến 1. Phim 144 khung dùng camera Navigation đi vòng và tiến sát, phát 24 hình/giây do ấn định thời gian ngoại tuyến. **Không phải tốc độ render thực, clip ghi từ trình duyệt, bằng chứng iPhone hoặc nghiệm thu gameplay.** Cần đánh giá hình thái bằng mắt; lưới kín không tự bảo đảm mọi điểm nối đẹp, không tự giao hoặc không nháy. Cần kiểm trực tiếp trên Site và iPhone cho giao diện, thao tác cảm ứng, tải lại, hiệu năng và độ ổn định theo thời gian.


## Vết rạch, sẹo và tách mảnh trên trình duyệt

Sau khi có Playwright và Chromium dùng cho QA, chạy gói dựng thật trên máy trạm:

~~~sh
npm run build
CHROMIUM=/path/to/chromium node qa/wounds-browser.cjs dist
~~~

Có thể truyền danh sách ca phân cách bằng dấu phẩy ở đối số thứ ba, ví dụ
`quick,heavyExact,heavyRelease,regrip,heal`. Bộ kiểm khởi tạo Site từ bản dựng
cục bộ, gửi sự kiện CDP cảm ứng ở khung 390 × 704 và dùng Web Worker thật.
Kiểm nét sáng qua khoảng trống, vết tại mô, tỉa Thiên Dung sát thân và Trúc Liên,
nắm lại sau hơn 3 giây, cắt sâu hoặc lặp đúng vết, giữ đúng phía không rơi,
thả ngón trước khi Worker trả, Diễn hóa khép vết mà không mất sẹo, tải lại và
Hoàn tác, chuột Shift, thu phóng và loại trừ Bích Tuyền. Không thay bộ giải
mảnh khi kiểm. Đây không phải xác nhận Safari hoặc hiệu năng iPhone thật.


Ca chuyển tiếp của Black từ White V29 (b7c26ec):

- **resume, pinch, quick**: bắt đầu rê trên thân, rê bằng ngón còn lại sau khi nhấc một ngón từ thu phóng hoặc trảm. Không chạm lại.
- **blade, bladeGrip, bladeLive**: Trúc Liên 6787, quét ngang phiến trái thật. Tìm lại đúng mã chồi trên hai lưới. Đầu phiến chỉ còn trên mảnh rời, chân phiến vẫn thuộc cây. So sánh khi ngón đầu ở nền, ở đầu phiến và khi đồng hồ +1× đang tiến.
- **noHit, tapMiss, heavyExact, heavyRelease**: vệt gió 3D không phải chứng cứ tổn thương. Thời gian đứng yên không chém mạnh. Thả trước khi Worker trả kết quả không làm mảnh dính tay.
- **tests/organ-section.test.mjs** kiểm ba loài, mép kín, thể tích hai phần, nhận diện bên nắm, cuống, phát lại và chuyển pha. Thao tác trên chỉ nhằm kiểm thử tự động; chủ dự án nghiệm thu cảm giác bằng máy thật.

Ca hồi quy WebGL từ Site thử V1: `orbitSlash` (Thiên Dung) và
`orbitSlashMiss` (Trúc Liên). Ngón A đã đổi góc từ khoảng trống, vẫn giữ
và còn rê khi B bắt đầu vuốt. Camera đứng nguyên trong vệt; nhấc B rồi
rê A đúng từ tọa độ sau cùng. Nhát trúng sinh vết cục bộ; nhát hụt chỉ có
lưỡi gió. Thả A không sinh chạm đo mật độ. Không đo tốc độ dựng hình.

### Tái sử dụng vi vật chất cùng mốc

`node --test tests/organ-section.test.mjs` và `node qa/local-leaf-worker.mjs`.

Lần cắt thứ nhất xuyên kín một phiến lá/mang ở đúng mốc nguyên có thể dùng
lát bất biến đã được Worker chấp nhận: lõi, hoa, phần còn lại của tán.
Cây và mảnh vẫn đi qua bộ sinh hình chính thống, cùng world space, seed,
mốc, bud, hàng rào kiểm, mặt cắt/cap, vật liệu, mô hình rơi, vết thương và
lịch lưu. Chỉ cơ quan được tỉa sinh lại, chắp vào đúng phạm vi bộ đệm cũ,
và cập nhật đoạn mạch của nó. Mẫu có lịch cũ, mốc khác, cắt thân/nhiều lần,
hết ngân sách cache hay witness không trùng sẽ chạy đường dựng toàn mẫu.

Cache giữ tối đa một snapshot Worker (25 MiB trần ước lượng, không giữ
scene GPU cũ). Đối chứng chuyển đúng source ba loài qua hai Worker độc
lập: một bên chấp nhận mốc chuẩn, một bên từ chối mốc rồi dựng toàn mẫu.
So geometry/index/attributes/groups, chất liệu, thống kê, điểm dò và dư
lịch mảnh. Log thời gian tô pô trong Worker không phải FPS hay iPhone.

Đường nhanh CPU này vẫn chuyển đầy đủ bộ đệm tới renderer. Chưa phải cổng
D của thiên địa đa cấp; bước sau là bản vá theo cơ quan hoặc vùng có
revision, checksum, journal và đường quay về dựng đầy đủ.
