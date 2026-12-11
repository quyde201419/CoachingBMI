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
const GOAL_ADJUSTMENT = { lose: -500, maintain: 0, gain: 300 };
const MIN_CALORIES = { female: 1200, male: 1500 };

function bmiCategoryOf(bmi) {
  if (bmi < 18.5) return 'Gầy';
  if (bmi < 23) return 'Bình thường';
  if (bmi < 25) return 'Thừa cân';
  return 'Béo phì';
}

function calculate(input) {
  const heightCm = Number(input.heightCm);
  const weightKg = Number(input.weightKg);
  const age = Number(input.age);
  const { gender, activityLevel, goal } = input;

  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;

  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const bmr = gender === 'female' ? base - 161 : base + 5;
  const tdee = bmr * (ACTIVITY_FACTORS[activityLevel] ?? ACTIVITY_FACTORS.light);

  let targetCalories = Math.round(tdee + (GOAL_ADJUSTMENT[goal] ?? 0));
  let warning = null;
  const minCalories = MIN_CALORIES[gender === 'female' ? 'female' : 'male'];
  if (targetCalories < minCalories) {
    targetCalories = minCalories;
    warning = `Lượng calo tính ra thấp hơn mức an toàn, hệ thống dùng mức tối thiểu ${minCalories} kcal/ngày.`;
  }

  return {
    bmi,
    bmiCategory: bmiCategoryOf(bmi),
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    targetCalories,
    warning,
  };
}

module.exports = { calculate, ACTIVITY_FACTORS };
