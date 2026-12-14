// ============================================================
//  NGƯỜI 5 PHỤ TRÁCH: UC11 Quản lý người dùng, UC12 Quản lý món ăn, UC13 Thống kê
//  (UC14 Cấu hình AI - bỏ theo đặc tả, cấu hình thẳng trong .env; kiểm tra kết nối ở /ai-test)
//  Đường dẫn: /admin (thống kê), /admin/users, /admin/foods. Chỉ tài khoản admin vào được.
//  Khóa tài khoản: UPDATE users SET is_locked = 1 WHERE id = ?  (người đó bị đăng xuất ngay,
//  xem loadUser trong middleware/auth.js)
// ============================================================
const express = require('express');
const db = require('../db');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

const PAGE_SIZE = 20;
const GOAL_LABELS = { lose: 'Giảm cân', maintain: 'Giữ cân', gain: 'Tăng cân' };

/** "2026-12-11 15:20:00" -> "11/12/2026" (kèm giờ nếu withTime) */
function formatDate(value, withTime = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(value || '');
  if (!m) return value || '';
  const date = `${m[3]}/${m[2]}/${m[1]}`;
  return withTime && m[4] ? `${date} ${m[4]}:${m[5]}` : date;
}

/** Trang hiện tại từ ?page=, kèm offset cho câu SQL. */
function paging(query, total) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, parseInt(query.page, 10) || 1));
  return { page, pages, total, offset: (page - 1) * PAGE_SIZE };
}

