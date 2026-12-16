# Mô sống · Phòng tạo hình thể tích / A

Ba loài giả tưởng dưới đây là thiết kế nguyên gốc. Đây là thí nghiệm hình thái, chưa phải lời khẳng định về sinh học hoặc hệ sinh thái hoàn chỉnh.

|Họ|Quy luật riêng|Dấu hiệu cần soi|
|---|---|---|
|Thiên Dung|Rễ chống bè, mạng thân uốn chịu tải, lõi V7 đặc khi mọc tự nhiên, nhánh bốn cấp, tầng tán xen khoảng sáng, dây rủ, hoa, nấm tai và dương xỉ trên thân|Xoay ở sát gốc và soi mặt cắt để thấy lõi gỗ liền; khoảng hở giữa hai rễ vẫn là không khí. Xoay dưới vai cành và nhìn sát các cuống lá để soi mối nối. Sắc rêu đổi theo vị trí ẩm, chưa phải thảm rêu dạng sợi riêng.|
|Trúc Liên|Mầm thân củ mở vòng lá trước, nuôi thêm nhánh mang đài hoa khi đủ ẩm. Đợt hoa xếp lớp, cánh gập và nhị dần tách.|Đổi từ tuổi 0,15 đến 0,95 để thấy tiết diện, lá và hoa mới khác với phóng to mô hình. Xoay từ phía dưới để nhận ra đài, gân giữa, mặt dưới.|
|Vân San Hô|Sinh cơ lọc sương: chân neo, trục sống vặn, vòng tay hứng gió mọc lệch, mang lọc xếp đôi và tua cảm thụ. Độ ẩm đổi số vòng và độ mở.|Quan sát từ hai góc cách nhau 90° để thấy khoảng trống, độ dày và đường cong của mang, không phải lớp ảnh quay theo mắt.|

## Từ mạch đến mặt

1. `web/living-growth.js` sinh tiến trình từng trục theo họ, seed nguyên 32 bit và độ trưởng thành 0–1. Mỗi đốt có hướng, tâm, tiết diện, ước lượng mật độ và các chồi con. Nhu cầu đầu xa tích lũy về gốc, đổi lượng mô dẫn ở các đốt gần. `moisture` (0–1) và `wind` (hệ số gió) có thể truyền trực tiếp khi thử bằng mã, mặc định lấy từ seed. Độ trưởng thành trong Lab là một kỳ phân hóa từ cá thể non đến cá thể đã định hình, không phải số năm thực.
2. `web/living-skin.js` vận chuyển khung tiết diện theo tiếp tuyến, biến thiên bề rộng, gân, bạnh và độ xoắn. Khi cành đủ dài để nhô ra, vỏ trục mẹ mở cửa; đường biên cửa và vành của cành con chia sẻ lưới qua vùng trao đổi mô. Làm dịu tiếp giáp bằng khuếch tán cục bộ theo cạnh. Không tạo hốc theo điểm quan sát; ngoại lệ chủ ý của mẫu Thiên Dung bản đầu là khoang có sẵn ở ngưỡng thân trưởng thành. Cành chưa nhô hẳn hoặc không đủ chỗ tại nách không được vẽ thành một khối rời. Chế độ mạch dẫn là sơ đồ định hướng; đường giữa lá được lấy mẫu bớt cho dễ đọc.
3. `web/living-foliage.js` dành cho tán Thiên Dung: cuống nối vào vỏ tại đốt, phiến sinh từ sống giữa và hai mép, có hai mặt dày mỏng khác nhau. Hai mặt dùng cùng vị trí lấy mẫu dọc sống để không cắt xuyên nhau ở nếp cong. Không bật hoặc đổi dáng phiến khi zoom. `web/living-organs.js` sinh mô lá và hoa theo từng gốc mọc, độ mở, tuổi, bậc và hướng. Mỗi phiến có thể tích riêng với hai mặt, nếp gấp, mép liền và chóp khép. Chúng mọc lấn vào mô đỡ chứ **không** hợp Boolean toàn cây thành một khối duy nhất.
4. `web/forms.js` chuyển dữ liệu sang ba lớp lưới đánh chỉ mục, một mạng đường dẫn và phép dò; `web/living-fibres.js` thêm sắc tố và vi nổi theo khung mô. Chuyển sang vật liệu trung tính vẫn thấy lưới thật. Không đổi mô hình theo góc nhìn hay khoảng cách trong Lab.

