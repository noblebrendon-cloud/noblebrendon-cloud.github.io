// Search and filters enhance the static HTML. All destinations work without JS.
(() => {
  // An explicit campaign tag wins, even if it selects the default order.
  // Only configured entry IDs are returned. Never use a visitor-supplied URL.
  function featuredIds(routes, search, referrer) {
    const params = new URLSearchParams(search);
    const source = (params.get('utm_source') || params.get('source') ||
      params.get('ref') || '').trim().toLowerCase();
    let host = '';
    if (!source && referrer) {
      try {
        const url = new URL(referrer);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
          host = url.hostname.replace(/\.$/, '');
        }
      } catch {
        return [];
      }
    }
    for (const [name, route] of Object.entries(routes)) {
      const matches = source
        ? source === name || source === route.alias || route.hosts.includes(source)
        : route.hosts.some(domain => host === domain || host.endsWith('.' + domain));
      if (matches) return route.first;
    }
    return [];
  }

  // Move the real rows before indexing them so search and keyboard order agree.
  const featured = document.querySelector('.quick[data-routes]');
  if (featured) {
    const routes = JSON.parse(featured.dataset.routes);
    const ids = featuredIds(routes, window.location.search, document.referrer);
    const entries = ids.map(id => document.getElementById(id));
    if (entries.length && entries.every(row => row?.matches('.entry[data-item]'))) {
      featured.prepend(...entries);
    }
  }

  const input = document.querySelector('.search input');
  const topics = [...document.querySelectorAll('[data-topic]')];
  const blocks = [...document.querySelectorAll('[data-group],details,.social,.quick')];
  const details = [...document.querySelectorAll('details')];
  const status = document.querySelector('[role=status]');
  const empty = document.querySelector('.empty');
  const normalize = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const rows = [...document.querySelectorAll('[data-item],.profile')].map(node => ({
    node,
    text: normalize([...node.querySelectorAll('h3,p,.kind,a,small')].map(n => n.textContent).join(' ') + ' ' +
      node.textContent + ' ' + (node.dataset.category || '') + ' ' + (node.id || '') + ' ' +
      (node.dataset.topicName || '') + ' ' + (node.querySelector('a')?.getAttribute('href') || ''))
  }));
  let topic = 'all';
  let previous;
  function display() {
    const query = normalize(input.value);
    const words = query.split(' ');
    if (query && !previous) previous = details.map(d => d.open);
    let count = 0;
    for (const {node,text} of rows) {
      node.hidden = (topic !== 'all' && node.dataset.category !== topic) || !words.every(w => text.includes(w));
      if (!node.hidden) count++;
    }
    for (const block of blocks) {
      block.hidden = !block.querySelector('[data-item]:not([hidden]),.profile:not([hidden])');
    }
    details.forEach((el,i) => {
      if (query) el.open = !el.hidden;
      else if (previous) el.open = previous[i];
    });
    if (!query) previous = null;
    for (const button of topics) button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
    status.textContent = query || topic !== 'all' ? count + (count === 1 ? ' result' : ' results') : '';
    empty.hidden = count !== 0;
  }
  input.addEventListener('input',display);
  for (const button of topics) button.addEventListener('click',() => { topic = button.dataset.topic; display(); });
  empty.querySelector('button').addEventListener('click',() => {
    topic = 'all'; input.value = ''; display(); input.focus();
  });
  document.querySelectorAll('.toolbar,.search').forEach(el => el.hidden = false);
  display();
})();
