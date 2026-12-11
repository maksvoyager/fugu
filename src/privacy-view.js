// Один источник политики: тот же локальный privacy.html, что опубликован на сайте.
// Вместо iframe используем обычный DOM: без отдельного WebView/compositor-слоя.
export function createPrivacyView({ content, getLocale, translate, fetchPolicy = fetch }) {
  let policyPromise = null;
  let revision = 0;

  function loadPolicy() {
    if (!policyPromise) {
      policyPromise = fetchPolicy('./privacy.html', { credentials: 'omit' })
        .then((response) => {
          if (!response.ok) throw new Error(`Privacy policy: HTTP ${response.status}`);
          return response.text();
        })
        .then((html) => {
          const policy = new DOMParser().parseFromString(html, 'text/html');
          if (!policy.querySelector('article#en') || !policy.querySelector('article#ru')) {
            throw new Error('Privacy policy: missing language articles');
          }
          return policy;
        })
        .catch((error) => {
          policyPromise = null; // Следующее открытие повторит неудачную загрузку.
          throw error;
        });
    }
    return policyPromise;
  }

  function showStatus(key) {
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = translate(key);
    content.replaceChildren(status);
  }

  return {
    async show() {
      const currentRevision = ++revision;
      content.setAttribute('aria-busy', 'true');
      showStatus('settings.privacyLoading');
      try {
        const policy = await loadPolicy();
        // Закрытая/заново открытая панель не получает запоздалый результат.
        if (currentRevision !== revision) return;
        const language = getLocale() === 'ru' ? 'ru' : 'en';
        const article = policy.querySelector(`article#${language}`);
        const fragment = document.createDocumentFragment();
        // Импортируем только текстовые блоки, без script/style/iframe и внешних ресурсов.
        for (const block of article.children) {
          if (!['H1', 'H2', 'P'].includes(block.tagName)) continue;
          const copy = document.createElement(block.tagName.toLowerCase());
          if (block.classList.contains('meta')) copy.className = 'meta';
          for (const node of block.childNodes) {
            if (node.nodeType === 3) copy.appendChild(document.createTextNode(node.textContent));
            else if (node.nodeName === 'BR') copy.appendChild(document.createElement('br'));
            else copy.appendChild(document.createTextNode(node.textContent));
          }
          fragment.appendChild(copy);
        }
        content.lang = language;
        content.replaceChildren(fragment);
        content.scrollTop = 0;
      } catch (error) {
        if (currentRevision !== revision) return;
        console.warn('[Privacy]', error);
        showStatus('settings.privacyError');
      } finally {
        if (currentRevision === revision) content.setAttribute('aria-busy', 'false');
      }
    },
    close() {
      revision += 1;
      content.setAttribute('aria-busy', 'false');
      content.replaceChildren();
    },
  };
}
