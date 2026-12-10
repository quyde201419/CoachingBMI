// npm run reset-db : xóa file CSDL để tạo lại từ đầu (mất hết dữ liệu test trên máy bạn).
// Nhớ TẮT app (Ctrl + C) trước khi chạy.
const fs = require('fs');
const path = require('path');
const config = require('../config');

const dbPath = path.resolve(__dirname, '..', '..', config.dbFile);
for (const suffix of ['', '-wal', '-shm']) {
  const file = dbPath + suffix;
  if (fs.existsSync(file)) fs.rmSync(file);
}
console.log('Đã xóa CSDL. Chạy "npm run dev" để tạo lại.');
