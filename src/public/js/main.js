// JS dùng chung (Nhóm trưởng): menu mobile, dropdown, đóng thông báo.
document.addEventListener('DOMContentLoaded', () => {
  // Menu trên điện thoại
  const toggle = document.querySelector('[data-nav-toggle]');
  const menu = document.querySelector('[data-nav-menu]');
  toggle?.addEventListener('click', () => {
    const open = menu.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });

  // Dropdown "Thực đơn"
  document.querySelectorAll('[data-dropdown]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.parentElement.classList.toggle('open');
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('.dropdown.open').forEach((d) => d.classList.remove('open'));
  });

  // Đóng thông báo
  document.querySelectorAll('[data-alert-close]').forEach((btn) => {
    btn.addEventListener('click', () => btn.closest('[data-alert]')?.remove());
  });

  // Khóa nút submit khi đang gửi (tránh bấm 2 lần, nhất là khi chờ AI)
  document.querySelectorAll('form[data-loading]').forEach((form) => {
    form.addEventListener('submit', () => {
      const btn = form.querySelector('button[type="submit"]');
      if (btn) {
        btn.disabled = true;
        btn.textContent = form.dataset.loading || 'Đang xử lý...';
      }
    });
  });

  // Trang đăng ký: đánh dấu ✓ từng điều kiện mật khẩu khi đang gõ (server vẫn kiểm tra lại)
  const rules = document.querySelector('[data-pw-rules]');
  const pw = document.getElementById('password');
  const pw2 = document.getElementById('confirmPassword');
  if (rules && pw && pw2) {
    const update = () => {
      const state = {
        length: pw.value.length >= 6,
        special: /[^A-Za-z0-9\s]/.test(pw.value),
        match: pw2.value.length > 0 && pw.value === pw2.value,
      };
      rules.querySelectorAll('[data-rule]').forEach((li) => {
        li.classList.toggle('ok', state[li.dataset.rule]);
      });
    };
    pw.addEventListener('input', update);
    pw2.addEventListener('input', update);
    update();
  }
});
