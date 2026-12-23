// ?solo=<id>: muestra un solo teléfono, sin marco, para sacar el PNG a 390 px.
(function () {
  const id = new URLSearchParams(location.search).get('solo');
  if (!id) { if (location.search === '?hoja') document.body.classList.add('hoja'); return; }
  document.body.classList.add('solo-mode');
  document.querySelectorAll('h1.page, p.page, .label').forEach(function (e) { e.style.display = 'none'; });
  document.querySelectorAll('.col').forEach(function (c) { if (c.dataset.id !== id) c.style.display = 'none'; });
})();
