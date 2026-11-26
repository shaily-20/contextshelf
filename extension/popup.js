const API_URL = 'http://localhost:3000/api/items';

async function getPageContext(tab) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({
      title: document.title,
      url: window.location.href,
      selectedText: window.getSelection()?.toString().trim() || ''
    })
  });
  return result;
}

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const context = await getPageContext(tab);

  document.querySelector('#title').value = context.title;
  document.querySelector('#content').value = context.selectedText;

  document.querySelector('#save').addEventListener('click', async () => {
    const button = document.querySelector('#save');
    const status = document.querySelector('#status');
    button.disabled = true;
    status.textContent = '';

    const item = {
      title: document.querySelector('#title').value,
      url: context.url,
      content: document.querySelector('#content').value,
      tags: document.querySelector('#tags').value
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
    };

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item)
      });

      if (!response.ok) throw new Error(await response.text());
      status.textContent = 'Saved to ContextShelf.';
    } catch (error) {
      status.textContent = `Could not save: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });
}

main().catch((error) => {
  document.querySelector('#status').textContent = error.message;
});
