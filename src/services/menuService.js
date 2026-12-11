// ============================================================
//  NGƯỜI 3 PHỤ TRÁCH - UC05 Tạo thực đơn, UC06 Xem thực đơn, UC08 Lịch sử
//  Tên hàm do nhóm trưởng định nghĩa - KHÔNG tự ý đổi, vì Người 4 (AI Agent) gọi các hàm này.
// ============================================================
const db = require('../db');
const gemini = require('./geminiService');
const nutrition = require('./nutritionCalculator');

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];
const MEAL_LABELS = { breakfast: 'Bữa sáng', lunch: 'Bữa trưa', dinner: 'Bữa tối', snack: 'Bữa phụ' };
const GOAL_LABELS = { lose: 'Giảm cân', maintain: 'Giữ cân', gain: 'Tăng cân' };
const MAX_EXTRA_REQUEST = 300;
const MAX_DEVIATION = 0.1; // lệch tối đa 10% so với calo mục tiêu

const SYSTEM_INSTRUCTION =
  'Bạn là chuyên gia dinh dưỡng người Việt Nam. Bạn lên thực đơn 7 ngày cân đối, dùng món Việt quen thuộc, ' +
  'nguyên liệu dễ mua, cách nấu đơn giản. Số liệu dinh dưỡng phải sát thực tế. Chỉ trả về JSON đúng cấu trúc được yêu cầu.';

/** Hồ sơ sức khỏe của user, hoặc null. */
function getProfile(userId) {
  return db.prepare('SELECT * FROM health_profiles WHERE user_id = ?').get(userId) || null;
}

/** Kết quả tính BMI & calo từ hồ sơ (dùng chung cho trang tạo thực đơn). */
function calculateFromProfile(profile) {
  return nutrition.calculate({
    heightCm: profile.height_cm,
    weightKg: profile.weight_kg,
    age: profile.age,
    gender: profile.gender,
    activityLevel: profile.activity_level,
    goal: profile.goal,
  });
}

function buildPrompt(profile, targetCalories, extraRequest, feedback) {
  const foods = db.prepare('SELECT name, serving_size, calories FROM foods ORDER BY name LIMIT 100').all();
  const foodList = foods.map((f) => `- ${f.name} (${f.serving_size}): ${f.calories} kcal`).join('\n');

  const lines = [
    'Hãy lên thực đơn 7 ngày cho người dùng sau:',
    `- Giới tính: ${profile.gender === 'female' ? 'Nữ' : 'Nam'}, ${profile.age} tuổi, cao ${profile.height_cm} cm, nặng ${profile.weight_kg} kg`,
    `- Mục tiêu: ${GOAL_LABELS[profile.goal] || profile.goal}`,
    `- Lượng calo mục tiêu: ${targetCalories} kcal/ngày. Tổng calo mỗi ngày phải nằm trong khoảng ±10% con số này.`,
    `- Chế độ ăn: ${profile.diet_type || 'Bình thường'}`,
    `- Dị ứng / không ăn: ${profile.allergies || 'Không có'}. TUYỆT ĐỐI không dùng các món hoặc nguyên liệu này.`,
  ];
  if (extraRequest) lines.push(`- Yêu cầu thêm của người dùng: ${extraRequest}`);
  if (foodList) lines.push('', 'Các món có trong hệ thống (tham khảo, có thể dùng món khác):', foodList);
  if (feedback) lines.push('', feedback);
  lines.push(
    '',
    'Yêu cầu:',
    '- Đủ 7 ngày (day từ 1 đến 7), mỗi ngày đủ 4 bữa: breakfast, lunch, dinner, snack.',
    '- Mỗi bữa có 1 đến 3 món. Các ngày nên khác nhau, không lặp lại món quá nhiều.',
    '- portion là khẩu phần cụ thể, ví dụ "1 bát (150g)". calories là kcal, protein/carbs/fat là gam, đều là số.',
    '',
    'Trả về JSON đúng cấu trúc:',
    '{"days":[{"day":1,"meals":[{"meal_type":"breakfast","food_name":"Phở bò","portion":"1 tô (500g)","calories":430,"protein":25,"carbs":55,"fat":11}]}]}'
  );
  return lines.join('\n');
}

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
};

