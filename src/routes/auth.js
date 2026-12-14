// UC01 Đăng ký, UC02 Đăng nhập / Đăng xuất. Người phụ trách: Nhóm trưởng.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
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
