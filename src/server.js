// Điểm khởi động của web (Nhóm trưởng). Chạy: npm run dev
const path = require('path');
const express = require('express');
const session = require('express-session');
const config = require('./config');
const { runSeed } = require('./db/seed');
const SqliteSessionStore = require('./db/sessionStore');
const { loadUser, loadFlash } = require('./middleware/auth');

runSeed();

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false })); // đọc dữ liệu form -> req.body
app.use(express.json());                          // đọc JSON (cho trang chat gọi bằng fetch)

app.use(
  session({
    name: 'nutriai.sid',
    secret: config.sessionSecret,
    store: new SqliteSessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 },
  })
);
app.use(loadFlash);
app.use(loadUser);

// Thông tin cho nút "Đăng nhập với Google" (views/partials/google-button.ejs)
app.locals.googleClientId = config.google.clientId;
app.use((req, res, next) => {
  res.locals.googleLoginUri = `${req.protocol}://${req.get('host')}/auth/google`;
  next();
});

// ---------- Routes: mỗi thành viên một file trong src/routes ----------
app.use('/', require('./routes/index'));        // Nhóm trưởng
app.use('/auth', require('./routes/auth'));     // Nhóm trưởng - UC01, UC02
app.use('/health', require('./routes/health')); // Người 2 - UC03, UC04, UC09
app.use('/menu', require('./routes/menu'));     // Người 3 - UC05, UC06, UC08
app.use('/chat', require('./routes/chat'));     // Người 4 - UC10, UC07
app.use('/admin', require('./routes/admin'));   // Người 5 - UC11, UC12, UC13

// ---------- Trang lỗi ----------
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Không tìm thấy trang', code: 404, message: 'Trang bạn tìm không tồn tại hoặc đã bị di chuyển.',
  });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', {
    title: 'Có lỗi xảy ra', code: 500,
    message: process.env.NODE_ENV === 'production' ? 'Hệ thống đang gặp sự cố, vui lòng thử lại.' : err.message,
  });
});

app.listen(config.port, (err) => {
  if (err) {
    if (err.code === 'EADDRINUSE') {
      console.error(`Cổng ${config.port} đang bị dùng (có thể web đã chạy ở cửa sổ khác). Tắt nó hoặc đổi PORT trong .env.`);
      process.exit(1);
    }
    throw err;
  }
  console.log(`CoachingBMI đang chạy tại http://localhost:${config.port}`);
});