## Thao tác và giới hạn

- `makeForm(id,{seed:1731,growth:.95,edits:[]})`, với `id` là `tree`, `plant` hoặc `fantasy`. Cùng tham số có cùng hình và thứ tự mặt trên cùng môi trường. Đơn vị vị trí là mét. Mật độ là biến tương đối của mô, không phải kg/m³.
- `sample(x,y,z)` đếm giao có hướng với các mặt kín để phân biệt khoảng rỗng và mô đặc. Số đo mật độ nội suy từ giao diện gần nhất theo tia +X trong lớp được dò, không phải ảnh chụp vi phẫu. Chỉ dò tại điểm khi yêu cầu; không dùng để quét hàng triệu mẫu mỗi khung. Sau khi chuyển mảng đồ họa cho luồng chính, bản dò riêng trong worker vẫn dùng được.
- Trong lịch V7, chế độ `Đục thân` ghi thao tác `{x,y,z,r,bud,tool:'matter'}` khi tia chạm mô thân chính Thiên Dung. Bộ sinh bỏ đúng các ô vỏ tại điểm đó, thay bằng thành và đáy khoang đặc khép chỉ mục chung với vành. Túi đục có chiều sâu cục bộ, không xuyên lõi. Bấm trên lá, rễ hoặc cành không chuyển sang tỉa; dùng lựa chọn `Tỉa mạch` cho trường hợp đó. Hoàn tác dựng lại seed/tuổi với nhật ký trước đó. Lỗ chỉ có sau tác động, giữ được sau khi tải lại ở cùng trạng thái.
- Tỉa theo khóa `bud` của đỉnh trúng trong lưới. Khóa bám vào đốt hoặc chồi đã sinh, không bám số thứ tự tam giác; tỉa đốt làm mất các nhánh đầu xa và tính lại tải. Tỉa một phiến cắt nguyên phiến đó, tỉa hoa cắt cả chồi hoa. Khi chồi chưa hình thành, thao tác không tự chuyển sang chồi khác. Nhật ký cũ chỉ có `{x,y,z,r}` dùng vị trí gần đúng, nên có thể khác lựa chọn trực tiếp bằng khóa. Khóa băm 32 bit không phải mã định danh toàn cục cho cả thế giới.
- `stats.volume` là **tổng thể tích có hướng của các vỏ** tính bằng tích hỗn hợp trên các tam giác; nơi lá hoặc rễ giao nhau có thể được đếm hơn một lần. Không dùng làm số bảo toàn khối lượng. Tỉa trong A chỉ đổi mô sống, chưa mô phỏng cành rơi, cân bằng dưỡng chất hay lịch sử sinh trưởng toàn thiên địa.
- Mặt nền là mốc đất của xưởng. Mức ép bẹt rễ thay đổi dọc rễ và theo vị trí so với mốc này. Chưa thử rễ bám theo địa tầng thay đổi hoặc cảnh rừng quần thể.

## Kiểm

`node --test tests/forms.test.mjs` kiểm cả ba họ ở nhiều seed và độ trưởng thành: dữ liệu hữu hạn, tam giác có diện tích, cạnh ghép đúng hai chiều, một mạng thân nối liền, đặc trưng Euler của thân không thủng và từng phiến khép, ảnh hưởng của ẩm và tỉa mạch, tính tái lập của lưới, lõi đặc tự nhiên và phép dò sau chuyển bộ nhớ. Các kiểm tra này không chứng minh mọi seed đều đẹp, không loại trừ mọi tự giao hay thay thế kiểm trên Safari máy thật.


