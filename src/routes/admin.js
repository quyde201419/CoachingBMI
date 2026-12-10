// ============================================================
//  NGƯỜI 5 PHỤ TRÁCH: UC11 Quản lý người dùng, UC12 Quản lý món ăn, UC13 Thống kê
//  (UC14 Cấu hình AI - có thể bỏ, cấu hình thẳng trong .env)
//  Đường dẫn: /admin (thống kê), /admin/users, /admin/foods. Chỉ tài khoản admin vào được.
//  Khóa tài khoản: UPDATE users SET is_locked = 1 WHERE id = ?  (người đó bị đăng xuất ngay)
// ============================================================
const express = require('express');
const db = require('../db');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

const comingSoon = (feature) => (req, res) =>
  res.render('coming-soon', { title: feature, feature, owner: 'Người 5' });

// UC13
router.get('/', comingSoon('Thống kê hệ thống'));

// UC11
router.get('/users', comingSoon('Quản lý người dùng'));

// UC12
router.get('/foods', comingSoon('Quản lý danh mục món ăn'));

module.exports = router;
