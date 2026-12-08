// Keyboard navigation stays inside step controls; never hijack form inputs.
document.addEventListener('keydown', function (event) {
  if (!event.target.closest('#step-nav') || event.target.tagName !== 'BUTTON') return;
  var id = event.key === 'ArrowLeft' ? 'prev' : event.key === 'ArrowRight' ? 'next_step' : null;
  if (id) {
    event.preventDefault();
    document.getElementById(id).click();
  }
});
