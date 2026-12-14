// ============================================================
//  NGƯỜI 4 PHỤ TRÁCH - UC07 Đổi món bằng AI
//  Dùng ở 2 nơi: nút "Đổi món" trên trang thực đơn (routes/chat.js) và tool swap_dish của AI Agent.
// ============================================================
const db = require('../db');
const gemini = require('../services/geminiService');
const menuService = require('../services/menuService');

const MAX_REQUEST = 200;
const MAX_ATTEMPTS = 2;
const MAX_DEVIATION = 0.1; // tổng calo ngày lệch quá 10% thì cảnh báo, giống lúc tạo thực đơn

const SYSTEM_INSTRUCTION =
  'Bạn là chuyên gia dinh dưỡng người Việt Nam. Bạn đề xuất món thay thế trong thực đơn, dùng món Việt quen thuộc, ' +
  'nguyên liệu dễ mua. Số liệu dinh dưỡng phải sát thực tế. Chỉ trả về JSON đúng cấu trúc được yêu cầu.';

/** Lỗi do dữ liệu người dùng (không tìm thấy món...), message hiện thẳng cho người dùng được. */
class SwapError extends Error {}

/** "Tôm rang (muối)" -> " tôm rang muối ". Giữ dấu tiếng Việt để "bò" khác "bơ". */
const toWords = (text) =>
  ` ${String(text || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Trả về mục dị ứng xuất hiện trong tên món, hoặc null. */
function findAllergy(foodName, allergies) {
  const name = toWords(foodName);
  return (
    String(allergies || '')
      .split(/[,;\n]/)
      .map((a) => a.trim())
      .find((a) => toWords(a).trim() && name.includes(toWords(a))) || null
  );
}

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
};

function buildPrompt({ item, plan, profile, dayItems, request, feedback }) {
  const sameMeal = dayItems.filter((i) => i.meal_type === item.meal_type && i.id !== item.id);
  const usedNames = [...new Set(plan.items.map((i) => i.food_name))];
  const lines = [
    `Hãy đề xuất MỘT món khác thay cho món "${item.food_name}" (${item.portion || 'không rõ khẩu phần'}, ${item.calories} kcal).`,
    `- Bữa: ${menuService.MEAL_LABELS[item.meal_type]}, ngày ${item.day_number}`,
    `- Món ăn cùng bữa: ${sameMeal.map((i) => i.food_name).join(', ') || 'Không có'}`,
    `- Các món đã có trong thực đơn, tránh lặp lại: ${usedNames.join(', ')}`,
    `- Chế độ ăn: ${profile?.diet_type || 'Bình thường'}`,
    `- Dị ứng / không ăn: ${profile?.allergies || 'Không có'}. TUYỆT ĐỐI không dùng các món hoặc nguyên liệu này.`,
  ];
  if (plan.extra_request) lines.push(`- Yêu cầu ban đầu của thực đơn: ${plan.extra_request}`);
  if (request) lines.push(`- Mong muốn của người dùng cho món mới: ${request}`);
  lines.push(
    `- Calo món mới nên gần ${item.calories} kcal (lệch không quá 15%), trừ khi người dùng muốn khác.`,
    '- portion là khẩu phần cụ thể, ví dụ "1 bát (150g)". calories là kcal, protein/carbs/fat là gam, đều là số.',
    '- ingredients liệt kê đầy đủ nguyên liệu theo công thức truyền thống, kể cả topping, nước dùng và mắm (mắm tôm, mắm ruốc...).'
  );
  if (feedback) lines.push('', feedback);
  lines.push(
    '',
    'Trả về JSON đúng cấu trúc:',
    '{"food_name":"Phở bò","ingredients":["bánh phở","thịt bò","hành","nước dùng xương bò"],"portion":"1 tô (500g)","calories":430,"protein":25,"carbs":55,"fat":11}'
  );
  return lines.join('\n');
}

/** Chuẩn hóa món AI trả về và tìm lý do không dùng được. */
function checkDish(result, item, profile) {
  const raw = Array.isArray(result) ? result[0] : result;
  const dish = {
    food_name: String(raw?.food_name || '').trim().slice(0, 120),
    portion: String(raw?.portion || '').trim().slice(0, 80),
    calories: toNumber(raw?.calories),
    protein: toNumber(raw?.protein),
    carbs: toNumber(raw?.carbs),
    fat: toNumber(raw?.fat),
  };
  if (!dish.food_name || dish.calories <= 0) return { dish, problem: 'Lần trước thiếu tên món hoặc số calo.' };
  if (toWords(dish.food_name) === toWords(item.food_name)) {
    return { dish, problem: `Lần trước bạn trả về đúng món cũ "${item.food_name}". Hãy chọn món khác.` };
  }
  // Tên món chưa đủ: "Hủ tiếu Nam Vang" không có chữ "tôm" nhưng thường có tôm -> kiểm tra cả nguyên liệu
  const ingredients = [].concat(raw.ingredients || []).join(', ');
  const allergy = findAllergy(`${dish.food_name}, ${ingredients}`, profile?.allergies);
  if (allergy) return { dish, problem: `Món "${dish.food_name}" có "${allergy}" mà người dùng dị ứng. Hãy chọn món khác.` };
  return { dish, problem: null };
}

/**
 * Đổi một món trong THỰC ĐƠN HIỆN TẠI của user bằng món AI đề xuất, lưu vào CSDL.
 * Ném SwapError nếu không tìm thấy món, GeminiError nếu AI lỗi (khi đó thực đơn giữ nguyên).
 *
 * @param {number} userId
 * @param {number} itemId   id trong bảng meal_plan_items
 * @param {string} [userRequest]  mong muốn cho món mới: "món nước", "ít dầu mỡ"...
 * @returns {Promise<{ day: number, mealType: string, oldDish: object, newDish: object,
 *                     dayCalories: number, targetCalories: number, warning: string|null }>}
 */
async function swapDish(userId, itemId, userRequest) {
  const plan = menuService.getCurrent(userId);
  if (!plan) throw new SwapError('Bạn chưa có thực đơn nào. Hãy tạo thực đơn trước.');
  const item = plan.items.find((i) => i.id === Number(itemId));
  if (!item) throw new SwapError('Không tìm thấy món này trong thực đơn hiện tại của bạn.');

  const profile = menuService.getProfile(userId);
  const request = String(userRequest || '').trim().slice(0, MAX_REQUEST);
  const dayItems = plan.items.filter((i) => i.day_number === item.day_number);

  let checked = { problem: null };
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const prompt = buildPrompt({ item, plan, profile, dayItems, request, feedback: checked.problem });
    checked = checkDish(await gemini.generateJson(prompt, SYSTEM_INSTRUCTION), item, profile);
    if (!checked.problem) break;
  }
  if (checked.problem) throw new gemini.GeminiError('AI chưa tìm được món thay thế phù hợp, vui lòng thử lại.');

  const { dish } = checked;
  // Điều kiện food_name: trong lúc chờ AI, món có thể đã bị đổi ở tab khác -> không ghi đè
  const { changes } = db
    .prepare(
      `UPDATE meal_plan_items SET food_name = ?, portion = ?, calories = ?, protein = ?, carbs = ?, fat = ?
       WHERE id = ? AND food_name = ?`
    )
    .run(dish.food_name, dish.portion, dish.calories, dish.protein, dish.carbs, dish.fat, item.id, item.food_name);
  if (!changes) throw new SwapError('Món này vừa được thay đổi ở nơi khác. Hãy tải lại trang và thử lại.');

  const dayCalories = Math.round(dayItems.reduce((s, i) => s + (i.id === item.id ? dish.calories : i.calories), 0));
  const off = Math.abs(dayCalories - plan.target_calories) / plan.target_calories > MAX_DEVIATION;
  const warnings = [];
  if (off) warnings.push(`Tổng calo ngày ${item.day_number} là ${dayCalories} kcal, lệch hơn 10% so với mục tiêu ${plan.target_calories} kcal.`);
  // Nguyên liệu do AI liệt kê, món mua ngoài có thể khác công thức
  if (profile?.allergies) warnings.push(`Bạn dị ứng ${profile.allergies}, hãy kiểm tra lại nguyên liệu trước khi ăn.`);
  return {
    day: item.day_number,
    mealType: item.meal_type,
    oldDish: { food_name: item.food_name, calories: item.calories },
    newDish: dish,
    dayCalories,
    targetCalories: plan.target_calories,
    warning: warnings.join(' ') || null,
  };
}

module.exports = { swapDish, findAllergy, SwapError, MAX_REQUEST };
