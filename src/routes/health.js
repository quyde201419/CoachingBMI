// ============================================================
//  NGƯỜI 2 PHỤ TRÁCH: UC03 Tính BMI & calo, UC04 Hồ sơ sức khỏe, UC09 Theo dõi cân nặng
//  Đường dẫn: /health/bmi, /health/profile, /health/weight
//  Công thức nằm trong src/services/nutritionCalculator.js, route chỉ nhận form và hiển thị.
//  Người đang đăng nhập: req.user (id, full_name, email, role)
// ============================================================
const express = require('express');
const db = require('../db');
const nutrition = require('../services/nutritionCalculator');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();

const comingSoon = (feature) => (req, res) =>
  res.render('coming-soon', { title: feature, feature, owner: 'Người 2' });

const findProfile = db.prepare('SELECT * FROM health_profiles WHERE user_id = ?');

/** Chỉ người dùng thường (không phải Admin) mới có hồ sơ sức khỏe. */
const isMember = (user) => Boolean(user && user.role === 'user');

/** Hồ sơ trong CSDL (tên cột snake_case) -> dữ liệu form / calculate() (camelCase). */
function profileToForm(p) {
  if (!p) return {};
  return {
    heightCm: p.height_cm, weightKg: p.weight_kg, age: p.age, gender: p.gender,
    activityLevel: p.activity_level, goal: p.goal,
    allergies: p.allergies || '', dietType: p.diet_type || '',
  };
}

const upsertProfile = db.prepare(
  `INSERT INTO health_profiles (user_id, height_cm, weight_kg, age, gender, activity_level, goal, allergies, diet_type)
   VALUES (@userId, @heightCm, @weightKg, @age, @gender, @activityLevel, @goal, @allergies, @dietType)
   ON CONFLICT(user_id) DO UPDATE SET
     height_cm = excluded.height_cm, weight_kg = excluded.weight_kg, age = excluded.age,
     gender = excluded.gender, activity_level = excluded.activity_level, goal = excluded.goal,
     allergies = excluded.allergies, diet_type = excluded.diet_type,
     updated_at = datetime('now', 'localtime')`
);
const insertTodayWeight = db.prepare('INSERT INTO weight_logs (user_id, weight_kg) VALUES (?, ?)');
const updateTodayWeight = db.prepare(
  "UPDATE weight_logs SET weight_kg = ? WHERE user_id = ? AND log_date = date('now', 'localtime')"
);

/**
 * Tạo / cập nhật hồ sơ. Nếu cân nặng thay đổi thì ghi luôn vào nhật ký cân nặng hôm nay (UC09),
 * để biểu đồ cân nặng và hồ sơ luôn khớp nhau.
 */
function saveProfile(userId, data) {
  const old = findProfile.get(userId);
  db.transaction(() => {
    upsertProfile.run({
      userId, ...data,
      allergies: data.allergies || null,
      dietType: data.dietType || null,
    });
    if (!old || old.weight_kg !== data.weightKg) {
      if (!updateTodayWeight.run(data.weightKg, userId).changes) insertTodayWeight.run(userId, data.weightKg);
    }
  })();
}

/** Dữ liệu chung cho các view trong views/health/ (nhãn và giới hạn để vẽ form). */
const formOptions = {
  limits: nutrition.LIMITS,
  genderLabels: nutrition.GENDER_LABELS,
  activityLabels: nutrition.ACTIVITY_LABELS,
  goalLabels: nutrition.GOAL_LABELS,
};

// ---------- UC03: Tính BMI & lượng calo (khách cũng dùng được nên KHÔNG có requireRole) ----------
const BMI_TITLE = 'Tính BMI & lượng calo';

function renderBmi(req, res, { values, errors = {}, result = null, fromProfile = false }) {
  res.status(Object.keys(errors).length ? 400 : 200).render('health/bmi', {
    title: BMI_TITLE, ...formOptions, values, errors, result, fromProfile,
    range: result ? nutrition.healthyWeightRange(values.heightCm) : null,
    canSave: isMember(req.user),
  });
}

