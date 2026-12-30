const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const entries = all('article'), cards = all('.card'), dialog = $('dialog');
const track = $('.track'), reduced = matchMedia('(prefers-reduced-motion:reduce)');
const filters = all('.filters button');

filters.forEach((button, group) => button.onclick = () => {
  filters.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  entries.forEach(a => a.hidden = group !== 0 && +a.dataset.group !== group);
});

cards.forEach(card => card.onclick = () => {
  const entry = entries[card.dataset.index], img = card.querySelector('img');
  $('#title').textContent = entry.querySelector('h3').textContent;
  $('#date').textContent = entry.querySelector('time').textContent;
  $('dialog p').textContent = entry.querySelector('p').textContent;
  $('dialog img').src = img.src;
  $('dialog img').alt = $('.caption').textContent = img.alt;
  const link = $('dialog a');
  link.hidden = !card.dataset.url;
  link.href = card.dataset.url;
  link.textContent = link.href.includes('github.com') ? '查看 GitHub 專案 ↗' : '開啟專案網站 ↗';
  dialog.showModal();
  dialog.scrollTop = 0;
});
dialog.onclick = e => {
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
};

const step = () => cards[1].offsetLeft - cards[0].offsetLeft;
const current = () => Math.round(track.scrollLeft / step());
function move(delta) {
  const index = (current() + delta + cards.length) % cards.length;
  track.scrollTo({left:index * step(),behavior:reduced.matches ? 'instant' : 'smooth'});
}
all('.controls button').forEach((b,i) => b.onclick = () => move(i ? 1 : -1));
track.addEventListener('scroll', () => {
  $('output').textContent = [current()+1,cards.length].map(n => String(n).padStart(2,'0')).join(' / ');
});
track.onkeydown = e => {
  if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  cards[(current() + (e.key==='ArrowLeft' ? -1 : 1) + cards.length) % cards.length].focus({preventScroll:true});
  move(e.key==='ArrowLeft' ? -1 : 1);
};

const fine = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
for (const el of all('.card,.actions a')) {
  const frame = el.querySelector('.frame'), target = frame || el;
  el.onpointermove = e => {
    if (!fine.matches || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX-r.left)/r.width-.5, y = (e.clientY-r.top)/r.height-.5;
    target.style.transform = frame ? `perspective(1200px) rotateX(${-5*y}deg) rotateY(${5*x}deg)` : `translate(${x*10}px,${y*8}px)`;
    target.style.setProperty('--spot', `${(x+.5)*100}% ${(y+.5)*100}%`);
  };
  el.onpointerleave = el.onpointercancel = () => target.style.removeProperty('transform');
  fine.addEventListener('change',el.onpointerleave);
}

// Tie the reading line and shallow depth shifts to actual scroll position.
function setupReadingMotion() {
  const line = $('.reading path'), tip = $('.reading circle');
  const gallery = $('.gallery'), hero = $('.hero');
  let frame = 0;
  function paint() {
    frame = 0;
    if (reduced.matches) return;
    const height = window.innerHeight;
    const width = document.documentElement.clientWidth;
    const length = document.documentElement.scrollHeight - height;
    const progress = length > 0 ? Math.max(0, Math.min(1, scrollY / length)) : 0;
    const rect = gallery.getBoundingClientRect();
    const offset = Math.max(-1, Math.min(1, (height - rect.top * 2 - rect.height) / (height + rect.height)));
    line.setAttribute('d', 'M0 2H' + width);
    line.style.strokeDashoffset = 1 - progress;
    tip.setAttribute('cx', width * progress);
    tip.style.visibility = progress > 0 ? 'visible' : 'hidden';
    const travel = width < 740 ? 5 : 10;
    hero.style.setProperty('--drift', Math.min(travel, Math.max(0, scrollY * .045)) + 'px');
    gallery.style.setProperty('--drift', offset * travel + 'px');
  }
  function schedule() {
    if (!frame && !reduced.matches) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll', schedule, {passive:true});
  addEventListener('resize', schedule);
  reduced.addEventListener('change', schedule);
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
  schedule();
}
setupReadingMotion();
