# CoachingBMI – Website tư vấn dinh dưỡng và thực đơn 7 ngày bằng AI (Nhóm 4)

Người dùng nhập chiều cao, cân nặng, mục tiêu → hệ thống **tính BMI và calo bằng code** → **AI (Google Gemini)** lên thực đơn 7 ngày. Có **AI Agent** trò chuyện, tự gọi công cụ (tra món, tính calo, ghi cân nặng...).

**Công nghệ:** Node.js + Express 5, giao diện EJS, CSDL SQLite (better-sqlite3), Gemini API.

---

## 1. Cài đặt và chạy (làm 1 lần)

Cần cài sẵn: [Node.js](https://nodejs.org) bản **20 trở lên** (LTS), [Git](https://git-scm.com), Visual Studio Code.
Kiểm tra: mở Terminal gõ `node -v` (phải ra v20 trở lên) và `git --version`.

> **Repo này để Private:** gửi tên GitHub của bạn cho nhóm trưởng để được mời, rồi mở email (hoặc https://github.com/notifications) bấm **Accept invitation**. Chưa nhận lời mời thì clone sẽ báo *"Repository not found"*.
> Lần đầu clone có thể hiện cửa sổ **đăng nhập GitHub**, chọn *Sign in with your browser* và đăng nhập tài khoản đã được mời.

Mở **Terminal trong VS Code** (Ctrl + `) rồi chạy lần lượt:

```powershell
cd D:\vscode
git clone https://github.com/quyde201419/CoachingBMI.git
cd CoachingBMI
npm install
copy .env.example .env
```

> `cd D:\vscode` là thư mục chứa code trên máy bạn, ổ nào cũng được (VD `cd C:\Users\Ten\Documents`).
> Sau đó trong VS Code chọn **File → Open Folder → CoachingBMI**.

Mở file `.env` vừa tạo, điền:
- `SESSION_SECRET`: gõ chuỗi lung tung bất kỳ.
- `GEMINI_API_KEY`: **mỗi người tự tạo key riêng** (miễn phí), xem mục 2. Chưa có key thì web vẫn chạy, chỉ các chức năng AI báo lỗi.
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: tự đặt tài khoản Admin cho máy mình.
- `GOOGLE_CLIENT_ID`: xin nhóm trưởng (xem mục 2). Để trống thì chỉ đăng nhập bằng email.

**Chạy web:**

```powershell
npm run dev
```

Mở trình duyệt: **http://localhost:3000**. Sửa code xong lưu file là web tự khởi động lại. Tắt: `Ctrl + C`.

> Nếu PowerShell báo lỗi *"running scripts is disabled"* thì dùng `npm.cmd run dev` (và `npm.cmd install`).

### Tài khoản mẫu

Lần đầu chạy web sẽ tự tạo sẵn các tài khoản sau (trên máy ai cũng giống nhau), dùng để test và demo. **Chỉ dùng trên máy cá nhân.**

| Email | Mật khẩu | Vai trò | Dùng để test |
|---|---|---|---|
| `admin.demo@coachingbmi.local` | `Admin@123` | Admin | Trang quản trị (UC11–13), Kiểm tra AI |
| `an@coachingbmi.local` | `Demo@123` | Người dùng | Nam 22t, 170cm/75kg, **giảm cân**, có sẵn 5 lần ghi cân nặng |
| `binh@coachingbmi.local` | `Demo@123` | Người dùng | Nữ 20t, 158cm/45kg, **tăng cân**, dị ứng tôm, cua |
| `cuong@coachingbmi.local` | `Demo@123` | Người dùng | Nam 35t, 165cm/62kg, **giữ cân**, ăn chay |
| `dung@coachingbmi.local` | `Demo@123` | Người dùng | Chưa có hồ sơ sức khỏe (người dùng mới) |
| `khoa@coachingbmi.local` | `Demo@123` | Người dùng | **Đã bị khóa**, đăng nhập sẽ bị từ chối |

Danh sách nằm trong `src/db/seed.js`. Ngoài ra mỗi máy còn có 1 Admin riêng lấy từ `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` trong `.env`. Lỡ sửa hỏng dữ liệu mẫu thì chạy `npm run reset-db` để tạo lại.

**Quy định mật khẩu khi đăng ký:** tối thiểu **6 ký tự** và có ít nhất **1 ký tự đặc biệt** (`@ ! # $ % ...`). Kiểm tra ở hàm `checkPassword()` trong `src/routes/auth.js`, dùng lại hàm này nếu làm trang đổi mật khẩu.

## 2. Cấu hình API key

1. Vào https://aistudio.google.com/apikey, đăng nhập Google, bấm **Create API key**.
2. Dán key vào dòng `GEMINI_API_KEY=` trong file `.env`.
3. Đăng nhập bằng tài khoản Admin → menu **Kiểm tra AI** để thử.

⚠️ **Không bao giờ** đưa API key vào code hay đẩy file `.env` lên GitHub (đã có `.gitignore` chặn sẵn).

### Đăng nhập bằng Google

- Dùng nút **Sign in with Google**, chỉ cần `GOOGLE_CLIENT_ID` (nhóm trưởng gửi), **không cần Client secret**.
- Client ID do nhóm trưởng tạo trong Google Cloud (project CoachingBMI → Google Auth Platform → Clients). Origins đã khai báo: `http://localhost:3000` và `http://localhost`. **Phải chạy web ở cổng 3000** thì nút Google mới hoạt động.
- App đang ở chế độ **Testing**: chỉ Gmail có trong danh sách *Audience → Test users* mới đăng nhập được. Muốn thêm Gmail thì nhắn nhóm trưởng.
- Đăng nhập Google lần đầu sẽ tự tạo tài khoản. Nếu email đó đã đăng ký bằng mật khẩu thì tự liên kết vào tài khoản cũ (vẫn đăng nhập bằng mật khẩu được).
- Nút Google không hiện: kiểm tra `GOOGLE_CLIENT_ID` trong `.env`, khởi động lại web, tắt trình chặn quảng cáo cho `localhost`.

## 3. Phân công

| Người | Use case | File chính |
|---|---|---|
| **1 – Nhóm trưởng** | Khung dự án, CSDL, UC01 Đăng ký, UC02 Đăng nhập/Đăng xuất, dịch vụ Gemini dùng chung, giao diện chung, ghép code | `src/server.js`, `src/db/`, `src/routes/auth.js`, `src/services/geminiService.js`, `src/views/partials/`, `src/public/` |
| **2** | UC03 Tính BMI & calo, UC04 Hồ sơ sức khỏe, UC09 Theo dõi cân nặng | `src/services/nutritionCalculator.js`, `src/routes/health.js`, `src/views/health/` |
| **3** | UC05 Tạo thực đơn 7 ngày bằng AI, UC06 Xem thực đơn, UC08 Lịch sử | `src/services/menuService.js`, `src/routes/menu.js`, `src/views/menu/` |
| **4** | UC10 Chat với AI Agent, UC07 Đổi món bằng AI | `src/routes/chat.js`, `src/agent/` (tự tạo), `src/views/chat/` |
| **5** | UC11 Quản lý người dùng, UC12 Quản lý món ăn, UC13 Thống kê, slide + báo cáo, dữ liệu món ăn | `src/routes/admin.js`, `src/views/admin/`, `src/db/foodsData.js`, `src/public/js/admin.js` |

Các trang chưa làm đang hiện **"Chức năng đang được phát triển"**: mỗi người thay `comingSoon(...)` trong file route của mình bằng code thật.

**Thứ tự phụ thuộc:** Người 2 làm `nutritionCalculator.calculate()` trước → Người 3 dùng để tạo thực đơn → Người 4 dùng cả hai cho Agent. Người 4 có thể dùng ngay `menuService.getCurrent()` / `getHistory()` (đã viết sẵn).

### Trang quản trị (Người 5 – đã xong)

Đăng nhập bằng tài khoản Admin, menu trên cùng có:

- **Thống kê** (`/admin`, UC13): số người dùng, số thực đơn đã tạo, số lượt chat với AI (tổng và 7 ngày gần nhất), biểu đồ hoạt động 14 ngày, tỉ lệ mục tiêu giảm/giữ/tăng cân, các món AI chọn nhiều nhất.
- **Người dùng** (`/admin/users`, UC11): tìm theo tên/email, lọc theo vai trò và trạng thái, khóa / mở khóa. Không khóa được chính mình hay tài khoản Admin khác. Người bị khóa bị đăng xuất ở lần bấm kế tiếp.
- **Món ăn** (`/admin/foods`, UC12): tìm, sắp xếp, thêm, sửa, xóa. Không cho trùng tên; nếu calo lệch nhiều so với 4×đạm + 4×tinh bột + 9×béo thì vẫn lưu nhưng có cảnh báo.
- UC14 Cấu hình AI: bỏ theo đặc tả, cấu hình trong `.env` và thử ở trang **Kiểm tra AI**.

**Danh mục món ăn:** lần đầu chạy, web tự nạp 99 món ăn Việt từ `src/db/foodsData.js` (máy đã có CSDL cũ thì chỉ thêm món còn thiếu, không cần `reset-db`). Việc nạp chỉ chạy 1 lần (đánh dấu bằng `PRAGMA user_version`), nên món Admin đã xóa sẽ không tự quay lại. Muốn nạp thêm món mới vào file thì tăng `FOODS_DATA_VERSION` trong `seed.js`.

## 4. Cấu trúc thư mục

```
src/
├── server.js               Khởi động web, gắn các route
├── config.js               Đọc cấu hình từ .env
├── db/
│   ├── schema.sql          Các bảng CSDL (ghi rõ ai phụ trách bảng nào)
│   ├── index.js            Kết nối SQLite dùng chung
│   ├── seed.js             Dữ liệu mẫu: món ăn + tài khoản mẫu + Admin từ .env
│   ├── foodsData.js        Danh mục 99 món ăn Việt kèm calo, đạm, tinh bột, béo (Người 5)
│   ├── sessionStore.js     Lưu phiên đăng nhập
│   └── reset.js            npm run reset-db
├── middleware/auth.js      requireLogin, requireRole, setFlash
├── services/
│   ├── geminiService.js    Gọi AI (Nhóm trưởng)
│   ├── nutritionCalculator.js  (Người 2)
│   └── menuService.js      (Người 3)
├── routes/                 Mỗi người 1 file
├── views/                  Giao diện EJS (partials/head.ejs + foot.ejs là khung chung)
└── public/                 CSS, JS, ảnh
```

## 5. Dùng lại code có sẵn

**Trang mới** (VD `src/views/health/profile.ejs`):

```ejs
<%- include('../partials/head') %>
<div class="container page">
  <div class="page-head"><h1>Hồ sơ sức khỏe</h1><p>Mô tả ngắn</p></div>
  <div class="card"> ... nội dung ... </div>
</div>
<%- include('../partials/foot') %>
```

Class CSS có sẵn: `btn btn-primary` (xanh ngọc, nút chính), `btn btn-accent` (vàng), `btn btn-outline`, `card`, `grid-2`, `grid-3`, `form-group`, `form-label`, `form-control`, `form-error`, `table`, `alert alert-success|error`, `chip`, `pill-green`, `pill-orange`, `stat`. CSS riêng thêm vào **cuối** `src/public/css/style.css`.

**Route:**

```js
const { requireRole, setFlash } = require('../middleware/auth');
router.get('/profile', requireRole('user'), (req, res) => {
  const profile = db.prepare('SELECT * FROM health_profiles WHERE user_id = ?').get(req.user.id);
  res.render('health/profile', { title: 'Hồ sơ sức khỏe', profile });
});
router.post('/profile', requireRole('user'), (req, res) => {
  // ... lưu req.body ...
  setFlash(req, 'success', 'Đã lưu hồ sơ');
  res.redirect('/health/profile');
});
```

- `req.user` = người đang đăng nhập (`id`, `full_name`, `email`, `role`). Trong view dùng `currentUser`.
- `requireRole('user')` / `requireRole('admin')`: chặn người không đúng quyền.
- Form gọi AI thêm `data-loading="Đang tạo..."` vào thẻ `<form>` để khóa nút khi chờ.

**Gọi AI:**

```js
const gemini = require('../services/geminiService');
try {
  const data = await gemini.generateJson(prompt, 'Bạn là chuyên gia dinh dưỡng...');
} catch (err) {
  if (err instanceof gemini.GeminiError) { /* err.message là tiếng Việt, hiện cho người dùng */ }
  else throw err;
}
```

## 6. CSDL

File CSDL nằm ở `data/nutriai.db`, **mỗi máy một bản riêng**, không đẩy lên GitHub. Các bảng: `users`, `health_profiles`, `weight_logs`, `foods`, `meal_plans`, `meal_plan_items`, `chat_messages` (xem chú thích trong `src/db/schema.sql`).

Muốn **thêm/sửa cột**: sửa `schema.sql`, báo nhóm trưởng, rồi tắt web và chạy:

```powershell
npm run reset-db
```

(Lệnh này xóa hết dữ liệu test trên máy bạn, lần chạy sau tự tạo lại bảng + dữ liệu mẫu.)

## 7. Quy trình Git cho thành viên

Mỗi người làm trên **nhánh riêng**, không sửa trực tiếp `main`:

```powershell
git checkout main
git pull
git checkout -b nguoi2-bmi
```

Làm xong một phần:

```powershell
git add .
git commit -m "Người 2: tính BMI và calo"
git push -u origin nguoi2-bmi
```

Lên GitHub tạo **Pull Request** vào `main`, nhóm trưởng xem rồi gộp.

**Mỗi ngày trước khi code**, lấy code mới nhất của cả nhóm về nhánh của mình:

```powershell
git checkout main
git pull
npm install
git checkout nguoi2-bmi
git merge main
```

(`npm install` để cài thư viện mới nếu có người vừa thêm. Không có gì mới thì lệnh chạy rất nhanh.)

Quy tắc: chỉ sửa file của mình; muốn sửa file dùng chung (`server.js`, `schema.sql`, `head.ejs`, `style.css` phần trên) thì báo nhóm trưởng.

## 8. Lỗi thường gặp

| Lỗi | Cách xử lý |
|---|---|
| `Repository not found` khi clone | Chưa được mời vào repo hoặc chưa bấm Accept invitation, hoặc đang đăng nhập Git bằng tài khoản khác |
| `running scripts is disabled` | Dùng `npm.cmd install`, `npm.cmd run dev` |
| `'node' is not recognized` | Chưa cài Node.js, hoặc cài xong chưa mở lại VS Code |
| `npm install` lỗi ở `better-sqlite3` | Node.js quá cũ, cài lại bản LTS mới nhất rồi xóa thư mục `node_modules` và chạy lại `npm install` |
| `Cổng 3000 đang bị dùng` | Web đang chạy ở cửa sổ Terminal khác, tắt nó (`Ctrl + C`) rồi chạy lại |
| `Cannot find module ...` sau khi `git pull` | Chạy `npm install` |
| Lỗi CSDL kiểu `no such column` / `no such table` | Có người vừa sửa `schema.sql`: tắt web, chạy `npm run reset-db`, rồi `npm run dev` |
| Chức năng AI báo *Chưa cấu hình GEMINI_API_KEY* | Điền key vào `.env` (mục 2), lưu file, web tự khởi động lại |

---

*Thông tin trên website chỉ mang tính tham khảo, không thay thế tư vấn của bác sĩ hoặc chuyên gia dinh dưỡng.*
