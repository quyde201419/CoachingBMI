// ============================================================
//  NGƯỜI 3 PHỤ TRÁCH: UC05 Tạo thực đơn, UC06 Xem thực đơn, UC08 Lịch sử thực đơn
//  Đường dẫn: /menu (thực đơn hiện tại), /menu/create, /menu/history
//  Logic chính viết trong src/services/menuService.js, route chỉ gọi menuService.
//  (UC07 Đổi món do Người 4 thêm route vào đây hoặc file riêng.)
// ============================================================
const express = require('express');
const menuService = require('../services/menuService');
const { GeminiError } = require('../services/geminiService');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('user')); // mọi trang thực đơn đều cần đăng nhập

const comingSoon = (feature) => (req, res) =>
  res.render('coming-soon', { title: feature, feature, owner: 'Người 3' });

// UC06
router.get('/', comingSoon('Thực đơn hiện tại'));

// UC05
router.get('/create', comingSoon('Tạo thực đơn 7 ngày bằng AI'));

// UC08
router.get('/history', comingSoon('Lịch sử thực đơn'));

module.exports = router;