`node --test tests/thien-dung.test.mjs` kiểm lõi đặc ở sáu seed/kỳ, điểm gỗ chuyển thành không khí khi đục, số nhánh không đổi, bấm nhầm vào lá không phá mô, tải lại và hoàn tác đúng hình cũ, phiến đóng có cuống xuyên nhẹ vào vỏ và mốc ngân sách của mẫu mặc định. Thuộc tính màu, pháp tuyến và tọa độ vi nổi của tán dùng số nguyên 16 bit có chuẩn hóa; vị trí, chỉ số và mã chồi không bị đổi độ chính xác.

## Diễn hóa và nhật ký mô sống

- Giao diện dùng **mốc 15–140**. Ở bộ sinh, `growth=mốc/100`; form nền trưởng thành dần tới 100. Các mốc sau 100 vẫn cập nhật vết thương và chồi mới. Đây không phải năm, tháng hay thời gian chờ ngoài đời.
- Cùng seed tái hiện cùng thân, đốt, chồi và (ở một số Thiên Dung) một biến cố thời tiết đã định. Lá non xuất hiện trước các tầng cành, Trúc Liên có lá trước hoa, Vân San Hô thêm dần trục lọc và các cặp phiến. Mốc 15 đã là cá thể non, không phải ảnh một hạt chưa nảy.
- `web/living-history.js` xác nhận mỗi tác động ở **đúng mốc đã ghi**, đối chiếu `bud` với đốt/chồi thật. Tua trước tác động thấy mô chưa cắt. Tới hoặc qua mốc mới áp dụng. Nhánh không tồn tại không bao giờ được thay bằng nhánh gần nhất. Sửa ở giữa lịch sử dùng nhánh nhật ký mới từ giao diện; các tác động trên tương lai cũ không chuyển tiếp sang lịch sử mới. Bản ghi cũ thiếu `at` vẫn được đọc theo quy tắc V2.
- **Đục lõm** giữ đáy gỗ. **Đục xuyên** chỉ áp dụng cho một đốt thân chính Thiên Dung đủ nhỏ và còn khoảng trống quanh vết. Hai miệng dùng chung chỉ số với vỏ; thành trong thông thật và cho phép tia dò qua. Vành gỗ cuộn vào khi tăng mốc nhưng không tự biến thành vết nông hay lấp kín. Nếu phần thân mang vết thật sự bị cắt đi, lỗ cũng mất theo phần gỗ ấy. Với diễn hóa V7, không seed nào tự sinh lỗ.
- **Cắt ngang** bỏ toàn bộ trục và cành phía trên đốt cắt, giữ phần gốc. Vết **Tỉa mạch** có mốc mà đã làm đứt trục thân chính Thiên Dung cũng phục hồi như một vết cắt ngang: chọn cùng chồi dẫn, không đổi công cụ hoặc mốc đã lưu. Tỉa cành/lá không áp dụng quy tắc này; vết cũ không có mốc không tự nhận một tuổi giả định. Lớp gỗ ở mặt cắt đổi sắc, mép dày lên và các chồi ngủ bên dưới sinh chồi mới với khóa khác. Sau khi tỉa thân, Trúc Liên ra chồi bên có lá non; Vân San Hô ra trục ngắn mang phiến lọc. Tỉa lá riêng không làm sống lại chính lá đã mất.
- Biến cố thời tiết chỉ cắt đúng cành đã chọn và chỉ khi cành thực sự tồn tại ở mốc đó. Không mô phỏng động lực học của một cành rơi ngoài cây, tưới/dinh dưỡng toàn hệ hay mô mềm cấp vi tế. Đây là quy luật đối chứng của ba mẫu trong Lab A.
- `tests/living-evolution.test.mjs` dò tia trên hình thật cho cả ba họ, kiểm thời điểm, sự nguyên vẹn trước vết, lõi âm/dương quanh lỗ, đặc trưng Euler, vết thu sau khi diễn hóa, đổi khóa chồi, seed có/không biến cố, bỏ mục tiêu trước biến cố và tỉa nguyên tâm. Không thay phép nghiệm thu Safari.

### Thiên Dung mọc lại thân từ chồi trội

