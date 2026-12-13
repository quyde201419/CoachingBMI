// ============================================================
//  NGƯỜI 4 PHỤ TRÁCH - UC10: vòng lặp AI Agent (function calling)
//
//  1. Gửi lịch sử chat + danh sách tool cho Gemini.
//  2. Gemini trả functionCall -> chạy tool, gửi kết quả lại (functionResponse).
//  3. Lặp đến khi Gemini trả lời bằng chữ, tối đa MAX_STEPS lượt.
// ============================================================
const gemini = require('../services/geminiService');
const { functionDeclarations, runTool } = require('./tools');

const MAX_STEPS = 6;           // số lượt được gọi tool cho một câu hỏi, tránh lặp vô hạn
const MAX_CALLS_PER_STEP = 5;  // số tool tối đa trong một lượt

const SYSTEM_INSTRUCTION = `Bạn là trợ lý dinh dưỡng của website CoachingBMI, trò chuyện bằng tiếng Việt, thân thiện và ngắn gọn.

Quy tắc:
- Số liệu về người dùng (BMI, calo, thực đơn, cân nặng) phải lấy từ công cụ, không tự bịa hay tự tính.
- Khi được hỏi calo của món ăn, dùng search_foods trước. Không có trong dữ liệu thì được ước lượng nhưng phải nói rõ là ước lượng.
- Muốn đổi món: gọi get_meal_plan để lấy item_id rồi gọi swap_dish. Nếu chưa rõ món nào hoặc ngày nào thì hỏi lại.
- Chỉ nói đã ghi, đã đổi hay đã tạo khi công cụ trả về thành công. Công cụ báo lỗi thì giải thích lỗi đó cho người dùng.
- Trước khi gợi ý món ăn, gọi calculate_nutrition để biết dị ứng (allergies), chế độ ăn (diet_type) và mục tiêu. Không gợi ý món có thành phần người dùng dị ứng hoặc trái chế độ ăn, kể cả khi họ hỏi đúng nhóm món đó; hãy nhắc họ về dị ứng.
- Không chẩn đoán bệnh, không kê thuốc, không khuyến khích nhịn ăn hay ăn dưới mức calo tối thiểu. Có dấu hiệu bệnh lý hoặc rối loạn ăn uống thì khuyên gặp bác sĩ.
- Câu hỏi không liên quan đến dinh dưỡng, sức khỏe, cân nặng hay thực đơn: từ chối lịch sự và gợi ý chủ đề phù hợp.
- Viết hoa đúng chính tả: đầu câu, tên món đầu dòng, BMI, TDEE. Không dùng Markdown (không dùng **, #, bảng). Liệt kê thì mỗi ý một dòng, bắt đầu bằng "- ".
- Không nhắc tên hàm hay item_id với người dùng.`;

/** Bỏ ký hiệu Markdown nếu AI vẫn lỡ dùng (trang chat hiển thị chữ thuần). */
const cleanText = (text) =>
  text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/^\* /gm, '- ').trim();

/**
 * @param {number} userId  người đang đăng nhập
 * @param {{ role: 'user'|'assistant', content: string }[]} history  các tin nhắn trước đó, cũ nhất trước
 * @param {string} message  tin nhắn mới
 * @returns {Promise<{ reply: string, toolCalls: { name: string, label: string, ok: boolean, summary: string }[] }>}
 * Ném GeminiError nếu AI lỗi khi chưa tool nào chạy thành công.
 */
async function chat(userId, history, message) {
  const contents = [...history, { role: 'user', content: message }].map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const toolCalls = [];

  try {
    for (let step = 0; step <= MAX_STEPS; step++) {
      const data = await gemini.generateContent({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        tools: [{ functionDeclarations }],
        // Lượt cuối: cấm gọi tool để AI phải trả lời bằng chữ
        toolConfig: { functionCallingConfig: { mode: step === MAX_STEPS ? 'NONE' : 'AUTO' } },
        generationConfig: { temperature: 0.4 },
      });

      const content = data?.candidates?.[0]?.content;
      const calls = (content?.parts || []).filter((p) => p.functionCall).map((p) => p.functionCall);

      if (!calls.length || step === MAX_STEPS) {
        // part.thought = phần suy nghĩ nội bộ của model, không hiện cho người dùng
        const parts = (content?.parts || []).filter((p) => !p.thought);
        const reply = cleanText(parts.map((p) => p.text || '').join(''));
        if (!reply) throw new gemini.GeminiError('AI không trả lời được câu này, bạn thử hỏi cách khác nhé.');
        return { reply, toolCalls };
      }

      // Gửi lại NGUYÊN VẸN lượt của model (có thể kèm thoughtSignature) rồi đến kết quả từng tool
      contents.push({ ...content, role: 'model' });
      const responses = [];
      for (const [i, call] of calls.entries()) {
        let response = { error: 'Gọi quá nhiều công cụ cùng lúc, hãy gọi ít hơn.' };
        if (i < MAX_CALLS_PER_STEP) {
          const ran = await runTool(userId, call.name, call.args);
          response = ran.response;
          toolCalls.push(ran.log);
        }
        responses.push({ functionResponse: { ...(call.id && { id: call.id }), name: call.name, response } });
      }
      contents.push({ role: 'user', parts: responses });
    }
  } catch (err) {
    // AI lỗi giữa chừng nhưng tool đã chạy (có thể đã đổi món / ghi cân nặng): vẫn báo lại việc đã làm
    const done = toolCalls.filter((t) => t.ok);
    if (!(err instanceof gemini.GeminiError) || !done.length) throw err;
    const lines = done.map((t) => `- ${t.label}: ${t.summary}`).join('\n');
    return { reply: `Mình đã thực hiện:\n${lines}\n\nNhưng chưa viết được câu trả lời đầy đủ. ${err.message}`, toolCalls };
  }
}

module.exports = { chat };
