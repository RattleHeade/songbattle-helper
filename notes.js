const input        = document.getElementById('channelInput');
const saveStatus   = document.getElementById('saveStatus');
const continueBtn  = document.getElementById('continueBtn');

function normalize(v) {
  return v.trim().replace(/^https?:\/\/(www\.)?kick\.com\//i, '').replace(/\/.*$/, '');
}

chrome.storage.local.get('kickChannel', ({ kickChannel }) => {
  if (kickChannel) input.value = kickChannel;
});

let saveTimer = null;
input.addEventListener('input', () => {
  const value = normalize(input.value);
  saveStatus.textContent = '';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!value) return;
    chrome.storage.local.set({ kickChannel: value }, () => {
      saveStatus.textContent = `Saved — reading chat from kick.com/${value}`;
    });
  }, 400);
});

continueBtn.addEventListener('click', (e) => {
  const value = normalize(input.value);
  if (!value) {
    e.preventDefault();
    input.focus();
    saveStatus.textContent = 'Enter your Kick channel first';
    saveStatus.style.color = 'var(--c1)';
    return;
  }
  chrome.storage.local.set({ kickChannel: value });
});
