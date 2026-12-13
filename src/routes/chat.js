// ============================================================
//  NGƯỜI 4 PHỤ TRÁCH: UC10 Chat với trợ lý AI Agent (+ UC07 Đổi món bằng AI)
//  Đường dẫn: /chat, /chat/send (JSON), /chat/clear, /chat/swap/:itemId
//  Vòng lặp agent: src/agent/agent.js. Các tool: src/agent/tools.js. Đổi món: src/agent/swapDish.js.
// ============================================================
const express = require('express');
const db = require('../db');
const agent = require('../agent/agent');
const { swapDish, SwapError } = require('../agent/swapDish');
const menuService = require('../services/menuService');
const { GeminiError } = require('../services/geminiService');
const { requireRole, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('user'));

const MAX_MESSAGE = 1000;
const HISTORY_FOR_AI = 20;    // số tin gần nhất gửi kèm cho AI nhớ ngữ cảnh
const HISTORY_ON_PAGE = 100;  // số tin gần nhất hiện trên trang

const SUGGESTIONS = [
  'BMI của tôi là bao nhiêu?',
  'Hôm nay tôi nặng 70 kg, ghi lại giúp tôi',
  'Phở bò bao nhiêu calo?',
  'Xem thực đơn ngày 1 của tôi',
];

const listMessages = db.prepare(
  `SELECT * FROM (SELECT * FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id`
);
const insertMessage = db.prepare('INSERT INTO chat_messages (user_id, role, content, tool_calls) VALUES (?, ?, ?, ?)');

function parseToolCalls(json) {
  try {
    const calls = JSON.parse(json || '[]');
    return Array.isArray(calls) ? calls : [];
  } catch {
    return [];
  }
}

// ---------- UC10: Chat ----------
router.get('/', (req, res) => {
  const messages = listMessages
    .all(req.user.id, HISTORY_ON_PAGE)
    .map((m) => ({ role: m.role, content: m.content, toolCalls: parseToolCalls(m.tool_calls) }));
  res.render('chat/index', {
    title: 'Trợ lý dinh dưỡng AI', messages, suggestions: SUGGESTIONS, maxMessage: MAX_MESSAGE,
    hasProfile: Boolean(menuService.getProfile(req.user.id)),
  });
});

// Mỗi người chỉ chạy 1 câu hỏi một lúc, tránh bấm nhiều lần làm tool ghi dữ liệu trùng
const busyUsers = new Set();

router.post('/send', async (req, res) => {
  const userId = req.user.id;
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
  if (message.length > MAX_MESSAGE) return res.status(400).json({ error: `Câu hỏi tối đa ${MAX_MESSAGE} ký tự.` });
  if (busyUsers.has(userId)) return res.status(429).json({ error: 'Trợ lý đang trả lời câu trước, bạn chờ một chút nhé.' });

  busyUsers.add(userId);
  try {
    const { reply, toolCalls } = await agent.chat(userId, listMessages.all(userId, HISTORY_FOR_AI), message);
    db.transaction(() => {
      insertMessage.run(userId, 'user', message, null);
      insertMessage.run(userId, 'assistant', reply, toolCalls.length ? JSON.stringify(toolCalls) : null);
    })();
    res.json({ reply, toolCalls });
  } catch (err) {
    if (!(err instanceof GeminiError)) console.error(err);
    const error = err instanceof GeminiError ? err.message : 'Hệ thống đang gặp sự cố, vui lòng thử lại.';
    res.status(err instanceof GeminiError ? 502 : 500).json({ error });
  } finally {
    busyUsers.delete(userId);
  }
});

router.post('/clear', (req, res) => {
  db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user.id);
  setFlash(req, 'success', 'Đã xóa lịch sử trò chuyện.');
  res.redirect('/chat');
});

// ---------- UC07: nút "Đổi món" trên trang Thực đơn hiện tại (views/menu/_plan.ejs) ----------
router.post('/swap/:itemId', async (req, res) => {
  const day = Math.min(7, Math.max(1, parseInt(req.body.day, 10) || 1));
  try {
    const r = await swapDish(req.user.id, Number(req.params.itemId), req.body.request);
    setFlash(
      req, 'success',
      `Đã đổi "${r.oldDish.food_name}" thành "${r.newDish.food_name}".${r.warning ? ` Lưu ý: ${r.warning}` : ''}`
    );
  } catch (err) {
    if (!(err instanceof GeminiError || err instanceof SwapError)) throw err;
    setFlash(req, 'error', err.message);
  }
  res.redirect(`/menu?day=${day}`);
});

module.exports = router;
