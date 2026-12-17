const input = document.querySelector('#search');
if (input) {
  const norm = (t) => t.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  document.querySelectorAll('#cards .card').forEach((card) => { card.dataset.norm = norm(card.dataset.search || ''); });
  input.addEventListener('input', () => {
    const words = norm(input.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    document.querySelectorAll('#cards .card').forEach((card) => {
      const hit = words.every((w) => card.dataset.norm.includes(w));
      card.style.display = hit ? '' : 'none';
      if (hit) shown++;
    });
    let note = document.querySelector('#search-count');
    if (!note) { note = document.createElement('p'); note.id = 'search-count'; input.closest('section').appendChild(note); }
    note.textContent = words.length ? `${shown}件ヒット` : '';
  });
}