/** Escape ký tự đặc biệt của LIKE để tìm "50%" không bị hiểu sai. */
const likePattern = (q) => `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;

// ============================================================
//  UC13 - Thống kê
// ============================================================
router.get('/', (req, res) => {
  const one = (sql, ...params) => db.prepare(sql).get(...params);

  const users = one(`
    SELECT COUNT(*) AS total,
           SUM(role = 'admin') AS admins,
           SUM(is_locked = 1) AS locked,
           SUM(created_at >= datetime('now', 'localtime', '-7 days')) AS newWeek
    FROM users`);
  const plans = one(`
    SELECT COUNT(*) AS total,
           COUNT(DISTINCT user_id) AS users,
           SUM(created_at >= datetime('now', 'localtime', '-7 days')) AS week
    FROM meal_plans`);
  const chats = one(`
    SELECT COUNT(*) AS total,
           COUNT(DISTINCT user_id) AS users,
           SUM(created_at >= datetime('now', 'localtime', '-7 days')) AS week
    FROM chat_messages WHERE role = 'user'`);
  const foods = one('SELECT COUNT(*) AS total FROM foods');
  const profiles = one('SELECT COUNT(*) AS total FROM health_profiles');

  // Hoạt động 14 ngày gần nhất: số thực đơn tạo + số câu hỏi gửi AI Agent mỗi ngày
  const countByDay = (table, extra = '') =>
    Object.fromEntries(
      db.prepare(`
        SELECT date(created_at) AS d, COUNT(*) AS n FROM ${table}
        WHERE created_at >= date('now', 'localtime', '-13 days') ${extra}
        GROUP BY d`).all().map((r) => [r.d, r.n])
    );
  const planByDay = countByDay('meal_plans');
  const chatByDay = countByDay('chat_messages', "AND role = 'user'");
  const days = db.prepare(`
    WITH RECURSIVE d(x) AS (
      SELECT date('now', 'localtime', '-13 days')
      UNION ALL SELECT date(x, '+1 day') FROM d WHERE x < date('now', 'localtime')
    ) SELECT x FROM d`).pluck().all();
  const activity = days.map((d) => ({
    label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
    plans: planByDay[d] || 0,
    chats: chatByDay[d] || 0,
  }));
  const activityMax = Math.max(1, ...activity.map((a) => Math.max(a.plans, a.chats)));

  // Mục tiêu của người dùng (từ hồ sơ sức khỏe)
  const goalRows = db.prepare('SELECT goal, COUNT(*) AS n FROM health_profiles GROUP BY goal').all();
  const goals = Object.keys(GOAL_LABELS).map((g) => ({
    label: GOAL_LABELS[g], n: goalRows.find((r) => r.goal === g)?.n || 0,
  }));

  // Món xuất hiện nhiều nhất trong các thực đơn AI đã tạo
  const topFoods = db.prepare(`
    SELECT food_name AS name, COUNT(*) AS n, ROUND(AVG(calories)) AS kcal
    FROM meal_plan_items GROUP BY lower(food_name) ORDER BY n DESC LIMIT 8`).all();

  const recentUsers = db.prepare(`
    SELECT id, full_name, email, role, created_at FROM users ORDER BY id DESC LIMIT 5`).all()
    .map((u) => ({ ...u, createdAt: formatDate(u.created_at, true) }));

  res.render('admin/dashboard', {
    title: 'Thống kê hệ thống',
    users, plans, chats, foods, profiles,
    activity, activityMax, goals, topFoods, recentUsers,
  });
});

// ============================================================
//  UC11 - Quản lý người dùng: xem, tìm kiếm, khóa / mở khóa
// ============================================================
router.get('/users', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const role = ['user', 'admin'].includes(req.query.role) ? req.query.role : '';
  const status = ['active', 'locked'].includes(req.query.status) ? req.query.status : '';

  const where = [];
  const params = [];
  if (q) {
    where.push("(u.full_name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')");
    params.push(likePattern(q), likePattern(q));
  }
  if (role) { where.push('u.role = ?'); params.push(role); }
  if (status) where.push(status === 'locked' ? 'u.is_locked = 1' : 'u.is_locked = 0');
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM users u ${whereSql}`).get(...params);
  const pager = paging(req.query, n);
  const users = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.role, u.is_locked, u.created_at,
           u.password_hash <> '' AS has_password, u.google_id IS NOT NULL AS has_google,
           hp.goal,
           (SELECT COUNT(*) FROM meal_plans mp WHERE mp.user_id = u.id) AS plan_count,
           (SELECT COUNT(*) FROM chat_messages cm WHERE cm.user_id = u.id AND cm.role = 'user') AS chat_count
    FROM users u
    LEFT JOIN health_profiles hp ON hp.user_id = u.id
    ${whereSql}
    ORDER BY u.id DESC
    LIMIT ? OFFSET ?`).all(...params, PAGE_SIZE, pager.offset)
    .map((u) => ({ ...u, createdAt: formatDate(u.created_at), goalLabel: GOAL_LABELS[u.goal] || '' }));

  res.render('admin/users', {
    title: 'Quản lý người dùng', users, q, role, status, pager,
  });
});

/** Khóa (lock=1) hoặc mở khóa (lock=0). Không cho khóa chính mình hoặc tài khoản Admin khác. */
function setLocked(lock) {
  return (req, res) => {
    const back = req.get('Referer')?.includes('/admin/users') ? req.get('Referer') : '/admin/users';
    const user = db.prepare('SELECT id, full_name, role FROM users WHERE id = ?').get(Number(req.params.id));
    if (!user) {
      setFlash(req, 'error', 'Không tìm thấy tài khoản.');
    } else if (user.id === req.user.id) {
      setFlash(req, 'error', 'Bạn không thể tự khóa tài khoản của mình.');
    } else if (user.role === 'admin') {
      setFlash(req, 'error', 'Không thể khóa tài khoản Quản trị viên.');
    } else {
      // Người bị khóa đang đăng nhập sẽ bị đăng xuất ở request kế tiếp (loadUser) kèm thông báo
      db.prepare('UPDATE users SET is_locked = ? WHERE id = ?').run(lock ? 1 : 0, user.id);
      setFlash(req, 'success', `Đã ${lock ? 'khóa' : 'mở khóa'} tài khoản ${user.full_name}.`);
    }
    res.redirect(back);
  };
}
router.post('/users/:id/lock', setLocked(true));
router.post('/users/:id/unlock', setLocked(false));

// ============================================================
//  UC12 - Quản lý danh mục món ăn: thêm, sửa, xóa
// ============================================================
const FOOD_SORTS = {
  name: 'name COLLATE NOCASE ASC',
  kcal_desc: 'calories DESC',
  kcal_asc: 'calories ASC',
  protein: 'protein DESC',
  newest: 'id DESC',
};

router.get('/foods', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const sort = FOOD_SORTS[req.query.sort] ? req.query.sort : 'name';
  const whereSql = q ? "WHERE name LIKE ? ESCAPE '\\'" : '';
  const params = q ? [likePattern(q)] : [];

  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM foods ${whereSql}`).get(...params);
  const pager = paging(req.query, n);
  const foods = db.prepare(`
    SELECT * FROM foods ${whereSql} ORDER BY ${FOOD_SORTS[sort]} LIMIT ? OFFSET ?`)
    .all(...params, PAGE_SIZE, pager.offset);

  res.render('admin/foods', { title: 'Quản lý món ăn', foods, q, sort, pager });
});

const EMPTY_FOOD = { name: '', serving_size: '', calories: '', protein: '', carbs: '', fat: '' };
const NUMBER_FIELDS = [
  ['calories', 'Calo', 3000],
  ['protein', 'Đạm', 300],
  ['carbs', 'Tinh bột', 500],
  ['fat', 'Chất béo', 300],
];

