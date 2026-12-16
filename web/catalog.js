export const catalogue = [
  {id:'tree',name:'Thiên Dung',type:'Đại cổ thụ',desc:'Cành uốn quanh thân già, rễ chống toả theo tán.',method:'Mạng mạch dẫn và trường mô gỗ',study:'Đường mạch nối rễ, thân và cành. Tỉa một nhánh để xem tán đổi, hoặc dùng Đục thân để mở một hốc gỗ cục bộ.',phase:'Sinh trưởng'},
  {id:'plant',name:'Trúc Liên',type:'Dị thảo',desc:'Gân lá đỡ từng nếp gấp, chồi vươn thành đài hoa.',method:'Mạng dẫn và phiến mô khép kín',study:'Quan sát từ dưới phiến lá và thay đổi kỳ sinh trưởng để so sánh mầm, lá và hoa.',phase:'Sinh trưởng'},
  {id:'fantasy',name:'Vân San Hô',type:'Sinh cơ huyền ảo',desc:'Mang lọc xoắn theo trục, hứng hơi ẩm giữa trời.',method:'Mạng dẫn và gờ mô xoắn',study:'Nhìn dọc trục sinh trưởng để thấy các phiến lọc giữ khoảng hở quanh tua cảm thụ.',phase:'Sinh trưởng'},
  {id:'rock',name:'Ngọc Khuyết',type:'Khối địa chất',desc:'Khe rỗng mở qua những nếp đá vôi bị phong hoá.',method:'Trường áp lực phân tầng và Surface Nets',study:'Đưa mặt cắt qua vòm đá hoặc đục mặt ngoài để thấy các lớp bên dưới.',phase:'Phong hoá'},
  {id:'mineral',name:'Tụ Tinh',type:'Cụm khoáng vật',desc:'Mặt ngọc kết tinh quanh mạch lộ giữa nền đá.',method:'Kết tinh theo các mặt Wulff',study:'Đổi kỳ kết tinh và nhìn ngang để thấy các mặt tinh thể cạnh tranh không gian phát triển.',phase:'Kết tinh'},
  {id:'cliff',name:'Vân Nhai',type:'Đại vách',desc:'Thớ đá nén thành vai vách, xô lệch ở đường đứt gãy.',method:'Trường địa tầng uốn nếp và Surface Nets',study:'Bay dọc chân vách, tới gần nếp uốn rồi kiểm tra sự liên tục của các lớp trong mặt cắt.',phase:'Phong hoá'},
  {id:'dense',name:'Bích Tuyền',type:'Thảm sinh thái',desc:'Các tầng rêu, lá và nấm chen giữa những hốc đá ẩm.',method:'Trường tuf vôi và sinh thái bám nền',study:'Quan sát thực vật bám vào các hốc ẩm. Đục một phần nền để thấy sinh cảnh thay đổi.',phase:'Hình thành'}
];
export const modes=[
  {id:'beauty',name:'Tự nhiên',icon:'leaf',help:'Màu và bề mặt vật chất dưới ánh sáng tiêu chuẩn.'},
  {id:'clay',name:'Đơn sắc',icon:'clay',help:'Cùng một chất mờ, không vân và không màu bề mặt.'},
  {id:'density',name:'Mật độ',icon:'density',help:'Mật độ vật chất tương đối tại bề mặt. Vùng xám không có dữ liệu.'},
  {id:'network',name:'Cấu trúc',icon:'network',help:'Mạng mạch sinh trưởng hoặc đường giao các địa tầng.'},
  {id:'cut',name:'Mặt cắt',icon:'cut',help:'Trượt mặt cắt theo chiều sâu mẫu. Nhìn từ phía trước để quan sát tiết diện.'}
];
export const find=id=>catalogue.find(c=>c.id===id);
export const living=id=>['tree','plant','fantasy'].includes(id);
export const pick=(n,digits=2)=>Number(n).toLocaleString('vi-VN',{maximumFractionDigits:digits});
export const lengthLabel=n=>Math.abs(n)>=1000?pick(n/1000,2)+' km':Math.abs(n)<1?pick(n*100,1)+' cm':pick(n,1)+' m';
export const volumeLabel=n=>n>=1e9?pick(n/1e9,3)+' km³':n>=1e6?pick(n/1e6,2)+' triệu m³':n<.001?pick(n*1e6,2)+' cm³':n<1?pick(n*1000,2)+' l':pick(n,2)+' m³';