/** Kiểm tra và chuẩn hóa JSON AI trả về thành danh sách món. Ném GeminiError nếu thiếu. */
function normalizeItems(result) {
  const days = Array.isArray(result?.days) ? result.days : [];
  const items = [];
  for (let day = 1; day <= 7; day++) {
    const dayData = days.find((d) => Number(d?.day) === day) || days[day - 1];
    const meals = Array.isArray(dayData?.meals) ? dayData.meals : [];
    for (const type of MEAL_TYPES) {
      const dishes = meals.filter((m) => m?.meal_type === type && String(m.food_name || '').trim());
      if (!dishes.length) {
        throw new gemini.GeminiError(`AI trả về thực đơn còn thiếu (ngày ${day}, ${MEAL_LABELS[type].toLowerCase()}), vui lòng thử lại.`);
      }
      for (const m of dishes.slice(0, 3)) {
        items.push({
          day_number: day,
          meal_type: type,
          food_name: String(m.food_name).trim().slice(0, 120),
          portion: String(m.portion || '').trim().slice(0, 80),
          calories: toNumber(m.calories),
          protein: toNumber(m.protein),
          carbs: toNumber(m.carbs),
          fat: toNumber(m.fat),
        });
      }
    }
  }
  return items;
}

/** Các ngày có tổng calo lệch quá 10%: [{ day, calories }] */
function findOffDays(items, targetCalories) {
  const off = [];
  for (let day = 1; day <= 7; day++) {
    const total = items.filter((i) => i.day_number === day).reduce((s, i) => s + i.calories, 0);
    if (Math.abs(total - targetCalories) / targetCalories > MAX_DEVIATION) off.push({ day, calories: Math.round(total) });
  }
  return off;
}

/**
 * UC05 - Tạo thực đơn 7 ngày mới cho user, lưu DB, đặt làm thực đơn hiện tại
 * (is_current = 1, các thực đơn cũ của user = 0). Trả về thực đơn kèm items (giống getCurrent).
 * Ném Error (err.code = 'NO_PROFILE') nếu user chưa có hồ sơ sức khỏe, GeminiError nếu AI lỗi.
 * Nếu sau 1 lần thử lại vẫn có ngày lệch calo quá 10%, vẫn lưu và trả kèm plan.warning.
 *
 * @param {number} userId
 * @param {string} [extraRequest] yêu cầu thêm: ăn chay, ngân sách thấp...
 */