Bản cũ chỉ mở vài chồi ngắn, dừng kéo dài khi mảng chồi đạt tuổi tối đa. Phần thân cũ không mọc lại, nhưng chồi cũng không thể thành thân mới. Từ bản này, một chồi trội dưới vết cắt giữ **cùng khóa sinh trưởng**, vươn thành trục gỗ có chóp sống, phình thêm mô, rồi sinh cành bên và tán. Gốc ghép bám đúng nơi chồi ra, dày lên theo mốc thay vì neo bằng một đoạn hẹp giả. Mặt cắt cũ vẫn đọc được. Cây không tái sinh tán cũ và không tạo thêm bộ rễ thay thế. Vết cắt tiếp theo chỉ đánh mất các chồi nằm phía trên vết; nếu thân mới vẫn gắn bên dưới thì không sinh thêm một thân trội trùng.

Mốc tác động và xem **vẫn là 15–140**. Mô mới cần khoảng 52 mốc để trưởng thành; nếu cắt quá muộn, tới 140 có thể chỉ thấy một phần quá trình. Không tự nhảy sang trạng thái trưởng thành hoặc mở thêm mốc. Tua trước mốc cắt dựng lại hình chưa cắt. Công cụ không dựng một khúc gỗ rơi riêng, và đây chưa phải mô phỏng cơ sinh học thực.

`tests/thien-dung-regeneration.test.mjs` dò đúng tia vào thân thấp của các seed đại diện, giữ khóa chồi, giữ họ rễ đã sống, kiểm lưới một thành phần có cặp cạnh kín và đối chiếu mốc trước/sau. Cảnh tán mới không có lại các đốt thân cũ đã cắt.

### Rễ sống và hồi phục Thiên Dung

- Đồng hồ tuổi sinh học ngừng tại mốc thao tác làm đứt đường rễ sống cuối cùng nối thân vào nền. Kiểm trên các đoạn rễ còn liền trong cấu trúc tại chính mốc cắt và mô thật ăn vào nền, không dựa vào tuổi trưởng thành, số rễ nhìn thấy hoặc số nhánh dán nhãn rễ. Rễ non đủ mô chạm nền vẫn có thể nuôi chồi. Gốc gỗ bị cắt nhưng không còn đường rễ không tự mọc thân mới.
- Nếu mất đường rễ sau khi đã hồi phục một phần, thân, rễ và chồi đã tạo đến mốc đó vẫn giữ lại; không tiếp tục kéo dài thân hay tạo tán. Dấu cắt và lịch sử vẫn xem và hoàn tác bình thường. Không bổ sung rễ mới, rễ giả ẩn hoặc cơ học cây đổ trong phép thử này.

### Dáng bản đầu và lịch Thiên Dung đã lưu

Với mẫu Thiên Dung mới, tùy chọn `treeBehavior:'original'` phục hồi khoang xuyên của bản đầu ở đốt 36 (hai miệng nối thật, chỉ xuất hiện khi trục chính có ít nhất 50 đốt). Hình phiến lá cận cảnh và biến cố cành theo seed giữ từ V7. Thao tác thủ công chỉ là Tỉa mạch: phần đã tỉa rời khỏi trục, không tự mọc thân thay thế hay phát triển mô hàn. Thanh Diễn hóa vẫn lưu mốc, cho xem lại trước/sau. Khoang có sẵn không phải hành động đục và không góp vào số tác động.

Các lịch từ V7 có can thiệp được đọc theo chính quy tắc cũ, không thay tool, seed, đốt hay ngày của chúng. Mẫu Thiên Dung khác hoặc mẫu mới dùng quy tắc bản đầu. Các họ vật chất khác không đổi.

### Cây non Thiên Dung đã bén rễ

