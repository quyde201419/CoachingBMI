// Dịch vụ gọi Gemini dùng chung cho cả nhóm (UC05, UC07, UC10...). Người phụ trách: Nhóm trưởng.
//
// Cách dùng:
//   const gemini = require('../services/geminiService');
//   const text = await gemini.generateText('Câu hỏi...', 'Vai trò của AI...');
//   const obj  = await gemini.generateJson(prompt, systemInstruction);   // AI trả JSON -> object JS
//
// Người 4 (AI Agent, function calling) dùng hàm cấp thấp:
//   const data = await gemini.generateContent({ contents, tools, systemInstruction });
//
// Mọi lỗi đều ném GeminiError, err.message là tiếng Việt -> hiển thị thẳng cho người dùng được.
const config = require('../config');

class GeminiError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'GeminiError';
    this.cause = cause;
  }
}

/**
 * Gọi thẳng API generateContent của Gemini với body tùy ý (contents, tools, generationConfig...).
 * Trả về JSON gốc của Gemini.
 */
async function generateContent(body) {
  const { apiKey, model, baseUrl, timeoutMs } = config.gemini;
  if (!apiKey) {
    throw new GeminiError('Chưa cấu hình GEMINI_API_KEY trong file .env. Xem README.md, mục "Cấu hình API key".');
  }

  let res;
  try {
    res = await fetch(`${baseUrl}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new GeminiError('AI phản hồi quá lâu, vui lòng thử lại.', err);
    throw new GeminiError('Không kết nối được tới dịch vụ AI. Kiểm tra mạng Internet.', err);
  }

  const raw = await res.text();
  if (!res.ok) {
    console.warn(`[gemini] Lỗi ${res.status}: ${raw.slice(0, 500)}`);
    if (res.status === 429) throw new GeminiError('Dịch vụ AI đang quá tải hoặc hết lượt miễn phí, vui lòng thử lại sau.');
    if (res.status === 404) throw new GeminiError(`Không tìm thấy model "${model}". Kiểm tra GEMINI_MODEL trong .env.`);
    if ([400, 401, 403].includes(res.status)) {
      throw new GeminiError('Gemini từ chối yêu cầu. Kiểm tra lại API key và tên model trong .env.');
    }
    throw new GeminiError('Dịch vụ AI đang gặp sự cố, vui lòng thử lại sau.');
  }
  return JSON.parse(raw);
}

/** Lấy phần chữ trong câu trả lời của Gemini. */
function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('');
}

function buildBody(prompt, systemInstruction, json) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: config.gemini.temperature },
  };
  if (json) body.generationConfig.responseMimeType = 'application/json';
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
  return body;
}

/** Hỏi AI, nhận về văn bản. */
async function generateText(prompt, systemInstruction) {
  const data = await generateContent(buildBody(prompt, systemInstruction, false));
  const text = extractText(data);
  if (!text.trim()) throw new GeminiError('AI không trả lời được câu này (có thể bị bộ lọc an toàn chặn).');
  return text;
}

/** Hỏi AI và ép trả về JSON, tự parse thành object. Nhớ mô tả rõ cấu trúc JSON trong prompt. */
async function generateJson(prompt, systemInstruction) {
  const data = await generateContent(buildBody(prompt, systemInstruction, true));
  let text = extractText(data).trim();
  if (!text) throw new GeminiError('AI không trả về dữ liệu, vui lòng thử lại.');
  // Phòng trường hợp AI bọc JSON trong ```json ... ```
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(text);
  } catch (err) {
    console.warn('[gemini] JSON không hợp lệ:', text.slice(0, 500));
    throw new GeminiError('AI trả về dữ liệu sai định dạng, vui lòng thử lại.', err);
  }
}

module.exports = { generateText, generateJson, generateContent, extractText, GeminiError };
