const toggle = document.getElementById('enabled');
const shades = document.querySelectorAll('.shade');
const status = document.getElementById('status');

function render({ enabled, hue }) {
  toggle.checked = enabled;
  document.body.classList.toggle('off', !enabled);
  shades.forEach(btn => btn.classList.toggle('selected', Number(btn.dataset.hue) === hue));
  status.textContent = enabled ? 'Pinkify is on for all sites.' : 'Pinkify is off.';
}

async function load() {
  const { enabled = true, hue = 330 } = await chrome.storage.local.get(['enabled', 'hue']);
  render({ enabled, hue });
}

toggle.addEventListener('change', async () => {
  await chrome.storage.local.set({ enabled: toggle.checked });
  load();
});

shades.forEach(btn => {
  btn.addEventListener('click', async () => {
    await chrome.storage.local.set({ hue: Number(btn.dataset.hue) });
    load();
  });
});

load();
