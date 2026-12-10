// Kết nối SQLite dùng chung. Cách dùng ở file khác:
//   const db = require('../db');
//   const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);        // 1 dòng
//   const rows = db.prepare('SELECT * FROM foods WHERE name LIKE ?').all('%phở%'); // nhiều dòng
//   const info = db.prepare('INSERT INTO foods (name, calories) VALUES (?, ?)').run('Xôi', 350);
//   info.lastInsertRowid  -> id vừa thêm
// better-sqlite3 chạy ĐỒNG BỘ, không cần await.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

const ROOT = path.join(__dirname, '..', '..');
const dbPath = path.resolve(ROOT, config.dbFile);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Tạo bảng nếu chưa có
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// Nâng cấp CSDL cũ (tạo trước khi có đăng nhập Google) mà không cần reset-db
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('google_id')) {
  db.exec('ALTER TABLE users ADD COLUMN google_id TEXT');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id)');

module.exports = db;
module.exports.dbPath = dbPath;
