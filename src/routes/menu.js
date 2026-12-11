// ============================================================
//  NGƯỜI 3 PHỤ TRÁCH: UC05 Tạo thực đơn, UC06 Xem thực đơn, UC08 Lịch sử thực đơn
//  Đường dẫn: /menu (thực đơn hiện tại), /menu/create, /menu/history, /menu/history/:id
//  Logic chính viết trong src/services/menuService.js, route chỉ gọi menuService.
//  (UC07 Đổi món do Người 4 thêm route vào đây hoặc file riêng.)
// ============================================================
const express = require('express');
const menuService = require('../services/menuService');
const { GeminiError } = require('../services/geminiService');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('user')); // mọi trang thực đơn đều cần đăng nhập

const CREATE_TITLE = 'Tạo thực đơn phù hợp';
const QUICK_OPTIONS = ['Ăn chay', 'Ngân sách thấp', 'Ít dầu mỡ', 'Nấu nhanh dưới 30 phút'];

/** "2026-12-11 15:20:00" -> "11/12/2026 15:20" */
function formatDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value || '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : value;
}

function notFound(res) {
  return res.status(404).render('error', {
    title: 'Không tìm thấy thực đơn', code: 404, message: 'Thực đơn này không tồn tại hoặc không thuộc về bạn.',
  });
}

/** Dữ liệu chung để hiển thị một thực đơn (views/menu/_plan.ejs). */
function planView(plan, query, baseUrl) {
  const day = Math.min(7, Math.max(1, parseInt(query.day, 10) || 1));
  const days = menuService.groupByDay(plan);
  return {
    plan, days, day, current: days[day - 1], baseUrl,
    createdAt: formatDate(plan.created_at),
    mealLabels: menuService.MEAL_LABELS, mealTypes: menuService.MEAL_TYPES,
  };
}

function renderCreate(req, res, { extraRequest = '', quick = [], error = null } = {}) {
  const profile = menuService.getProfile(req.user.id);
  const calc = profile ? menuService.calculateFromProfile(profile) : null;
  const hasCurrent = Boolean(menuService.getCurrent(req.user.id));
  res.status(error ? 400 : 200).render('menu/create', {
    title: CREATE_TITLE, profile, calc, hasCurrent, extraRequest, quick, error,
    quickOptions: QUICK_OPTIONS, goalLabels: menuService.GOAL_LABELS, maxLength: menuService.MAX_EXTRA_REQUEST,
  });
}

// UC06 - Thực đơn hiện tại
router.get('/', (req, res) => {
  const plan = menuService.getCurrent(req.user.id);
  if (!plan) return res.render('menu/current', { title: 'Thực đơn hiện tại', plan: null });
  res.render('menu/current', { title: 'Thực đơn hiện tại', isHistory: false, ...planView(plan, req.query, '/menu') });
});

// UC05 - Tạo thực đơn
router.get('/create', (req, res) => renderCreate(req, res));

router.post('/create', async (req, res) => {
  const quick = [].concat(req.body.quick || []).filter((q) => QUICK_OPTIONS.includes(q));
  const extraRequest = String(req.body.extraRequest || '').trim();
  const request = [...quick, extraRequest].filter(Boolean).join('. ');
  try {
    const plan = await menuService.generate(req.user.id, request);
    setFlash(req, 'success', plan.warning ? `Đã tạo thực đơn mới. Lưu ý: ${plan.warning}` : 'Đã tạo thực đơn 7 ngày mới cho bạn.');
    res.redirect('/menu');
  } catch (err) {
    if (!(err instanceof GeminiError) && err.code !== 'NO_PROFILE') throw err;
    renderCreate(req, res, { extraRequest, quick, error: err.message });
  }
});

// UC08 - Lịch sử thực đơn
router.get('/history', (req, res) => {
  const plans = menuService.getHistory(req.user.id).map((p) => ({ ...p, createdAt: formatDate(p.created_at) }));
  res.render('menu/history', { title: 'Lịch sử thực đơn', plans });
});

router.get('/history/:id', (req, res) => {
  const plan = menuService.getById(req.user.id, Number(req.params.id));
  if (!plan) return notFound(res);
  res.render('menu/current', {
    title: 'Xem thực đơn', isHistory: true, ...planView(plan, req.query, `/menu/history/${plan.id}`),
  });
});

router.post('/history/:id/use', (req, res) => {
  if (!menuService.setCurrent(req.user.id, Number(req.params.id))) return notFound(res);
  setFlash(req, 'success', 'Đã chuyển thực đơn này thành thực đơn hiện tại.');
  res.redirect('/menu');
});

module.exports = router;
