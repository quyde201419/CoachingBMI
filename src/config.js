// Đọc cấu hình từ file .env (copy từ .env.example). KHÔNG đẩy file .env lên GitHub.
require('dotenv').config({ quiet: true });

module.exports = {
  port: Number(process.env.PORT) || 3000,
  sessionSecret: process.env.SESSION_SECRET || 'nutriai-dev-secret-doi-khi-deploy',
  dbFile: process.env.DB_FILE || 'data/nutriai.db',

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    temperature: 0.7,
    timeoutMs: 120000, // tạo thực đơn 7 ngày có thể mất vài chục giây
  },

  // Đăng nhập bằng Google: chỉ cần Client ID (không cần Client secret). Để trống = ẩn nút Google.
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  },

  seedAdmin: {
    email: process.env.SEED_ADMIN_EMAIL || '',
    password: process.env.SEED_ADMIN_PASSWORD || '',
  },
};
