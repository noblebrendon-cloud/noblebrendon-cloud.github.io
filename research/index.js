(() => {
  const catalog = document.querySelector('#catalog');
  const search = document.querySelector('#query');
  const select = document.querySelector('#type');
  const feedback = document.querySelector('.feedback');
  const status = feedback.querySelector('[role="status"]');
  const categories = [...catalog.querySelectorAll('.categories a')];
  const groups = [...catalog.querySelectorAll('section')];
  const normalize = value => value.toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const records = [...catalog.querySelectorAll('article')].map(row => {
    const group = row.closest('section');
    const tags = ['all', group.id];
    if (row.dataset.also) tags.push(row.dataset.also);
    if (row.querySelector('.doi')) tags.push('doi');
    const terms = [group.querySelector('h2').textContent, row.textContent, row.dataset.terms];
    return { row, tags, text: normalize(terms.join(' ')) };
  });
  const options = categories.map(link => {
    const key = link.dataset.view || link.hash.slice(1);
    const title = link.textContent;
    const count = document.createElement('span');
    const option = new Option(title, key);
    select.add(option);
    link.append(count);
    link.hidden = false;
    // Without scripting each category remains a jump link into the full index.
    link.href = '#view-' + key;
    return { key, title, link, count, option };
  });

  function currentView() {
    const key = location.hash.replace(/^#view-/, '');
    return options.some(item => item.key === key) ? key : 'all';
  }

  function render() {
    const view = currentView();
    const query = normalize(search.value);
    const words = query ? query.split(' ') : [];
    const counts = Object.fromEntries(options.map(({key}) => [key, 0]));
    for (const record of records) {
      const match = words.every(word => word.length <= 2 ? record.text.split(' ').includes(word) : record.text.includes(word));
      if (match) record.tags.forEach(key => counts[key]++);
      record.row.hidden = !match || !record.tags.includes(view);
    }
    for (const group of groups) group.hidden = !group.querySelector('article:not([hidden])');
    for (const {key, title, link, count, option} of options) {
      if (key === view) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
      count.textContent = counts[key];
      option.textContent = title + ' (' + counts[key] + ')';
    }
    select.value = view;
    const n = counts[view];
    feedback.hidden = !query && view === 'all';
    status.textContent = n ? n + (n === 1 ? ' result' : ' results') : 'No matches. Try another word or section.';
  }

  function changeView(key) {
    const hash = '#view-' + key;
    if (location.hash !== hash) history.pushState(null, '', hash);
    render();
    if (catalog.getBoundingClientRect().top < 0) catalog.scrollIntoView();
  }
  options.forEach(({link, key}) => link.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    changeView(key);
  }));
  select.addEventListener('change', () => changeView(select.value));
  search.addEventListener('input', () => {
    render();
    if (catalog.getBoundingClientRect().top < 0) catalog.scrollIntoView();
  });
  feedback.querySelector('button').addEventListener('click', () => {
    search.value = '';
    changeView('all');
    search.focus({preventScroll:true});
  });
  window.addEventListener('hashchange', render);
  window.addEventListener('pageshow', render);
  render();
  search.parentElement.hidden = select.hidden = false;
  catalog.classList.add('interactive');
})();

// Static line drawing. The catalog and its controls work independently of the illustration.
(() => {
  const canvas = document.querySelector('.intro canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const {exp, sin, cos, PI} = Math;
  const bell = (x, center, width) => exp(-(((x-center)/width)**2));
  const wave = (x,t) =>
    .51 + .38*(t-.5) + .062*sin(8*x + 2.1*t)
    + .13*bell(x,.28+.21*t,.133)
    - .39*bell(x,.57+.20*t,.136)*(.65+.35*cos(3.9*t))
    + .118*bell(x,.77-.31*t,.115)*sin(4.6*t-1)
    - .125*bell(x,.82-.06*t,.078)*sin(4.8*t);
  ctx.lineWidth = 1.6;
  for (let i=0;i<72;i++) {
    const t=i/71;
    const ink=ctx.createLinearGradient(0,0,w,0);
    for (let j=0;j<=12;j++) {
      const x=j/12, a=sin(PI*x)**1.4 * (.50+.46*bell(t,.23,.27));
      ink.addColorStop(x,'hsla('+(197+36*t+6*cos(10*x))+',98%,'+(72-13*t+7*sin(14*x))+ '%,'+a+')');
    }
    ctx.beginPath();
    for(let px=0;px<=w;px+=3) ctx.lineTo(px, h*(.234 + .82*wave(px/w,t)));
    ctx.strokeStyle=ink;
    ctx.stroke();
  }
})();