router.get('/bmi', (req, res) => {
  // Đã có hồ sơ thì điền sẵn và tính luôn
  const profile = isMember(req.user) ? findProfile.get(req.user.id) : null;
  if (!profile) return renderBmi(req, res, { values: { activityLevel: 'light', goal: 'maintain' } });
  const values = profileToForm(profile);
  renderBmi(req, res, { values, result: nutrition.calculate(values), fromProfile: true });
});

router.post('/bmi', (req, res) => {
  const { values, errors } = nutrition.validate(req.body);
  if (Object.keys(errors).length) return renderBmi(req, res, { values: req.body, errors });
  renderBmi(req, res, { values, result: nutrition.calculate(values) });
});

// Lưu kết quả vừa tính vào hồ sơ (chỉ các chỉ số cơ thể, giữ nguyên dị ứng / chế độ ăn đã có)
router.post('/bmi/save', requireRole('user'), (req, res) => {
  const { values, errors } = nutrition.validate(req.body);
  if (Object.keys(errors).length) return renderBmi(req, res, { values: req.body, errors });
  const old = profileToForm(findProfile.get(req.user.id));
  saveProfile(req.user.id, { ...values, allergies: old.allergies, dietType: old.dietType });
  setFlash(req, 'success', 'Đã lưu chỉ số vào hồ sơ sức khỏe của bạn.');
  res.redirect('/health/profile');
});

// ---------- UC04: Hồ sơ sức khỏe ----------
const PROFILE_TITLE = 'Hồ sơ sức khỏe';
const DIET_TYPES = ['Bình thường', 'Ăn chay', 'Ăn chay có trứng sữa', 'Ít tinh bột', 'Ăn kiêng ít muối', 'Ăn kiêng ít đường'];
const MAX_ALLERGIES = 200;
const MAX_DIET_TYPE = 50;

/** "2026-12-11 15:20:00" -> "11/12/2026 15:20" */
function formatDateTime(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value || '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : value;
}

/** Danh sách dị ứng: bỏ khoảng trắng thừa và mục trùng, nối lại bằng ", ". */
function normalizeAllergies(text) {
  const seen = new Set();
  return String(text || '')
    .split(/[,;\n]/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
    .join(', ');
}

function renderProfile(req, res, { values, errors = {} }) {
  const profile = findProfile.get(req.user.id);
  const saved = profileToForm(profile);
  const result = profile ? nutrition.calculate(saved) : null;
  res.status(Object.keys(errors).length ? 400 : 200).render('health/profile', {
    title: PROFILE_TITLE, ...formOptions, values, errors, profile, result,
    range: profile ? nutrition.healthyWeightRange(saved.heightCm) : null,
    updatedAt: profile ? formatDateTime(profile.updated_at) : null,
    dietTypes: DIET_TYPES, maxAllergies: MAX_ALLERGIES, maxDietType: MAX_DIET_TYPE,
  });
}

router.get('/profile', requireRole('user'), (req, res) => {
  const profile = findProfile.get(req.user.id);
  const values = profile ? profileToForm(profile) : { activityLevel: 'light', goal: 'maintain', dietType: 'Bình thường' };
  renderProfile(req, res, { values });
});

router.post('/profile', requireRole('user'), (req, res) => {
  const { values, errors } = nutrition.validate(req.body);
  const allergies = normalizeAllergies(req.body.allergies);
  const dietType = String(req.body.dietType || '').trim().replace(/\s+/g, ' ');
  if (allergies.length > MAX_ALLERGIES) errors.allergies = `Tối đa ${MAX_ALLERGIES} ký tự`;
  if (dietType.length > MAX_DIET_TYPE) errors.dietType = `Tối đa ${MAX_DIET_TYPE} ký tự`;

  if (Object.keys(errors).length) {
    return renderProfile(req, res, { values: { ...req.body, allergies, dietType }, errors });
  }

  const isNew = !findProfile.get(req.user.id);
  saveProfile(req.user.id, { ...values, allergies, dietType });
  setFlash(req, 'success', isNew
    ? 'Đã tạo hồ sơ sức khỏe. Bây giờ bạn có thể tạo thực đơn 7 ngày bằng AI.'
    : 'Đã cập nhật hồ sơ sức khỏe.');
  res.redirect('/health/profile');
});

// UC09
router.get('/weight', requireRole('user'), comingSoon('Theo dõi cân nặng'));

module.exports = router;