/** Kiểm tra dữ liệu form món ăn. Trả về { food, errors }. */
function validateFood(body, id = null) {
  const food = {
    name: String(body.name || '').trim().replace(/\s+/g, ' '),
    serving_size: String(body.serving_size || '').trim(),
  };
  const errors = {};

  if (!food.name) errors.name = 'Vui lòng nhập tên món.';
  else if (food.name.length > 100) errors.name = 'Tên món tối đa 100 ký tự.';
  else {
    // So sánh trong JS vì lower() của SQLite không đổi được chữ có dấu (Ở, Ơ, Đ...)
    const key = food.name.toLocaleLowerCase('vi');
    const dup = db.prepare('SELECT id, name FROM foods WHERE id <> ?').all(id ?? 0)
      .some((f) => f.name.trim().toLocaleLowerCase('vi') === key);
    if (dup) errors.name = 'Đã có món ăn trùng tên trong danh mục.';
  }

  if (!food.serving_size) errors.serving_size = 'Vui lòng nhập khẩu phần, ví dụ "1 bát (150g)".';
  else if (food.serving_size.length > 50) errors.serving_size = 'Khẩu phần tối đa 50 ký tự.';

  for (const [key, label, max] of NUMBER_FIELDS) {
    const raw = String(body[key] ?? '').trim().replace(',', '.');
    const value = Number(raw);
    if (raw === '' && key !== 'calories') food[key] = 0; // đạm/tinh bột/béo để trống = 0
    else if (raw === '' || !Number.isFinite(value)) { errors[key] = `${label} phải là số.`; food[key] = body[key]; }
    else if (value < 0 || value > max) { errors[key] = `${label} phải từ 0 đến ${max}.`; food[key] = body[key]; }
    else food[key] = Math.round(value * 10) / 10;
  }

  // Cảnh báo (không chặn lưu) khi calo lệch nhiều so với 4P + 4C + 9F
  let warning = null;
  if (!Object.keys(errors).length && food.calories > 0) {
    const estimate = 4 * food.protein + 4 * food.carbs + 9 * food.fat;
    if (estimate > 0 && Math.abs(estimate - food.calories) / food.calories > 0.25) {
      warning = `Lưu ý: theo đạm/tinh bột/béo thì món này khoảng ${Math.round(estimate)} kcal, khác khá nhiều so với ${food.calories} kcal bạn nhập.`;
    }
  }
  return { food, errors, warning };
}

function renderForm(res, { food, errors = {}, isNew }) {
  res.status(Object.keys(errors).length ? 400 : 200).render('admin/food-form', {
    title: isNew ? 'Thêm món ăn' : 'Sửa món ăn', food, errors, isNew,
  });
}

const findFood = (id) => db.prepare('SELECT * FROM foods WHERE id = ?').get(Number(id));

router.get('/foods/new', (req, res) => renderForm(res, { food: EMPTY_FOOD, isNew: true }));

router.post('/foods/new', (req, res) => {
  const { food, errors, warning } = validateFood(req.body);
  if (Object.keys(errors).length) return renderForm(res, { food, errors, isNew: true });
  db.prepare(`
    INSERT INTO foods (name, serving_size, calories, protein, carbs, fat)
    VALUES (@name, @serving_size, @calories, @protein, @carbs, @fat)`).run(food);
  setFlash(req, 'success', `Đã thêm món "${food.name}".${warning ? ' ' + warning : ''}`);
  res.redirect('/admin/foods?sort=newest');
});

router.get('/foods/:id/edit', (req, res) => {
  const food = findFood(req.params.id);
  if (!food) return foodNotFound(req, res);
  renderForm(res, { food, isNew: false });
});

router.post('/foods/:id/edit', (req, res) => {
  const existing = findFood(req.params.id);
  if (!existing) return foodNotFound(req, res);
  const { food, errors, warning } = validateFood(req.body, existing.id);
  if (Object.keys(errors).length) return renderForm(res, { food: { ...food, id: existing.id }, errors, isNew: false });
  db.prepare(`
    UPDATE foods SET name = @name, serving_size = @serving_size, calories = @calories,
      protein = @protein, carbs = @carbs, fat = @fat
    WHERE id = @id`).run({ ...food, id: existing.id });
  setFlash(req, 'success', `Đã cập nhật món "${food.name}".${warning ? ' ' + warning : ''}`);
  res.redirect('/admin/foods');
});

router.post('/foods/:id/delete', (req, res) => {
  const food = findFood(req.params.id);
  if (!food) return foodNotFound(req, res);
  db.prepare('DELETE FROM foods WHERE id = ?').run(food.id);
  setFlash(req, 'success', `Đã xóa món "${food.name}".`);
  const back = req.get('Referer')?.includes('/admin/foods') ? req.get('Referer') : '/admin/foods';
  res.redirect(back);
});

function foodNotFound(req, res) {
  setFlash(req, 'error', 'Không tìm thấy món ăn (có thể đã bị xóa).');
  res.redirect('/admin/foods');
}

module.exports = router;
