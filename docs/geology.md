# Địa chất và kết tinh • Giai đoạn A

Bốn mẫu nền, cùng đơn vị mét, trục +Y hướng lên. Tất cả hình và trường đều sinh bằng mã tại chỗ. Không lấy lưới hay ảnh bề mặt từ dự án khác.

## Hai quy luật độc lập

- **Ngọc Khuyết**: dao động trầm tích, lệch tầng và độ bền khác nhau để lại gờ. Tăng phong hoá làm đường rửa trôi mở thành khoang xuyên qua thân. Có thể nhìn vào từ cạnh bên và đi qua khoảng rỗng. Không ghép đá con quanh một đường tròn.
- **Vân Nhai**: cùng phương pháp trường thể tích nhưng điều kiện khác: nâng khối, trượt hai họ khe, rãnh đứng cắt qua lớp uốn, phần bở ở chân và mặt lộ sụp trước. Bỏ những mẩu không đủ tiết diện bám. Tham số là diễn tiến tạo vách gồm cả nâng và phong hoá, không phải số năm.
- **Bích Tuyền**: bậc tuf vôi hình thành quanh nền ẩm. Lớp sống trong dense.js dò trực tiếp cao độ, độ ẩm, khe khoáng và hướng mặt. Trường nền không tự nhận là một hệ dòng chảy.
- **Tụ Tinh**: hạt chọn điểm bám ưu tiên vùng quá bão hoà. Các mặt tinh thể đẩy ra với tốc độ phụ thuộc hướng, tuổi và điều kiện tại gốc, bị giới hạn bởi mặt kết thúc và hạt lân cận. Miền giao của các nửa không gian xác định hình đa diện lồi, vật liệu và phép dò. Không dùng một lăng trụ thu phóng. Khi đục, nhát cắt có thể làm lộ mặt tách hoặc làm rời cả hạt nếu mất chỗ bám.

Cả hai quy luật là mô hình tạo hình giả tưởng. Không phải giải phương trình ứng suất địa chất, hoá học bão hoà, nhiệt động học hay định tuổi tự nhiên.

## Dữ liệu, hiển thị và kiểm

- geomatter.js sinh trường dấu dương là phần rắn; độ lớn không phải khoảng cách Euclid. geohistory.js phân giải góc nhập nhằng theo độ kết dính và giữ thành phần rắn liên kết chính. geosurface.js đặt một đỉnh trong mỗi ô cắt mặt, từ trung bình các giao điểm dấu. Vết đục được áp **trước** khi lấy mặt. Lỗ kín có thể có mặt trong riêng.
- geocrystal.js cắt tuần tự các miền phát triển, thống nhất đỉnh chung trước khi xuất pháp tuyến riêng từng mặt. Vết đục ở nền dùng thể tích hình cầu; tinh thể tách theo mặt. Các mặt trùng được gộp để không tính hai lần. Khi tạo lại mẫu đã cắt, điểm mọc gốc lấy từ nền chưa bị tác động.
- geoskin.js tính màu từ thành phần, ẩm, hướng mặt, độ hở và ánh sáng. Độ nhám và độ dốc vi mô theo tọa độ khối cố định, lọc theo kích thước điểm ảnh. Vi nhám nhỏ hơn bước lưới chỉ là đóng góp quang học, không tự tạo va chạm. Mặt cắt là **sơ đồ**: vị trí dựa trên stencil của vỏ, màu và vân cho thấy toạ độ nếp uốn và mạch. Không dùng màu tiết diện để suy ra khối lượng.
- makeField(id, {seed, growth, edits, detail}) trong fields.js trả về object, structure, stats, recipe và sample(x,y,z). sample kiểm tra phần rắn, loại vật liệu và mật độ tương đối; không cần đọc lại bộ đệm GPU. surfaceY(x,z), normalAt và materialAt trả dữ liệu **nền**, không gồm tán sinh thái hay đỉnh tinh thể. surfaceY chỉ trả mặt trên cùng hoặc NaN, vì thế nếu có hang thì phải dùng sample theo 3D. Kiểm giao cắt từng điểm chưa thay thế kiểm va chạm khối chuyển động.
- restoreField(JSON.parse(JSON.stringify(result.recipe))) phục dựng địa chất, không phụ thuộc camera hay dữ liệu hình tạm. Dùng generate khi cần cả lớp sống. Bản lưu UI do archive.js giữ theo mẫu, không phải cơ sở dữ liệu cho thế giới. detail chỉ phục vụ kiểm đổi độ phân giải; không thay độ chi tiết theo khoảng cách khi duyệt mẫu.
- Thể tích nền ước lượng từ số mẫu đặc nhân thể tích ô; độ phân giải khác có sai số khác. Phần mất vật chất tính từ các ô chưa bị trừ trước đó, kể cả mảnh rời. Thể tích tinh thể là tổng thể tích đa diện cắt, **không phải** tích phân hợp chính xác toàn khối: chân cắm trong nền và vùng giao giữa hạt có thể đếm chồng. Chưa có mô phỏng vận chuyển, lắng đọng lại vật chất hay cân bằng khối lượng thế giới.
- Chạy `node --test tests/fields.test.mjs` để kiểm các ca: thành phần nội khối, đổi hạt/tuổi, cắt, đục trùng, tổng thể tích, phát lại, đổi độ phân giải, nảy hạt độc lập với nền và tách tinh thể. `node qa/geometry.mjs rock,cliff,mineral,dense 1731,9109,32129` kiểm thêm tô-pô và đường truyền worker. Bộ dựng Mesa dùng đo hình cục bộ, không chứng thực FPS hay tương thích iPhone.

