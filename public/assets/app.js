const input = document.querySelector('#search');
if (input) {
  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase();
    document.querySelectorAll('#cards .card').forEach((card) => {
      card.style.display = !query || card.dataset.search.includes(query) ? '' : 'none';
    });
  });
}
