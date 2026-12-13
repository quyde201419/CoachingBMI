// ============================================================
//  NGƯỜI 4 PHỤ TRÁCH - UC10: 6 công cụ (tool) của AI Agent
//  Mỗi tool gồm:
//    label        tên tiếng Việt, hiện trong log trên trang chat
//    declaration  mô tả gửi cho Gemini (functionDeclarations) để AI biết khi nào cần gọi
//    run(userId, args) -> { result, summary }
//                 result gửi lại cho AI, summary là 1 dòng hiện trong log
//  userId LUÔN lấy từ phiên đăng nhập, AI không được chọn -> không xem/sửa được dữ liệu người khác.
// ============================================================
const db = require('../db');
const { GeminiError } = require('../services/geminiService');
const nutrition = require('../services/nutritionCalculator'); // Người 2
const menuService = require('../services/menuService');       // Người 3
const { swapDish, SwapError } = require('./swapDish');

/** Lỗi do tham số / dữ liệu, message gửi lại cho AI để nó giải thích cho người dùng. */
class ToolError extends Error {}

const NO_PROFILE = 'Chưa có hồ sơ sức khỏe, cần nhập ở mục "Hồ sơ" trên menu.';
const NO_PLAN = 'Chưa có thực đơn nào, cần tạo thực đơn 7 ngày trước.';

// Giới hạn khớp chú thích trong schema.sql (bảng health_profiles)
const LIMITS = {
  height_cm: [100, 250, 'Chiều cao', 'cm'],
  weight_kg: [25, 300, 'Cân nặng', 'kg'],
  age: [15, 80, 'Tuổi', 'tuổi'],
};
const GENDERS = ['male', 'female'];
const ACTIVITY_LEVELS = Object.keys(nutrition.ACTIVITY_FACTORS);
const GOALS = Object.keys(menuService.GOAL_LABELS);

function checkNumber(key, value) {
  const [min, max, label, unit] = LIMITS[key];
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new ToolError(`${label} phải từ ${min} đến ${max} ${unit}.`);
  return Math.round(n * 10) / 10;
}

function checkEnum(value, allowed, name) {
  if (!allowed.includes(value)) throw new ToolError(`${name} phải là một trong: ${allowed.join(', ')}.`);
  return value;
}

/** Bỏ dấu để tìm kiếm: "Phở Bò" -> "pho bo". */
const stripAccents = (text) =>
  String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

// ---------- 1. Tính BMI & calo ----------
const calculateNutrition = {
  label: 'Tính BMI & calo',
  declaration: {
    name: 'calculate_nutrition',
    description:
      'Xem hồ sơ sức khỏe của người dùng và tính BMI, BMR, TDEE, calo mục tiêu mỗi ngày. ' +
      'Không truyền tham số thì tính theo hồ sơ đã lưu. Truyền tham số để tính thử với chỉ số khác (không lưu vào hồ sơ).',
    parameters: {
      type: 'OBJECT',
      properties: {
        height_cm: { type: 'NUMBER', description: 'Chiều cao (cm), 100-250' },
        weight_kg: { type: 'NUMBER', description: 'Cân nặng (kg), 25-300' },
        age: { type: 'INTEGER', description: 'Tuổi, 15-80' },
        gender: { type: 'STRING', enum: GENDERS },
        activity_level: { type: 'STRING', enum: ACTIVITY_LEVELS, description: 'Mức vận động' },
        goal: { type: 'STRING', enum: GOALS, description: 'lose = giảm cân, maintain = giữ cân, gain = tăng cân' },
      },
    },
  },
  run(userId, args) {
    const saved = menuService.getProfile(userId);
    const p = { activity_level: 'light', goal: 'maintain', ...saved };
    const keys = ['height_cm', 'weight_kg', 'age', 'gender', 'activity_level', 'goal'];
    const changed = keys.filter((k) => args[k] !== undefined && args[k] !== null);
    for (const k of changed) p[k] = args[k];

    const missing = keys.filter((k) => p[k] === undefined || p[k] === null);
    if (missing.length) {
      const names = { height_cm: 'chiều cao', weight_kg: 'cân nặng', age: 'tuổi', gender: 'giới tính' };
      throw new ToolError(`${NO_PROFILE} Muốn tính thử thì cho biết thêm: ${missing.map((k) => names[k] || k).join(', ')}.`);
    }

    for (const k of Object.keys(LIMITS)) p[k] = checkNumber(k, p[k]);
    checkEnum(p.gender, GENDERS, 'gender');
    checkEnum(p.activity_level, ACTIVITY_LEVELS, 'activity_level');
    checkEnum(p.goal, GOALS, 'goal');

    const calc = menuService.calculateFromProfile(p);
    return {
      result: {
        based_on: changed.length ? 'Tính thử, không lưu vào hồ sơ' : 'Hồ sơ đã lưu',
        profile: {
          ...Object.fromEntries(keys.map((k) => [k, p[k]])),
          allergies: saved?.allergies || null,
          diet_type: saved?.diet_type || null,
        },
        ...calc,
      },
      summary: `BMI ${calc.bmi} (${calc.bmiCategory}), mục tiêu ${calc.targetCalories} kcal/ngày`,
    };
  },
};

