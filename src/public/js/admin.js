// JS cho các trang Admin (Người 5): hỏi xác nhận trước khi khóa / xóa, gợi ý calo theo đạm-tinh bột-béo.
(() => {
  // <form data-confirm="Câu hỏi?"> -> hỏi lại trước khi gửi
  document.querySelectorAll('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      if (!window.confirm(form.dataset.confirm)) e.preventDefault();
    });
  });

  // Form món ăn: tính nhanh calo ước lượng = 4×đạm + 4×tinh bột + 9×chất béo
  const hint = document.querySelector('[data-macro-hint]');
  if (!hint) return;
  const field = (k) => document.querySelector(`[data-macro="${k}"]`);
  const val = (k) => parseFloat((field(k)?.value || '').replace(',', '.')) || 0;
  const update = () => {
    const estimate = Math.round(4 * val('protein') + 4 * val('carbs') + 9 * val('fat'));
    const kcal = val('calories');
    if (estimate <= 0) { hint.textContent = ''; return; }
    let text = `Theo đạm / tinh bột / chất béo: khoảng ${estimate} kcal.`;
    if (kcal && Math.abs(estimate - kcal) / kcal > 0.25) text += ' Khác khá nhiều so với số calo đã nhập, kiểm tra lại nhé.';
    hint.textContent = text;
  };
  ['calories', 'protein', 'carbs', 'fat'].forEach((k) => field(k)?.addEventListener('input', update));
  update();
})();
