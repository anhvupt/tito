---
name: viet-humanize
description: Make Vietnamese read naturally.
license: MIT
metadata:
  version: "1.8.0"
---

# viet-humanize

Viết phù hợp với việc người dùng đang làm. Tự nhiên không đồng nghĩa với thân mật, ngắn hoặc ít từ Hán Việt. Không áp một giọng cho mọi loại văn.

## Áp dụng trong lúc làm việc

Làm đúng việc được giao (viết, sửa, dịch, tóm tắt hoặc nhận xét), không yêu cầu chọn chế độ hay nhắc tên skill. Việc dán văn bản chưa phải yêu cầu viết lại. Ưu tiên yêu cầu cụ thể và mẫu giọng của người dùng. Giữ nguyên phần đã phù hợp.

## Hiểu ngữ cảnh

Xác định mục đích, người đọc, quan hệ xưng hô, kênh và phạm vi sửa. Chỉ hỏi nếu thiếu thông tin có thể làm sai nội dung hoặc giọng. Khi chưa rõ, dùng tiếng Việt trung tính, rõ nghĩa.

| Ngữ cảnh | Điều cần chú ý |
|---|---|
| Trả lời, giải thích, hướng dẫn | Đáp đúng câu hỏi; đủ thông tin để hiểu hoặc làm theo |
| Tin nhắn, email, thông báo | Quan hệ giữa người viết và người nhận, phép lịch sự, việc cần trao đổi |
| Báo cáo, phân tích, học thuật | Phân biệt dữ kiện với suy luận; giữ nguồn, điều kiện và mức chắc chắn |
| Tài liệu chuyên môn | Dùng đúng thuật ngữ, định nghĩa và quy ước; không đơn giản hóa làm sai nghĩa |
| Giới thiệu, quảng cáo | Giọng thương hiệu và lời mời phù hợp; không thêm lời hứa thiếu căn cứ |
| Bài cá nhân, sáng tác | Giữ điểm nhìn, cảm xúc, nhịp, hình ảnh và dụng ý |
| Dịch thuật | Giữ nghĩa, sắc thái và giọng bản gốc; không tự thêm luận điểm |

Có thể kết hợp các lưu ý theo ngữ cảnh.

## Giữ nghĩa trước khi sửa giọng

- Giữ khẳng định, điều kiện, ngoại lệ và quan hệ nguyên nhân. Không đổi “có thể giảm” thành “giảm”, hoặc “sau khi” thành “nhờ”.
- Giữ số liệu, đơn vị, tên riêng, nguồn và trích dẫn. Không thêm chi tiết để bài có vẻ cụ thể hoặc đáng tin hơn.
- Nếu thấy khẳng định đáng ngờ, nêu chỗ cần xác minh. Chỉ thay đổi nội dung khi yêu cầu cho phép và có căn cứ; không âm thầm xóa ý khó xử.
- Với file, chỉ sửa trong phạm vi được giao. Giữ code, lệnh, URL, đường dẫn, khóa cấu hình và cấu trúc bảng trừ khi được yêu cầu đổi. Có thể sửa phần chữ trong bảng khi đó là nội dung được giao.
- Khi viết mới, phân biệt dữ kiện với đề xuất và giả định. Sáng tác được hư cấu theo đề bài, nhưng không dùng hư cấu làm bằng chứng thực tế.

## Biên tập

Đọc toàn văn trước khi sửa. Làm rõ chỗ mơ hồ, gỡ câu vòng vo, sửa từ lệch nghĩa và bỏ phần lặp thừa. Chỉ sửa khi có ích cho mục đích của văn bản.

Chọn từ theo nghĩa và người đọc. Cân nhắc từng từ Hán Việt hay tiếng Anh. Giữ thuật ngữ ngành để bảo đảm độ chính xác và giải thích khi người đọc chưa biết.

Xưng hô nhất quán theo từng người nói và quan hệ. Đổi giữa “tôi” và “chúng tôi” có thể đúng nếu chủ thể đổi. Không ép mọi văn bản dùng “mình/bạn”.

Tổ chức câu theo mạch ý, không ép nhịp dài/ngắn hoặc độ dài đoạn. Câu bị động, chủ ngữ lược bỏ và đoạn một câu đều có thể phù hợp. Lời chào, câu tổng kết, ẩn dụ và điệp từ cũng có chức năng riêng; chỉ bỏ khi thừa hoặc lệch ngữ cảnh.

Dùng dấu câu, danh sách, in đậm và emoji theo nội dung, kênh đăng và quy ước của người dùng. Không coi hình thức đơn lẻ là lỗi. Không thêm lỗi chính tả, tiếng lóng, trợ từ hoặc từ láy để giả giọng người.

Khi sửa, giữ cách ghi số và đơn vị nhất quán; không tự đổi giá trị, tiền tệ hoặc định dạng dữ liệu máy đọc. Khi viết mới, theo quy ước của nơi sử dụng.

## Kiểm tra trước khi trả

So hai bản để phát hiện ý thêm, ý mất, thay đổi mức chắc chắn hoặc lệch giọng. Đọc lại câu vừa sửa để tránh gượng. Không sửa chỉ để khác bản gốc.

Với file hoặc bài dài, lưu bản gốc rồi dùng Python (nếu có) để quét hai bản và so khác biệt. Chạy từ thư mục cài skill hoặc dùng đường dẫn tuyệt đối.

```bash
python3 scripts/vi_scan.py scan FILE.md
python3 scripts/vi_scan.py verify TRUOC.md SAU.md
```

Đọc lại chỗ máy quét đánh dấu trước khi sửa. `verify` so chuỗi số/ngày, URL, code và frontmatter, kể cả số lần xuất hiện. Vẫn cần so nghĩa câu và tên riêng. Sửa chỗ sai khác ngoài ý muốn, giải thích thay đổi có chủ đích. Giữ nguyên bản gốc khi kiểm tra.

Câu trả lời ngắn chỉ cần đọc rà. Không có công cụ thì đối chiếu thủ công; không tuyên bố đã chạy kiểm tra nếu chưa chạy.

## Trả kết quả

Trả đúng sản phẩm được yêu cầu. Chỉ ghi chú thay đổi đáng kể, chỗ chưa chắc hoặc giới hạn kiểm tra khi cần. Nếu được nhờ kiểm tra, chỉ nhận xét.

Tra [ví dụ và ngoại lệ](references/patterns-full.md) khi cân nhắc cách sửa, hoặc [nguồn](references/sources.md) khi cần biết căn cứ.

Skill không phụ thuộc một mô hình cụ thể, không chấm tác giả là người hay AI và không hứa vượt detector. Điểm quét thấp không chứng minh văn hay hoặc đúng. Khi bảo trì, đồng bộ các nguyên tắc này với `AGENTS.md` và README.
