const status = document.getElementById('status');
const buttons = [...document.querySelectorAll('button')];

chrome.storage.session.get('error').then(({error}) => {
  if (error) status.textContent = error;
  return chrome.storage.session.remove('error');
});
void chrome.action.setBadgeText({text:''});

for (const button of buttons) {
  button.addEventListener('click', async () => {
    buttons.forEach(item => item.disabled = true);
    status.textContent = 'Opening widget…';
    try {
      if (button.dataset.origin) {
        await chrome.permissions.request({origins:[button.dataset.origin]}).catch(() => false);
      }
      const response = await chrome.runtime.sendMessage(button.dataset.service
        ? {action:'service',service:button.dataset.service} : {action:'current'});
      if (!response?.ok) throw new Error(response?.error || 'Could not open the widget.');
      window.close();
    } catch (error) {
      status.textContent = error.message;
      buttons.forEach(item => item.disabled = false);
    }
  });
}