Từ mốc 15, Thiên Dung bản đầu là cây con đã có rễ, không phải một hạt đang nảy. Tiết diện thân thon từ cổ rễ lên chồi đỉnh; các lứa lá thật thưa mọc trên các đốt cố định khi đầu thân kéo dài. Chồi được nối kín với lưới thân để tỉa đúng mô, không phải vật trang trí rời. Rễ non nhỏ và toả theo quạt; thân và vỏ dày, đậm dần khi lớn. Đến khoảng mốc 42 dáng nối trở lại quy luật cũ, không thay cây trưởng thành, khoang bản đầu, lịch V7 hoặc mốc tỉa. Không thêm mốc trước 15 hay mô phỏng nảy mầm.

### Model-derived end of Diễn hóa

The first visible mốc maps to the pre-existing developmental tick 15. A dated
archive event still stores the same raw tick and bud; the UI does not
renumber past actions. The visible end is no longer raw 140 or a percentage.

- The structural solver projects the complete lineage history to a proven
  settled bound and trims any unnecessary terminal plateau; an earlier pause
  does not erase a later accepted action. Undated archived edits keep their
  original replay rules. A mark with no surviving legal target or impossible
  aperture does not extend the clock.
- Classic Thiên Dung retains its deliberate old cavity and truncation-only
  manual pruning. Old V7 records keep original root-support and wound behavior
  at their historical ticks, but an extant rooted replacement can finish its
  real 52-tick maturation if it was formerly cut off by the interface at 140.
  Losing the last root still does not generate a detached stem.
- Trúc Liên: the already-mature stem stays fixed; surviving wet-side flowers
  finish their independent maturation law, at raw ticks up to 103 or 122
  depending on the surviving stalks and environment. Vân San Hô and Trúc Liên
  both retain a true organ cut by stable bud and host, even while a still-living
  apex advances its attachment ring. The clipped organ does not reappear.
- The finite endpoint reports the supplied specimen/history condition, not
  global plant senescence. Camera, wind animation and wall clock do not extend
  the structural timeline.

### Local renewal after a dated prune

Classic Thiên Dung can form one new *lateral* shoot from a viable retained ring
below a heading cut on a living branch. A collar removal, rootless piece,
primary bole cut, or a clipped leaf does not trigger a new trunk or a branch
shoot. The cut remains; the new shoot has its own recorded seed-derived
lineage, and tangent/clearance checks keep its weld out of nearby wood.
Trúc Liên may produce a side flowering stalk after a viable flower or
flowering stalk is headed; Vân San Hô can form a replacement fin on living
freed space below a near-tip fin cut or a retained headed siphon. Initial
growth stays distinct from the new organ. There is no ever-repeating rebirth
of one seed bud.
The same record deterministically waits for the viable bud, supports
rewind/undo/reload, and stops the timeline when the added shapes are stable.
An earlier corm/root loss cuts off renewal; a later cut that removes the
donor also removes the new live part attached to it. Legacy V7 tree history
is untouched; existing root-supported primary growth in the other forms
is retained.

Trúc Liên distinguishes anatomically connected juvenile roots from roots that
can already feed in the soil. A dated prune can reserve a living bud before
that contact; only rooted time feeds the existing dormancy and maturation
laws. Real root loss cancels an unattainable bud. Root research stops at the
model's saturated root anatomy (tick 100), not the visible timeline limit.
A surviving, still-fed side shoot may mature later without changing a saved
pruning date. For seed 6787 the actual soil contact starts at raw tick 74,
after the three root-supported raw-62 pruning fixtures.

### Detached living material

The optional detachment query stages supported manual, dated cuts at their
original journal ticks. It extracts the exact emitted pre-cut wood,
stalk, leaf, flower and fin triangles by their accepted tissue lineages.
Only a new section face is added along the separated fragment's actual
oriented rim. A detached organ retains the original complete material
shells. Recorded area probes, growth, edit counts, stored dates and the
retained specimen's geometry never include detached material.

Result fragments are keyed independently with their raw date, original
journal index, world-space bounds pivot and mesh material. The retained
specimen and fragments have separate groups; no geometry is serialized
into Archive. Runtime replay can rotate/translate these meshes without
refabricating a fragment at a later growth phase. Before the dated event
there is no fragment. Undefined-date legacy interventions, wind breakage
and caustic boring are not manual dated detachment.