## Diễn hóa của từng mẫu (Lab A)

- **Ngọc Khuyết:** vật chất mềm lùi dọc đường thấm, khoang nối xuyên khối, trong khi nếp uốn cũ vẫn ở cùng tọa độ. Tăng tiến trình không trộn lại seed, dựng lại dáng lớn ngẫu nhiên hay sơn thêm một vùng rỗng giả.
- **Vân Nhai:** giai đoạn đầu nâng khối nhanh hơn xẻ rãnh; về cuối độ nâng bão hòa nhưng các khe yếu vẫn mở, bậc chân lùi. Mở khe dùng cùng hệ cao độ, mạch và liên kết vật chất; không thêm hiệu ứng nứt đè lên vỏ.
- **Tụ Tinh:** các mầm có thời điểm xuất hiện, diện tiến ra và bề rộng khác nhau, nhưng giữ một điểm bám và một miền nhận khoáng cố định theo seed. Một số seed có vỡ mặt sớm khi đủ thon và chịu sức căng; chẳng hạn seed 32129 mở mặt tách vào mốc 81, còn seed 1731 không có lần vỡ lịch. Khi cắt mất hạt đích trước đó, không chuyển sự kiện tự nhiên sang một hạt khác.
- **Bích Tuyền:** phần nền giữ đúng dạng V2 trong chế độ diễn hóa của thảm. Thay đổi sinh thái và mốc tác động riêng do dense.js xử lý trên mặt nền thật.

Dấu người dùng mới có `at` (phần trăm nguyên theo mốc đang quan sát) và tâm/bán kính theo mét. Kéo về trước dấu chỉ xem trạng thái khi dấu chưa xảy ra; kéo trở lại tái dựng bằng cùng dữ liệu. Dấu không có `at` của bản cũ còn hợp lệ. Chi tiết thô có thể sai số thể tích ô, nhưng không đổi đối tượng tinh thể đã cắt: tâm nảy hạt dùng nền có độ phân giải chuẩn. Mỗi lần đục có hiệu lực khi thật sự chạm vật chất tại mốc đó; tinh thể đang chưa thành hình không bị một nhát đục trước vào không khí lấy làm đích. Dấu khoét giữ chỗ theo tọa độ và mặt tách giữ hạt gốc, không trượt theo camera. Thể tích mất tự nhiên được ghi riêng với thể tích mất do người dùng.

Đây là mô hình diễn biến xác định theo seed và lịch sử, không phải mô phỏng địa kiến tạo theo thời gian thật, cân bằng vật chất thế giới, khí quyển hay động lực dòng chảy. Giai đoạn A không mở Lab B. Bộ test có thêm tuyến trước–lúc–sau dấu, độ phân giải khác, thử nhát đục trong không khí, sự kiện rạn có/không và dạng mặc định; xem `tests/fields.test.mjs`.

## Điểm dừng của quy luật vật chất

**Điểm dừng không phải giới hạn của nút Diễn hóa.** Mốc nội bộ của hồ sơ cũ giữ nguyên; mốc 15 cũ hiển thị thành mốc 1. Ngọc Khuyết lùi theo một đợt nước thấm hữu hạn; nâng ở Vân Nhai kết thúc trước khi đợt nước xẻ khe kết thúc; Tụ Tinh kết tinh trong một đợt cấp khoáng và có thể rạn ở mốc riêng. Kết quả trả `stats.evolutionEnd` từ lịch kết thúc những nguồn tác động đó, kể cả mốc rạn còn chờ. Với mẫu hiện có, hình vẫn đổi từ mốc nội bộ 99 sang 100 rồi ổn định; chạy đồng hồ qua mốc đó không làm các mô hình tự mọc hay xói thêm. Xem, lưu, hoặc phát lại một dấu đục có ngày khác không thay đổi lịch vật chất tự nhiên. Muốn đá đổi tiếp phải có quy luật tác động tiếp theo, không phải kéo dài thang mốc.

## Cơ sở tham khảo phương pháp

- [MERL • Surface Nets](https://merl.com/publications/TR99-24) — họ phương pháp lấy mặt từ biên dữ liệu thể tích. Mã này dùng giao điểm cạnh, không chép cài đặt tham khảo hay giải lặp đúng phương pháp trong bài.
- [USGS • Geology of Arches National Park](https://www.usgs.gov/geology-and-ecology-of-national-parks/geology-arches-national-park) — quan hệ giữa khe nứt, mức bền của đá, xói mòn và hình dạng vòm. Ngọc Khuyết không mô phỏng một địa danh thật.
- [Tổng quan về tạo hình tinh thể Wulff](https://pmc.ncbi.nlm.nih.gov/articles/PMC12869523/) — ý tưởng tốc độ phụ thuộc định hướng; tham số dùng ở đây do nhóm tự dựng.
