// ============================================================
//  NGƯỜI 2 PHỤ TRÁCH: UC03 Tính BMI & calo, UC04 Hồ sơ sức khỏe, UC09 Theo dõi cân nặng
//  Đường dẫn: /health/bmi, /health/profile, /health/weight
//  Tạo view trong src/views/health/ rồi thay các dòng comingSoon(...) bên dưới.
//  Người đang đăng nhập: req.user (id, full_name, email, role)
// ============================================================
const express = require('express');
const db = require('../db');
const nutrition = require('../services/nutritionCalculator');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();

const comingSoon = (feature) => (req, res) =>
  res.render('coming-soon', { title: feature, feature, owner: 'Người 2' });

// UC03 - Khách cũng dùng được nên KHÔNG có requireRole
router.get('/bmi', comingSoon('Tính BMI & lượng calo'));

// UC04
router.get('/profile', requireRole('user'), comingSoon('Hồ sơ sức khỏe'));

// UC09
router.get('/weight', requireRole('user'), comingSoon('Theo dõi cân nặng'));

module.exports = router;
