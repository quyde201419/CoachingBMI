// Trang Theo dõi cân nặng (Người 2 - UC09): hỏi lại trước khi xóa, vẽ biểu đồ bằng Chart.js.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      if (!window.confirm(form.dataset.confirm)) e.preventDefault();
    });
  });

  const canvas = document.getElementById('weightChart');
  const dataEl = document.getElementById('weightChartData');
  if (!canvas || !dataEl || typeof Chart === 'undefined') return;

  const data = JSON.parse(dataEl.textContent);
  const css = getComputedStyle(document.documentElement);
  const primary = css.getPropertyValue('--primary').trim() || '#0d9488';
  const muted = css.getPropertyValue('--muted').trim() || '#6b7b86';
  const line = css.getPropertyValue('--line').trim() || '#e3e9ec';

  const datasets = [];
  if (data.range) {
    // Vùng cân nặng bình thường: vẽ 2 đường, tô màu giữa đường dưới và đường trên
    const flat = (v) => data.weights.map(() => v);
    datasets.push(
      { label: 'Ngưỡng dưới', data: flat(data.range.min), borderWidth: 0, pointRadius: 0, fill: false },
      { label: 'Ngưỡng trên', data: flat(data.range.max), borderWidth: 0, pointRadius: 0,
        fill: '-1', backgroundColor: 'rgba(13, 148, 136, 0.08)' }
    );
  }
  datasets.push({
    label: 'Cân nặng', data: data.weights, borderColor: primary, backgroundColor: primary,
    borderWidth: 2.5, tension: 0.3, pointRadius: 4, pointHoverRadius: 6,
  });

  // Trục Y: ôm sát dữ liệu (cộng thêm vùng bình thường nếu gần), không bắt đầu từ 0
  const values = data.weights.slice();
  if (data.range) {
    const lo = Math.min(...values) - 5;
    const hi = Math.max(...values) + 5;
    if (data.range.min >= lo) values.push(data.range.min);
    if (data.range.max <= hi) values.push(data.range.max);
  }
  const yMin = Math.floor(Math.min(...values) - 1);
  const yMax = Math.ceil(Math.max(...values) + 1);

  new Chart(canvas, {
    type: 'line',
    data: { labels: data.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.dataset.label === 'Cân nặng',
          callbacks: {
            title: (items) => data.fullLabels[items[0].dataIndex],
            label: (item) => ` ${item.parsed.y} kg`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted, maxRotation: 0, autoSkip: true } },
        y: { min: yMin, max: yMax, grid: { color: line }, ticks: { color: muted, callback: (v) => `${v} kg` } },
      },
    },
  });
});
