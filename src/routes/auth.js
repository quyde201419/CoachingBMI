// UC01 Đăng ký, UC02 Đăng nhập / Đăng xuất. Người phụ trách: Nhóm trưởng.
const express = require('express');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const db = require('../db');
const config = require('../config');
const { requireLogin, setFlash } = require('../middleware/auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const findByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
const insertUser = db.prepare(
  "INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'user')"
);

/**
 * Quy định mật khẩu: tối thiểu 6 ký tự và có ít nhất 1 ký tự đặc biệt (@ ! # $ % ...).
 * Trả về câu báo lỗi, hoặc null nếu hợp lệ. Trang đổi mật khẩu sau này cũng dùng hàm này.
 */
const SPECIAL_CHAR_RE = /[^A-Za-z0-9\s]/;
function checkPassword(password) {
  if (password.length < 6) return 'Mật khẩu tối thiểu 6 ký tự';
  if (!SPECIAL_CHAR_RE.test(password)) return 'Mật khẩu phải có ít nhất 1 ký tự đặc biệt, ví dụ @ ! # $ %';
  return null;
}

/** Chỉ cho phép quay về đường dẫn nội bộ (chặn chuyển hướng sang trang lạ). */
function safeReturnUrl(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : null;
}

/** Tạo phiên đăng nhập mới (đổi session id để chống chiếm phiên). */
function signIn(req, user, remember) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      // Ghi nhớ đăng nhập: 7 ngày; không ghi nhớ: hết khi đóng trình duyệt
      if (remember) req.session.cookie.maxAge = 7 * 24 * 60 * 60 * 1000;
      else req.session.cookie.expires = false;
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

// ---------- UC01: Đăng ký ----------
router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('auth/register', { title: 'Đăng ký', values: {}, errors: {} });
});

router.post('/register', async (req, res) => {
  if (req.user) return res.redirect('/');
  const values = {
    fullName: (req.body.fullName || '').trim(),
    email: (req.body.email || '').trim().toLowerCase(),
  };
  const password = req.body.password || '';
  const confirmPassword = req.body.confirmPassword || '';

  const errors = {};
  if (!values.fullName) errors.fullName = 'Vui lòng nhập họ tên';
  else if (values.fullName.length > 100) errors.fullName = 'Họ tên tối đa 100 ký tự';
  if (!EMAIL_RE.test(values.email)) errors.email = 'Email không hợp lệ';
  else if (findByEmail.get(values.email)) errors.email = 'Email này đã được đăng ký';
  const passwordError = checkPassword(password);
  if (passwordError) errors.password = passwordError;
  if (confirmPassword !== password) errors.confirmPassword = 'Mật khẩu nhập lại không khớp';

  if (Object.keys(errors).length) {
    return res.status(400).render('auth/register', { title: 'Đăng ký', values, errors });
  }

  const hash = await bcrypt.hash(password, 10);
  const info = insertUser.run(values.fullName, values.email, hash);
  await signIn(req, { id: info.lastInsertRowid }, false);
  setFlash(req, 'success', 'Đăng ký thành công! Hãy cập nhật hồ sơ sức khỏe để bắt đầu.');
  res.redirect('/');
});

// ---------- UC02: Đăng nhập ----------
router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('auth/login', {
    title: 'Đăng nhập',
    values: { returnUrl: safeReturnUrl(req.query.returnUrl) || '' },
    error: null,
  });
});

router.post('/login', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  const remember = req.body.remember === 'on';
  const returnUrl = safeReturnUrl(req.body.returnUrl);
  const values = { email, returnUrl: returnUrl || '' };

  const user = findByEmail.get(email);
  if (user && !user.password_hash) {
    return res.status(400).render('auth/login', {
      title: 'Đăng nhập', values, error: 'Tài khoản này được tạo bằng Google. Hãy bấm "Đăng nhập với Google".',
    });
  }
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) {
    return res.status(400).render('auth/login', {
      title: 'Đăng nhập', values, error: 'Email hoặc mật khẩu không đúng',
    });
  }
  if (user.is_locked) {
    return res.status(403).render('auth/login', {
      title: 'Đăng nhập', values, error: 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
    });
  }

  await signIn(req, user, remember);
  if (returnUrl) return res.redirect(returnUrl);
  res.redirect(user.role === 'admin' ? '/admin' : '/');
});

// ---------- UC02: Đăng nhập bằng Google ----------
// Nút "Sign in with Google" (Google Identity Services) gửi POST tới đây kèm:
//   credential   : "vé" JWT do Google ký, chứa email, tên, ảnh đại diện
//   g_csrf_token : chống giả mạo, phải trùng với cookie g_csrf_token
// Server kiểm tra chữ ký của vé bằng Client ID (không cần Client secret).
const googleClient = new OAuth2Client();
const findByGoogleId = db.prepare('SELECT * FROM users WHERE google_id = ?');
const linkGoogle = db.prepare('UPDATE users SET google_id = ? WHERE id = ?');
const insertGoogleUser = db.prepare(
  "INSERT INTO users (full_name, email, password_hash, google_id, role) VALUES (?, ?, '', ?, 'user')"
);

function readCookie(req, name) {
  const pair = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(name + '='));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : null;
}

function googleFail(req, res, message) {
  setFlash(req, 'error', message);
  res.redirect('/auth/login');
}

router.post('/google', async (req, res) => {
  if (!config.google.clientId) return googleFail(req, res, 'Chưa cấu hình GOOGLE_CLIENT_ID trong file .env.');

  const csrfBody = req.body.g_csrf_token;
  if (!csrfBody || csrfBody !== readCookie(req, 'g_csrf_token')) {
    return googleFail(req, res, 'Yêu cầu đăng nhập Google không hợp lệ, vui lòng thử lại.');
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: req.body.credential,
      audience: config.google.clientId,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.warn('[google] Vé đăng nhập không hợp lệ:', err.message);
    return googleFail(req, res, 'Không xác thực được tài khoản Google, vui lòng thử lại.');
  }

  if (!payload.email || !payload.email_verified) {
    return googleFail(req, res, 'Email Google của bạn chưa được xác minh.');
  }

  const email = payload.email.toLowerCase();
  let user = findByGoogleId.get(payload.sub);
  if (!user) {
    user = findByEmail.get(email);
    if (user) {
      // Email đã đăng ký bằng mật khẩu trước đó -> liên kết thêm Google vào tài khoản đó
      linkGoogle.run(payload.sub, user.id);
    } else {
      const name = (payload.name || email.split('@')[0]).slice(0, 100);
      const info = insertGoogleUser.run(name, email, payload.sub);
      user = { id: info.lastInsertRowid, role: 'user', is_locked: 0 };
      setFlash(req, 'success', 'Tạo tài khoản bằng Google thành công! Hãy cập nhật hồ sơ sức khỏe để bắt đầu.');
    }
  }

  if (user.is_locked) return googleFail(req, res, 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');

  const flash = req.session.flash;
  await signIn(req, user, true);
  if (flash) req.session.flash = flash; // giữ thông báo sau khi đổi phiên
  res.redirect(user.role === 'admin' ? '/admin' : '/');
});

// ---------- UC02: Đăng xuất ----------
router.post('/logout', requireLogin, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('nutriai.sid');
    res.redirect('/');
  });
});

module.exports = router;
module.exports.checkPassword = checkPassword;
