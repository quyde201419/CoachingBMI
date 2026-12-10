// Dữ liệu mẫu, chạy tự động khi khởi động app (chỉ thêm nếu chưa có).
const bcrypt = require('bcryptjs');
const db = require('./index');
const config = require('../config');

// Vài món mẫu để cả nhóm test. Người 5 bổ sung thêm (50-100 món) qua trang Admin.
// Số liệu là ước lượng tham khảo.
const SAMPLE_FOODS = [
  ['Cơm trắng', '1 bát (150g)', 195, 4, 43, 0.4],
  ['Phở bò', '1 tô (500g)', 430, 25, 55, 11],
  ['Bánh mì trứng', '1 ổ', 350, 14, 45, 12],
  ['Ức gà luộc', '100g', 165, 31, 0, 3.6],
  ['Trứng luộc', '1 quả (50g)', 78, 6.3, 0.6, 5.3],
  ['Rau muống xào tỏi', '1 đĩa (150g)', 110, 4, 8, 7],
  ['Cá hồi áp chảo', '100g', 208, 20, 0, 13],
  ['Đậu phụ sốt cà chua', '1 đĩa (200g)', 180, 12, 10, 10],
  ['Chuối', '1 quả (120g)', 105, 1.3, 27, 0.4],
  ['Sữa chua không đường', '1 hộp (100g)', 60, 3.5, 4.7, 3.3],
  ['Yến mạch nấu sữa', '1 bát (250g)', 280, 11, 45, 6],
  ['Thịt heo luộc', '100g', 240, 27, 0, 14],
];

function seedFoods() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM foods').get();
  if (n > 0) return;
  const insert = db.prepare(
    'INSERT INTO foods (name, serving_size, calories, protein, carbs, fat) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertAll = db.transaction((rows) => rows.forEach((r) => insert.run(...r)));
  insertAll(SAMPLE_FOODS);
  console.log(`[seed] Đã thêm ${SAMPLE_FOODS.length} món ăn mẫu`);
}

// Tạo tài khoản Admin lần đầu, lấy email/mật khẩu từ .env (SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD)
function seedAdmin() {
  const { email, password } = config.seedAdmin;
  if (!email || !password) return;
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?').get(email.toLowerCase());
  if (exists) return;
  db.prepare(
    "INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'admin')"
  ).run('Quản trị viên', email.toLowerCase(), bcrypt.hashSync(password, 10));
  console.log(`[seed] Đã tạo tài khoản Admin: ${email}`);
}

// Tài khoản mẫu để cả nhóm test và demo (danh sách cũng ghi trong README.md, mục "Tài khoản mẫu").
// CHỈ dùng trên máy cá nhân, không dùng khi đưa web lên mạng.
const SAMPLE_PASSWORD_USER = 'Demo@123';
const SAMPLE_PASSWORD_ADMIN = 'Admin@123';
const SAMPLE_USERS = [
  { name: 'Admin Demo', email: 'admin.demo@coachingbmi.local', role: 'admin' },
  {
    name: 'Nguyễn Văn An', email: 'an@coachingbmi.local',
    // Nam, thừa cân, muốn giảm cân - có sẵn lịch sử cân nặng
    profile: { height: 170, weight: 75, age: 22, gender: 'male', activity: 'moderate', goal: 'lose', allergies: null, diet: 'Bình thường' },
    weights: [[28, 77.5], [21, 76.8], [14, 76.2], [7, 75.6], [0, 75]],
  },
  {
    name: 'Trần Thị Bình', email: 'binh@coachingbmi.local',
    // Nữ, gầy, muốn tăng cân, dị ứng hải sản
    profile: { height: 158, weight: 45, age: 20, gender: 'female', activity: 'light', goal: 'gain', allergies: 'Tôm, cua', diet: 'Bình thường' },
  },
  {
    name: 'Lê Minh Cường', email: 'cuong@coachingbmi.local',
    // Nam, bình thường, giữ cân, ăn chay
    profile: { height: 165, weight: 62, age: 35, gender: 'male', activity: 'sedentary', goal: 'maintain', allergies: null, diet: 'Ăn chay' },
  },
  // Chưa có hồ sơ sức khỏe - để test luồng "người dùng mới"
  { name: 'Phạm Thu Dung', email: 'dung@coachingbmi.local' },
  // Đã bị khóa - để test UC11 và thông báo "Tài khoản đã bị khóa"
  { name: 'Hoàng Văn Khoa', email: 'khoa@coachingbmi.local', locked: true },
];

function seedSampleUsers() {
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');
  const insertUser = db.prepare(
    'INSERT INTO users (full_name, email, password_hash, role, is_locked) VALUES (?, ?, ?, ?, ?)'
  );
  const insertProfile = db.prepare(
    `INSERT INTO health_profiles (user_id, height_cm, weight_kg, age, gender, activity_level, goal, allergies, diet_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertWeight = db.prepare(
    "INSERT INTO weight_logs (user_id, weight_kg, log_date) VALUES (?, ?, date('now', 'localtime', ?))"
  );
  const userHash = bcrypt.hashSync(SAMPLE_PASSWORD_USER, 10);
  const adminHash = bcrypt.hashSync(SAMPLE_PASSWORD_ADMIN, 10);

  let created = 0;
  db.transaction(() => {
    for (const u of SAMPLE_USERS) {
      if (exists.get(u.email)) continue;
      const role = u.role || 'user';
      const { lastInsertRowid: id } = insertUser.run(
        u.name, u.email, role === 'admin' ? adminHash : userHash, role, u.locked ? 1 : 0
      );
      const p = u.profile;
      if (p) insertProfile.run(id, p.height, p.weight, p.age, p.gender, p.activity, p.goal, p.allergies, p.diet);
      for (const [daysAgo, kg] of u.weights || []) insertWeight.run(id, kg, `-${daysAgo} days`);
      created++;
    }
  })();
  if (created) console.log(`[seed] Đã tạo ${created} tài khoản mẫu (xem README.md)`);
}

function runSeed() {
  seedFoods();
  seedAdmin();
  seedSampleUsers();
}

module.exports = { runSeed };
