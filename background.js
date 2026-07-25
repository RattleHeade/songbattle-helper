chrome.action.onClicked.addListener(async () => {
  const { hasSeenNotes } = await chrome.storage.local.get('hasSeenNotes');

  if (!hasSeenNotes) {
    await chrome.storage.local.set({ hasSeenNotes: true });
    chrome.tabs.create({ url: chrome.runtime.getURL('notes.html') });
    return;
  }

  chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') });
});
