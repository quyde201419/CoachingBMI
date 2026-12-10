// ============================================================
//  NGƯỜI 4 PHỤ TRÁCH: UC10 Chat với trợ lý AI Agent (+ UC07 Đổi món bằng AI)
//  Đường dẫn: /chat
//  Gợi ý: tạo thư mục src/agent/ chứa định nghĩa các tool (functionDeclarations) và hàm thực thi.
//  Tool gọi lại nutritionCalculator (Người 2) và menuService (Người 3).
//  Gọi Gemini có function calling: geminiService.generateContent({ contents, tools, systemInstruction })
// ============================================================
const express = require('express');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('user'));

router.get('/', (req, res) =>
  res.render('coming-soon', {
    title: 'Trợ lý dinh dưỡng AI',
    feature: 'Trợ lý dinh dưỡng (AI Agent)',
    owner: 'Người 4',
  })
);

module.exports = router;
