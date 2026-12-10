// ============================================================
//  NGƯỜI 3 PHỤ TRÁCH - UC05 Tạo thực đơn, UC06 Xem thực đơn, UC08 Lịch sử
//  Tên hàm do nhóm trưởng định nghĩa - KHÔNG tự ý đổi, vì Người 4 (AI Agent) gọi các hàm này.
// ============================================================
const db = require('../db');
const gemini = require('./geminiService');
const nutrition = require('./nutritionCalculator');

/**
 * UC05 - Tạo thực đơn 7 ngày mới cho user, lưu DB, đặt làm thực đơn hiện tại
 * (is_current = 1, các thực đơn cũ của user = 0). Trả về thực đơn kèm items (giống getCurrent).
 * Ném Error nếu user chưa có hồ sơ sức khỏe, GeminiError nếu AI lỗi.
 *
 * Gợi ý các bước (xem đặc tả UC05 trong file Word):
 *  1. Đọc health_profiles của user -> nutrition.calculate(...) lấy targetCalories
 *  2. Viết prompt mô tả rõ cấu trúc JSON (7 ngày x 4 bữa, mỗi món: tên, khẩu phần, calo, protein, carbs, fat)
 *  3. const result = await gemini.generateJson(prompt, systemInstruction)
 *  4. Tự cộng tổng calo mỗi ngày, lệch quá 10% thì xử lý theo đặc tả
 *  5. Lưu meal_plans + meal_plan_items trong 1 transaction (db.transaction)
 *
 * @param {number} userId
 * @param {string} [extraRequest] yêu cầu thêm: ăn chay, ngân sách thấp...
 */
async function generate(userId, extraRequest) {
  // TODO (Người 3)
  throw new Error('UC05 chưa được cài đặt (Người 3).');
}

// ---------- Hai hàm đọc dữ liệu, nhóm trưởng viết sẵn để Người 4 dùng được ngay ----------

/** UC06 - Thực đơn hiện tại kèm danh sách món (plan.items), hoặc null nếu chưa có. */
function getCurrent(userId) {
  const plan = db
    .prepare('SELECT * FROM meal_plans WHERE user_id = ? AND is_current = 1 ORDER BY created_at DESC LIMIT 1')
    .get(userId);
  if (!plan) return null;
  plan.items = db
    .prepare(
      `SELECT * FROM meal_plan_items WHERE meal_plan_id = ?
       ORDER BY day_number,
         CASE meal_type WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'dinner' THEN 3 ELSE 4 END`
    )
    .all(plan.id);
  return plan;
}

/** UC08 - Danh sách thực đơn đã tạo, mới nhất trước (không kèm items). */
function getHistory(userId) {
  return db.prepare('SELECT * FROM meal_plans WHERE user_id = ? ORDER BY created_at DESC').all(userId);
}

module.exports = { generate, getCurrent, getHistory };
