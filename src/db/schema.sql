-- ============================================================
--  CÁC BẢNG CSDL DÙNG CHUNG CHO CẢ NHÓM (SQLite)
--  Chạy tự động mỗi lần khởi động app (CREATE TABLE IF NOT EXISTS).
--  Muốn sửa cột của bảng đã có: báo nhóm trưởng, sửa ở đây rồi chạy "npm run reset-db".
-- ============================================================

PRAGMA foreign_keys = ON;

-- UC01, UC02, UC11 - Tài khoản
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name     TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL,          -- '' (rỗng) = tài khoản chỉ đăng nhập bằng Google
    google_id     TEXT,                      -- mã tài khoản Google ("sub"), NULL nếu chưa liên kết
    role         TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    is_locked     INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- UC04 - Hồ sơ sức khỏe (Người 2). Mỗi user một hồ sơ.
CREATE TABLE IF NOT EXISTS health_profiles (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    height_cm      REAL    NOT NULL,                         -- 100 - 250
    weight_kg      REAL    NOT NULL,                         -- 25 - 300
    age            INTEGER NOT NULL,                         -- 15 - 80
    gender         TEXT    NOT NULL CHECK (gender IN ('male', 'female')),
    activity_level TEXT    NOT NULL DEFAULT 'light'
                   CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
    goal           TEXT    NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose', 'maintain', 'gain')),
    allergies      TEXT,                                     -- món dị ứng / không ăn, cách nhau dấu phẩy
    diet_type      TEXT,                                     -- "Bình thường", "Ăn chay"...
    updated_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- UC09 - Nhật ký cân nặng (Người 2)
CREATE TABLE IF NOT EXISTS weight_logs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weight_kg REAL    NOT NULL,
    log_date  TEXT    NOT NULL DEFAULT (date('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS ix_weight_logs_user ON weight_logs(user_id, log_date);

-- UC12 - Danh mục món ăn (Người 5). AI Agent tra cứu bảng này.
CREATE TABLE IF NOT EXISTS foods (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    serving_size TEXT NOT NULL DEFAULT '',   -- ví dụ "1 bát (200g)"
    calories     REAL NOT NULL,
    protein      REAL NOT NULL DEFAULT 0,    -- gam
    carbs        REAL NOT NULL DEFAULT 0,    -- gam
    fat          REAL NOT NULL DEFAULT 0     -- gam
);
CREATE INDEX IF NOT EXISTS ix_foods_name ON foods(name);

-- UC05, UC06, UC08 - Thực đơn 7 ngày (Người 3)
CREATE TABLE IF NOT EXISTS meal_plans (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_calories INTEGER NOT NULL,
    extra_request   TEXT,                              -- yêu cầu thêm: ăn chay, ngân sách thấp...
    is_current      INTEGER NOT NULL DEFAULT 0,        -- mỗi user chỉ 1 thực đơn is_current = 1
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS ix_meal_plans_user ON meal_plans(user_id, is_current);

-- Từng món trong thực đơn. UC07 (đổi món, Người 4) sửa trực tiếp dòng này.
CREATE TABLE IF NOT EXISTS meal_plan_items (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    meal_plan_id INTEGER NOT NULL REFERENCES meal_plans(id) ON DELETE CASCADE,
    day_number   INTEGER NOT NULL CHECK (day_number BETWEEN 1 AND 7),
    meal_type    TEXT    NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
    food_name    TEXT    NOT NULL,
    portion      TEXT    NOT NULL DEFAULT '',
    calories     REAL    NOT NULL DEFAULT 0,
    protein      REAL    NOT NULL DEFAULT 0,
    carbs        REAL    NOT NULL DEFAULT 0,
    fat          REAL    NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_meal_plan_items_plan ON meal_plan_items(meal_plan_id, day_number);

-- UC10 - Lịch sử chat với AI Agent (Người 4)
CREATE TABLE IF NOT EXISTS chat_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       TEXT    NOT NULL CHECK (role IN ('user', 'assistant')),
    content    TEXT    NOT NULL,
    tool_calls TEXT,                                   -- tên các tool agent đã gọi, để hiển thị log
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS ix_chat_messages_user ON chat_messages(user_id, created_at);

-- Phiên đăng nhập (do nhóm trưởng quản lý, các thành viên không cần đụng)
CREATE TABLE IF NOT EXISTS sessions (
    sid     TEXT    PRIMARY KEY,
    data    TEXT    NOT NULL,
    expires INTEGER NOT NULL
);