// ---------- 2. Tra cứu món ăn ----------
const MAX_FOODS = 10;
const searchFoods = {
  label: 'Tra cứu món ăn',
  declaration: {
    name: 'search_foods',
    description:
      'Tra calo và dinh dưỡng của món ăn trong cơ sở dữ liệu của website. Dùng khi người dùng hỏi một món bao nhiêu calo, ' +
      'hoặc muốn tìm món theo mức calo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        keyword: { type: 'STRING', description: 'Tên món hoặc một phần tên, ví dụ "phở", "cá". Bỏ trống để lấy mọi món.' },
        max_calories: { type: 'NUMBER', description: 'Chỉ lấy món có calo không vượt quá số này' },
      },
    },
  },
  run(_userId, args) {
    const keyword = String(args.keyword || '').trim();
    const words = stripAccents(keyword).split(/\s+/).filter(Boolean);
    const max = args.max_calories == null ? Infinity : Number(args.max_calories);
    if (Number.isNaN(max)) throw new ToolError('max_calories phải là số.');

    // Lọc bằng JS vì LIKE của SQLite không bỏ được dấu tiếng Việt; danh mục chỉ khoảng 100 món
    const found = db
      .prepare('SELECT name, serving_size, calories, protein, carbs, fat FROM foods ORDER BY calories')
      .all()
      .filter((f) => f.calories <= max && words.every((w) => stripAccents(f.name).includes(w)));
    return {
      result: {
        total_found: found.length,
        foods: found.slice(0, MAX_FOODS),
        note: found.length ? undefined : 'Không có trong cơ sở dữ liệu. Nếu ước lượng thì phải nói rõ là ước lượng.',
      },
      summary: `${keyword ? `"${keyword}": ` : ''}${found.length ? `tìm thấy ${found.length} món` : 'không tìm thấy món nào'}`,
    };
  },
};

// ---------- 3. Xem thực đơn hiện tại ----------
const getMealPlan = {
  label: 'Xem thực đơn',
  declaration: {
    name: 'get_meal_plan',
    description:
      'Xem thực đơn hiện tại của người dùng, kèm item_id của từng món (cần cho swap_dish). ' +
      'Thực đơn đánh số ngày 1-7, không gắn với thứ trong tuần. Bỏ trống day để xem cả 7 ngày.',
    parameters: {
      type: 'OBJECT',
      properties: { day: { type: 'INTEGER', description: 'Ngày 1-7' } },
    },
  },
  run(userId, args) {
    const plan = menuService.getCurrent(userId);
    if (!plan) throw new ToolError(NO_PLAN);
    const day = args.day == null ? null : Number(args.day);
    if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 7)) throw new ToolError('day phải từ 1 đến 7.');

    const days = menuService
      .groupByDay(plan)
      .filter((d) => day === null || d.day === day)
      .map((d) => ({
        day: d.day,
        totals: d.totals,
        meals: Object.fromEntries(
          Object.entries(d.meals).map(([type, items]) => [
            type,
            items.map((i) => ({ item_id: i.id, food_name: i.food_name, portion: i.portion, calories: i.calories })),
          ])
        ),
      }));
    return {
      result: { target_calories: plan.target_calories, extra_request: plan.extra_request, days },
      summary: day ? `Ngày ${day}: ${days[0].totals.calories} kcal` : 'Cả 7 ngày',
    };
  },
};

// ---------- 4. Tạo thực đơn mới ----------
const createMealPlan = {
  label: 'Tạo thực đơn 7 ngày',
  declaration: {
    name: 'create_meal_plan',
    description:
      'Tạo thực đơn 7 ngày MỚI từ hồ sơ sức khỏe và đặt làm thực đơn hiện tại (thực đơn cũ chuyển vào lịch sử). ' +
      'Mất khoảng 1 phút. CHỈ gọi khi người dùng yêu cầu rõ ràng hoặc đã đồng ý tạo thực đơn mới. ' +
      'Muốn đổi một món thì dùng swap_dish.',
    parameters: {
      type: 'OBJECT',
      properties: {
        extra_request: { type: 'STRING', description: 'Yêu cầu thêm: ăn chay, ngân sách thấp, ít dầu mỡ...' },
      },
    },
  },
  async run(userId, args) {
    const plan = await menuService.generate(userId, args.extra_request);
    const days = menuService.groupByDay(plan).map((d) => ({
      day: d.day,
      calories: d.totals.calories,
      dishes: Object.values(d.meals).flat().map((i) => i.food_name),
    }));
    return {
      result: { target_calories: plan.target_calories, warning: plan.warning || null, days },
      summary: `Đã tạo thực đơn ${plan.target_calories} kcal/ngày`,
    };
  },
};

