// ── Onboarding overlay ────────────────────────────────────────────

function openOnboarding() {
  document.getElementById('onboarding-overlay').classList.add('visible');
}

function closeOnboarding() {
  document.getElementById('onboarding-overlay').classList.remove('visible');
  localStorage.setItem('hasSeenOnboarding', 'true');
  canvas.focus();
}
