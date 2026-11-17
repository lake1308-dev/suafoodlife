const fs = require('fs'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const bootstrap = html.match(/<script id="analyticsBootstrap">([\s\S]*?)<\/script>/)[1];
const banner = html.match(/<script id="testModeBanner">([\s\S]*?)<\/script>/)[1];
assert(!/<script[^>]+src=["']https:\/\/www\.googletagmanager\.com/.test(html), 'no unconditional analytics download');
function run(search = '', stored, blocked = false) {
  const storage = new Map(stored ? [['foodlife-test-mode', stored]] : []), tags = [];
  const nodes = {siteTestMode: {hidden: true}, leaveTestMode: {}};
  const ctx = {
    URL, URLSearchParams,
    location: {search, href: 'https://suafoodlife.com/' + search + '#recipe=carbonara'},
    sessionStorage: {
      getItem(k) { if(blocked) throw Error('storage blocked'); return storage.get(k) || null; },
      setItem(k,v) { if(blocked) throw Error('storage blocked'); storage.set(k,v); },
      removeItem(k) { if(blocked) throw Error('storage blocked'); storage.delete(k); }
    },
    document: {createElement: () => ({}), head: {appendChild: tag => tags.push(tag)}, getElementById: id => nodes[id]}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(bootstrap, ctx);
  vm.runInContext(banner, ctx);
  return {ctx, storage, tags, nodes};
}
const normal = run();
assert.equal(normal.tags.length, 1);
assert.equal(normal.tags[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-K1GRFJJHX3');
assert.equal(normal.ctx['ga-disable-G-K1GRFJJHX3'], false);
assert.equal(normal.ctx.dataLayer.length, 2);
const config = normal.ctx.dataLayer[1][2];
assert.equal(config.page_location, 'https://suafoodlife.com/');
assert.equal(config.allow_google_signals, false);
assert.equal(config.allow_ad_personalization_signals, false);
assert.equal(normal.nodes.siteTestMode.hidden, true);
for(const result of [run('?test=1'), run('', '1'), run('?test=1', undefined, true)]) {
  assert.equal(result.tags.length, 0);
  assert.equal(result.ctx.dataLayer, undefined);
  assert.equal(result.ctx['ga-disable-G-K1GRFJJHX3'], true);
  assert.equal(result.nodes.siteTestMode.hidden, false);
  const exit = new URL(result.nodes.leaveTestMode.href);
  assert.equal(exit.searchParams.get('test'), '0');
  assert.equal(exit.hash, '#recipe=carbonara');
}
const exit = run('?test=0', '1');
assert.equal(exit.storage.has('foodlife-test-mode'), false);
assert.equal(exit.tags.length, 1);
assert.equal(exit.nodes.siteTestMode.hidden, true);
assert.equal(run('?test=0', '1', true).tags.length, 1);
assert.equal(run('?test=other').tags.length, 1);
assert.equal(run('', undefined, true).tags.length, 1);
const preserving = new URL(run('?test=1&v=review').nodes.leaveTestMode.href);
assert.equal(preserving.searchParams.get('v'), 'review');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
scripts.forEach(source => new vm.Script(source));
console.log('PASS: normal analytics configuration preserved; explicit and same-tab test visits load no analytics; storage-blocked entry, exit, banner and recipe link preservation work.');
