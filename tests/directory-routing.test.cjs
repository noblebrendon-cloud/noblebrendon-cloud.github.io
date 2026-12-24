// Run with node --test tests/directory-routing.test.cjs after rebuilding the directory.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const config = JSON.parse(read('tools/directory.json'));
const links = read('links/index.html');
const projects = read('projects/index.html');
const script = new vm.Script(read('assets/js/directory.js'));
const routes = links.match(/data-routes="([^"]+)"/)[1].replaceAll('&quot;', '"');
const rows = [...links.matchAll(/<div data-item class="entry" id="([^"]+)"/g)].map(m => m[1]);

// Exercise the shipped script with the generated rows and no network or browser storage.
function featured(search = '', referrer = '') {
  let order = [...config.quick];
  const panel = {
    dataset: { routes },
    prepend(...nodes) {
      const ids = nodes.map(node => node.id);
      order = [...ids, ...order.filter(id => !ids.includes(id))];
    }
  };
  const control = { value: '', addEventListener() {}, querySelector: () => control };
  const document = {
    referrer,
    getElementById: id => rows.includes(id) ? { id, matches: () => true } : null,
    querySelector: selector => selector === '.quick[data-routes]' ? panel : control,
    querySelectorAll: () => []
  };
  script.runInNewContext({ document, window: { location: { search } }, URL, URLSearchParams });
  return order;
}

test('the static pages contain one teleprompter each and only Links uses routes', () => {
  for (const page of [links, projects]) {
    assert.equal(page.split('href="/teleprompter/"').length - 1, 1);
    assert.match(page, /Signal Agent Teleprompter/);
  }
  assert.doesNotMatch(projects, /data-routes=/);
  assert.deepEqual(JSON.parse(routes), config.routes);
  assert.equal(rows.length, new Set(rows).size);
  assert.deepEqual(rows.slice(0, config.quick.length), config.quick);
  assert.ok(config.quick.includes('teleprompter'));
});

for (const [name, first] of Object.entries({
  linkedin: ['research', 'csg'], tiktok: ['clarity'], facebook: ['wtpu'],
  youtube: ['influence', 'letters'], github: ['signal', 'research']
})) {
  test(name + ' promotes the intended rows and preserves the remaining order', () => {
    const expected = [...first, ...config.quick.filter(id => !first.includes(id))];
    const { alias, hosts } = config.routes[name];
    assert.deepEqual(featured('?utm_source=' + name), expected);
    assert.deepEqual(featured('?source=' + name.toUpperCase()), expected);
    assert.deepEqual(featured('?ref=' + alias), expected);
    for (const host of hosts) {
      assert.deepEqual(featured('', 'https://' + host + '/'), expected);
      assert.deepEqual(featured('', 'https://m.' + host + '/post?x=1'), expected);
    }
  });
}

test('tagged campaigns take precedence over the referring site', () => {
  assert.equal(featured('?source=linkedin&utm_source=FB', 'https://github.com/')[0], 'wtpu');
  assert.deepEqual(featured('?utm_source=other', 'https://www.youtube.com/'), config.quick);
});

test('direct visits, unsupported sources and lookalike domains keep the default', () => {
  for (const referrer of ['', 'invalid', 'https://brendonrcoleman.com/', 'https://notgithub.com/',
    'https://github.com.example.org/', 'https://example.org/?src=facebook.com', 'file://youtube.com/']) {
    assert.deepEqual(featured('', referrer), config.quick);
  }
  for (const source of ['constructor', 'https://example.org/', 'stand', '%3Cimg%3E', '__proto__']) {
    assert.deepEqual(featured('?utm_source=' + source), config.quick);
  }
});
