// Middleware đăng nhập & phân quyền (Nhóm trưởng). Cách dùng trong route:
//   const { requireLogin, requireRole } = require('../middleware/auth');
//   router.get('/profile', requireRole('user'), (req, res) => { ... req.user.id ... });
//   router.get('/admin', requireRole('admin'), ...);
const db = require('../db');

const findUser = db.prepare('SELECT id, full_name, email, role, is_locked FROM users WHERE id = ?');

/** Chạy cho mọi request: nạp người đang đăng nhập vào req.user và res.locals.currentUser (dùng trong view). */
function loadUser(req, res, next) {
  req.user = null;
  const userId = req.session.userId;
  if (userId) {
    const user = findUser.get(userId);
    if (user && !user.is_locked) {
      req.user = user;
    } else {
      // User bị xóa hoặc bị Admin khóa (UC11) -> đăng xuất ngay
      delete req.session.userId;
      if (user?.is_locked) setFlash(req, 'error', 'Tài khoản của bạn đã bị khóa.');
    }
  }
  res.locals.currentUser = req.user;
  res.locals.currentPath = req.path;
  next();
}

/** Bắt buộc đăng nhập, chưa đăng nhập thì chuyển sang trang đăng nhập rồi quay lại. */
function requireLogin(req, res, next) {
  if (req.user) return next();
  const returnUrl = encodeURIComponent(req.originalUrl);
  return res.redirect(`/auth/login?returnUrl=${returnUrl}`);
}

/** Bắt buộc đăng nhập VÀ đúng vai trò: requireRole('user') hoặc requireRole('admin'). */
function requireRole(role) {
  return (req, res, next) =>
    requireLogin(req, res, () => {
      if (req.user.role === role) return next();
      return res.status(403).render('error', {
        title: 'Không có quyền truy cập',
        code: 403,
        message: 'Trang này chỉ dành cho tài khoản có quyền phù hợp.',
      });
    });
}

// ---------- Thông báo 1 lần (flash) ----------
// Gọi setFlash(req, 'success' | 'error', 'Nội dung') trước khi redirect, trang sau sẽ tự hiện thông báo.
function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

function loadFlash(req, res, next) {
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
}

module.exports = { loadUser, requireLogin, requireRole, setFlash, loadFlash };
