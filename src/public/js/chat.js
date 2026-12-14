// Trang chat với AI Agent (Người 4 - UC10): gửi câu hỏi bằng fetch, hiện câu trả lời kèm log các tool đã gọi.
document.addEventListener('DOMContentLoaded', () => {
  const log = document.querySelector('[data-chat-log]');
  const form = document.querySelector('[data-chat-form]');
  if (!log || !form) return;
  const input = form.querySelector('textarea');
  const button = form.querySelector('button[type="submit"]');
  const suggestions = document.querySelector('[data-chat-suggestions]');
  let waiting = false;

  const scrollToEnd = () => { log.scrollTop = log.scrollHeight; };

  // Luôn dùng textContent (không innerHTML) để nội dung AI hoặc người dùng không chèn được mã HTML
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function addMessage(role, text, toolCalls = []) {
    const msg = el('div', `chat-msg ${role}`);
    if (toolCalls.length) {
      const list = el('ul', 'tool-log');
      list.setAttribute('aria-label', 'Công cụ đã dùng');
      toolCalls.forEach((t) => {
        const li = el('li', t.ok ? 'ok' : 'fail');
        li.append(el('b', '', t.label), ' ', el('span', '', t.summary));
        list.append(li);
      });
      msg.append(list);
    }
    msg.append(el('div', 'chat-bubble', text));
    log.append(msg);
    scrollToEnd();
    return msg;
  }

  function resizeInput() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight + 3, 160)}px`;
  }

  async function send(text) {
    const message = text.trim();
    if (!message || waiting) return;
    waiting = true;
    button.disabled = true;

    const question = addMessage('user', message);
    const typing = addMessage('assistant typing', 'Đang suy nghĩ...');
    input.value = '';
    resizeInput();

    try {
      const res = await fetch('/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      // Hết phiên đăng nhập thì server chuyển sang trang đăng nhập (HTML, không phải JSON)
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        throw new Error('Phiên đăng nhập đã hết, vui lòng tải lại trang.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      typing.remove();
      addMessage('assistant', data.reply, data.toolCalls);
    } catch (err) {
      typing.remove();
      question.classList.add('unsent'); // câu hỏi lỗi không được lưu vào lịch sử
      addMessage('assistant error', err instanceof TypeError ? 'Không kết nối được tới máy chủ.' : err.message);
      if (!input.value) { input.value = message; resizeInput(); }
    } finally {
      waiting = false;
      button.disabled = false;
      input.focus();
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send(input.value);
  });
  input.addEventListener('input', resizeInput);
  // Enter để gửi, Shift+Enter xuống dòng. isComposing: đang gõ dấu tiếng Việt thì chưa gửi
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(input.value);
    }
  });
  // Bấm gợi ý chỉ điền vào ô nhập để người dùng sửa lại trước khi gửi (VD số cân nặng)
  suggestions?.addEventListener('click', (e) => {
    const chip = e.target.closest('button');
    if (!chip) return;
    input.value = chip.textContent;
    resizeInput();
    input.focus();
  });
  document.querySelector('[data-chat-clear]')?.addEventListener('submit', (e) => {
    if (!window.confirm('Xóa toàn bộ lịch sử trò chuyện?')) e.preventDefault();
  });

  scrollToEnd();
});
