// splitforms forms (feedback, missing club), shared by index.html and clubes.html.
// Sent in the background so the visitor stays on the page. Without JS a form still posts
// to splitforms and lands on their thank-you page.
function sendInBackground(form, thanks) {
  const status = form.querySelector('.form-status');
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    status.textContent = 'Enviando…';
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.success) throw new Error(body.message || res.status);
      form.reset();
      status.textContent = thanks;
    } catch {
      status.textContent = 'No se pudo enviar. Probá de nuevo en un rato o escribinos por email.';
    } finally {
      button.disabled = false;
    }
  });
}