async function generate(userId, extraRequest) {
  const profile = getProfile(userId);
  if (!profile) {
    const err = new Error('Bạn cần cập nhật hồ sơ sức khỏe trước khi tạo thực đơn.');
    err.code = 'NO_PROFILE';
    throw err;
  }

  const { targetCalories } = calculateFromProfile(profile);
  const request = String(extraRequest || '').trim().slice(0, MAX_EXTRA_REQUEST) || null;

  let items = normalizeItems(await gemini.generateJson(buildPrompt(profile, targetCalories, request), SYSTEM_INSTRUCTION));
  let offDays = findOffDays(items, targetCalories);

  if (offDays.length) {
    const feedback =
      `Lần trước tổng calo của các ngày sau bị lệch quá 10% so với ${targetCalories} kcal: ` +
      offDays.map((d) => `ngày ${d.day} (${d.calories} kcal)`).join(', ') +
      '. Hãy điều chỉnh khẩu phần cho đúng.';
    const retryItems = normalizeItems(
      await gemini.generateJson(buildPrompt(profile, targetCalories, request, feedback), SYSTEM_INSTRUCTION)
    );
    const retryOffDays = findOffDays(retryItems, targetCalories);
    if (retryOffDays.length <= offDays.length) {
      items = retryItems;
      offDays = retryOffDays;
    }
  }

  const insertPlan = db.prepare(
    'INSERT INTO meal_plans (user_id, target_calories, extra_request, is_current) VALUES (?, ?, ?, 1)'
  );
  const insertItem = db.prepare(
    `INSERT INTO meal_plan_items (meal_plan_id, day_number, meal_type, food_name, portion, calories, protein, carbs, fat)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    db.prepare('UPDATE meal_plans SET is_current = 0 WHERE user_id = ?').run(userId);
    const { lastInsertRowid: planId } = insertPlan.run(userId, targetCalories, request);
    for (const i of items) {
      insertItem.run(planId, i.day_number, i.meal_type, i.food_name, i.portion, i.calories, i.protein, i.carbs, i.fat);
    }
  })();

  const plan = getCurrent(userId);
  if (offDays.length) {
    plan.warning =
      `Tổng calo của ${offDays.map((d) => `ngày ${d.day}`).join(', ')} còn lệch hơn 10% so với mục tiêu. ` +
      'Bạn có thể tạo lại hoặc tự điều chỉnh khẩu phần.';
  }
  return plan;
}

// ---------- Hai hàm đọc dữ liệu, nhóm trưởng viết sẵn để Người 4 dùng được ngay ----------

function loadItems(planId) {
  return db
    .prepare(
      `SELECT * FROM meal_plan_items WHERE meal_plan_id = ?
       ORDER BY day_number,
         CASE meal_type WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'dinner' THEN 3 ELSE 4 END, id`
    )
    .all(planId);
}

/** UC06 - Thực đơn hiện tại kèm danh sách món (plan.items), hoặc null nếu chưa có. */
function getCurrent(userId) {
  const plan = db
    .prepare('SELECT * FROM meal_plans WHERE user_id = ? AND is_current = 1 ORDER BY created_at DESC LIMIT 1')
    .get(userId);
  if (!plan) return null;
  plan.items = loadItems(plan.id);
  return plan;
}

/** UC08 - Danh sách thực đơn đã tạo, mới nhất trước (không kèm items). */
function getHistory(userId) {
  return db.prepare('SELECT * FROM meal_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(userId);
}

// ---------- Hàm thêm cho trang Lịch sử (Người 3) ----------

/** UC08 - Một thực đơn kèm items, chỉ khi thuộc về user; không có thì null. */
function getById(userId, planId) {
  const plan = db.prepare('SELECT * FROM meal_plans WHERE id = ? AND user_id = ?').get(planId, userId);
  if (!plan) return null;
  plan.items = loadItems(plan.id);
  return plan;
}

/** UC08 - Đặt một thực đơn cũ làm thực đơn hiện tại. Trả về false nếu không tìm thấy. */
function setCurrent(userId, planId) {
  const exists = db.prepare('SELECT 1 FROM meal_plans WHERE id = ? AND user_id = ?').get(planId, userId);
  if (!exists) return false;
  db.transaction(() => {
    db.prepare('UPDATE meal_plans SET is_current = 0 WHERE user_id = ?').run(userId);
    db.prepare('UPDATE meal_plans SET is_current = 1 WHERE id = ?').run(planId);
  })();
  return true;
}

/** Gom món theo ngày để hiển thị: [{ day, meals: { breakfast: [...], ... }, totals }] */
function groupByDay(plan) {
  const days = [];
  for (let day = 1; day <= 7; day++) {
    const items = plan.items.filter((i) => i.day_number === day);
    const meals = Object.fromEntries(MEAL_TYPES.map((t) => [t, items.filter((i) => i.meal_type === t)]));
    const sum = (key) => Math.round(items.reduce((s, i) => s + i[key], 0));
    days.push({ day, meals, totals: { calories: sum('calories'), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') } });
  }
  return days;
}

module.exports = {
  generate, getCurrent, getHistory,
  getById, setCurrent, groupByDay, getProfile, calculateFromProfile,
  MEAL_TYPES, MEAL_LABELS, GOAL_LABELS, MAX_EXTRA_REQUEST,
};
