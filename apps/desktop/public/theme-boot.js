// Applies the last used theme before first paint, so there is no flash of the default theme.
// The cached text is CSS this app generated from validated colour tokens.
try {
  var css = localStorage.getItem('viq.theme.css');
  if (css && /^:root\{[^{}<]*\}$/.test(css)) document.getElementById('viq-theme').textContent = css;
} catch (e) {}
