// ============================================================
//  NGƯỜI 2 PHỤ TRÁCH - UC03 Tính BMI và lượng calo (bằng code, không dùng AI)
//  Tên hàm, tham số và kết quả trả về do nhóm trưởng định nghĩa - KHÔNG tự ý đổi,
//  vì Người 3 (tạo thực đơn) và Người 4 (AI Agent) gọi hàm này.
// ============================================================
//
// Công thức (xem đặc tả UC03 trong file Word):
//  - BMI = kg / (m)^2 ; phân loại châu Á: <18.5 Gầy, 18.5-22.9 Bình thường, 23-24.9 Thừa cân, >=25 Béo phì
//  - BMR (Mifflin-St Jeor): Nam = 10*kg + 6.25*cm - 5*tuổi + 5 ; Nữ = 10*kg + 6.25*cm - 5*tuổi - 161
//  - TDEE = BMR * hệ số vận động (ACTIVITY_FACTORS bên dưới)
//  - Calo mục tiêu = TDEE - 500 (lose) / TDEE (maintain) / TDEE + 300 (gain)
//  - Ngưỡng tối thiểu: 1200 (nữ), 1500 (nam) -> nếu thấp hơn thì dùng ngưỡng và trả warning

const ACTIVITY_FACTORS = {
  sedentary: 1.2,      // ít vận động
  light: 1.375,        // vận động nhẹ 1-3 buổi/tuần
  moderate: 1.55,      // vừa phải 3-5 buổi/tuần
  active: 1.725,       // nhiều 6-7 buổi/tuần
  very_active: 1.9,    // rất nhiều / lao động nặng
};

/**
 * @param {{ heightCm: number, weightKg: number, age: number,
 *           gender: 'male'|'female',
 *           activityLevel: 'sedentary'|'light'|'moderate'|'active'|'very_active',
 *           goal: 'lose'|'maintain'|'gain' }} input
 * @returns {{ bmi: number,            // làm tròn 1 chữ số
 *             bmiCategory: string,    // 'Gầy' | 'Bình thường' | 'Thừa cân' | 'Béo phì'
 *             bmr: number, tdee: number,
 *             targetCalories: number, // kcal/ngày, số nguyên
 *             warning: string|null }}
 */
function calculate(input) {
  // TODO (Người 2): viết phần tính toán ở đây.
  throw new Error('UC03 chưa được cài đặt (Người 2).');
}

module.exports = { calculate, ACTIVITY_FACTORS };
