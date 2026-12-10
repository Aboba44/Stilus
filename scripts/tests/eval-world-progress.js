/** Визуальная и DOM-проверка полноэкранного прогресса обычной карты. */
(async () => {
  document.getElementById('start-screen').hidden = true;
  const progress = window.__stilusWorldProgress;
  progress.show({ title: 'Создаём карту', worldType: 'clusters', seed: 885519240 });
  progress.update('Строим материки…', 0.63);
  const overlay = document.getElementById('world-progress');
  const card = overlay.querySelector('.world-progress-card');
  const cardStyle = getComputedStyle(card);
  const cardRect = card.getBoundingClientRect();
  const result = {
    visible: !overlay.hidden,
    stage: document.getElementById('world-progress-stage').textContent,
    percent: document.getElementById('world-progress-percent').textContent,
    bar: document.getElementById('world-progress-bar').style.width,
    size: document.getElementById('world-progress-size').textContent,
    seed: document.getElementById('world-progress-seed').textContent,
    card: {
      display: cardStyle.display,
      visibility: cardStyle.visibility,
      opacity: cardStyle.opacity,
      color: cardStyle.color,
      background: cardStyle.backgroundColor,
      rect: [cardRect.x, cardRect.y, cardRect.width, cardRect.height]
    }
  };
  result.ok = result.visible && result.percent === '63%' && result.bar === '63%' &&
    result.seed === '885519240' && result.size.includes('×');
  window.__stilusEval = result;
  return result;
})()