// ---------- 5. Đổi món (UC07) ----------
const swapDishTool = {
  label: 'Đổi món',
  declaration: {
    name: 'swap_dish',
    description:
      'Đổi MỘT món trong thực đơn hiện tại sang món khác và lưu lại. Hệ thống tự chọn món mới theo calo, dị ứng và mong muốn. ' +
      'Phải gọi get_meal_plan trước để lấy đúng item_id. Chỉ gọi khi người dùng muốn đổi món.',
    parameters: {
      type: 'OBJECT',
      properties: {
        item_id: { type: 'INTEGER', description: 'item_id của món cần đổi, lấy từ get_meal_plan' },
        request: { type: 'STRING', description: 'Mong muốn cho món mới, ví dụ "món nước", "ít calo hơn", "đổi thành bún chả"' },
      },
      required: ['item_id'],
    },
  },
  async run(userId, args) {
    const r = await swapDish(userId, args.item_id, args.request);
    return {
      result: r,
      summary: `Ngày ${r.day}: ${r.oldDish.food_name} → ${r.newDish.food_name} (${Math.round(r.newDish.calories)} kcal)`,
    };
  },
};

// ---------- 6. Ghi cân nặng ----------
const logWeight = {
  label: 'Ghi cân nặng',
  declaration: {
    name: 'log_weight',
    description:
      'Ghi cân nặng HÔM NAY của người dùng vào nhật ký và cập nhật hồ sơ. Chỉ gọi khi người dùng báo cân nặng hiện tại ' +
      'của chính họ, không gọi khi họ chỉ hỏi giả định.',
    parameters: {
      type: 'OBJECT',
      properties: { weight_kg: { type: 'NUMBER', description: 'Cân nặng (kg), 25-300' } },
      required: ['weight_kg'],
    },
  },
  run(userId, args) {
    const kg = checkNumber('weight_kg', args.weight_kg);
    const previous = db
      .prepare(
        `SELECT weight_kg, log_date FROM weight_logs
         WHERE user_id = ? AND log_date < date('now', 'localtime') ORDER BY log_date DESC, id DESC LIMIT 1`
      )
      .get(userId);
    // Mỗi ngày giữ 1 lần ghi, và cân nặng trong hồ sơ luôn là số mới nhất (giống trang Cân nặng của Người 2)
    db.transaction(() => {
      const updated = db
        .prepare("UPDATE weight_logs SET weight_kg = ? WHERE user_id = ? AND log_date = date('now', 'localtime')")
        .run(kg, userId);
      if (!updated.changes) db.prepare('INSERT INTO weight_logs (user_id, weight_kg) VALUES (?, ?)').run(userId, kg);
      db.prepare("UPDATE health_profiles SET weight_kg = ?, updated_at = datetime('now', 'localtime') WHERE user_id = ?")
        .run(kg, userId);
    })();

    const profile = menuService.getProfile(userId);
    const calc = profile ? menuService.calculateFromProfile(profile) : null;
    const change = previous ? Math.round((kg - previous.weight_kg) * 10) / 10 : null;
    return {
      result: {
        saved_weight_kg: kg,
        previous: previous || null,
        change_kg: change,
        bmi: calc?.bmi ?? null,
        bmiCategory: calc?.bmiCategory ?? null,
        targetCalories: calc?.targetCalories ?? null,
      },
      summary: `Đã ghi ${kg} kg${change === null ? '' : ` (${change > 0 ? '+' : ''}${change} kg so với lần trước)`}`,
    };
  },
};

const TOOLS = [calculateNutrition, searchFoods, getMealPlan, createMealPlan, swapDishTool, logWeight];
const byName = new Map(TOOLS.map((t) => [t.declaration.name, t]));
const functionDeclarations = TOOLS.map((t) => t.declaration);

/**
 * Chạy một tool do AI yêu cầu. Lỗi dự kiến được (thiếu hồ sơ, sai tham số, AI quá tải...) trả về dạng
 * { error } để AI giải thích cho người dùng; lỗi lập trình thì ghi ra console, không lộ chi tiết.
 * @returns {Promise<{ response: object, log: { name: string, label: string, ok: boolean, summary: string } }>}
 */
async function runTool(userId, name, args) {
  const tool = byName.get(name);
  const label = tool?.label || String(name);
  try {
    if (!tool) throw new ToolError(`Không có công cụ "${name}".`);
    const { result, summary } = await tool.run(userId, args || {});
    return { response: { result }, log: { name, label, ok: true, summary } };
  } catch (err) {
    const expected =
      err instanceof ToolError || err instanceof SwapError || err instanceof GeminiError || err.code === 'NO_PROFILE';
    if (!expected) console.error(`[agent] Lỗi tool ${name}:`, err);
    const message = expected ? err.message : 'Công cụ gặp lỗi, vui lòng thử lại sau.';
    return { response: { error: message }, log: { name, label, ok: false, summary: message } };
  }
}

module.exports = { functionDeclarations, runTool };
