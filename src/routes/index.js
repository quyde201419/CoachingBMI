// Trang chủ + trang kiểm tra kết nối AI (Nhóm trưởng)
const express = require('express');
const { requireRole } = require('../middleware/auth');
const gemini = require('../services/geminiService');

const router = express.Router();

router.get('/', (req, res) => {
  res.render('home', { title: 'Lên thực đơn dinh dưỡng bằng AI' });
});

// ---------- Kiểm tra kết nối Gemini (chỉ Admin) ----------
const DEFAULT_PROMPT = 'Gợi ý 3 món ăn sáng ít calo';

router.get('/ai-test', requireRole('admin'), (req, res) => {
  res.render('ai-test', { title: 'Kiểm tra kết nối AI', prompt: DEFAULT_PROMPT, answer: null, error: null });
});

router.post('/ai-test', requireRole('admin'), async (req, res) => {
  const prompt = (req.body.prompt || '').trim() || DEFAULT_PROMPT;
  try {
    const answer = await gemini.generateText(prompt, 'Bạn là trợ lý dinh dưỡng, trả lời ngắn gọn bằng tiếng Việt.');
    res.render('ai-test', { title: 'Kiểm tra kết nối AI', prompt, answer, error: null });
  } catch (err) {
    if (!(err instanceof gemini.GeminiError)) throw err;
    res.render('ai-test', { title: 'Kiểm tra kết nối AI', prompt, answer: null, error: err.message });
  }
});

module.exports = router;
