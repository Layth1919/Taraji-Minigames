// HOT HNA LES LIENS MTE3 EL GAMES (link)
const GAMES = [
  {id:'missing11', icon:'icons/missing11.svg', name:'Missing 11',      text:'Guess the starting XI',            cat:'Lineups',     link:'Missing-11'},
  {id:'career',    icon:'icons/career.svg', name:'Career Path',     text:'Guess the player by club history', cat:'Career Path', link:'careerpath'},
  {id:'bingo',     icon:'icons/bingo.svg', name:'EST Bingo',       text:'Complete 5 in a row',              cat:'Bingo',       link:'bingo'},
  {id:'wordle',    icon:'icons/wordle.svg', name:'Mercato Wordle',  text:'Guess the transfer player',        cat:'Career Path', link:'#'},
  {id:'trivia',    icon:'icons/trivia.svg', name:'1919 Trivia',     text:'Test your Taraji history',         cat:'Derby Quiz',  link:'#'},
  {id:'duel',      icon:'icons/duel.svg', name:'1v1 Ultras Duel', text:'Compete head to head',             cat:'Derby Quiz',  link:'#'}
];
const CATEGORIES = ['All', ...new Set(GAMES.map(g => g.cat))];
const $ = id => document.getElementById(id);

// localStorage can be blocked (private mode), so every access is guarded
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

const dayKey = (date = new Date()) => 'taraji-' + date.toDateString();
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };

let today = dayKey();
let done = load(today, []);
let filter = 'All';

function render() {
  $('games').innerHTML = GAMES.filter(g => filter === 'All' || g.cat === filter).map(g => {
    const ok = done.includes(g.id);
    return `<article class="card ${ok ? 'done' : ''}"><img class="icon" src="${g.icon}" alt="" width="64" height="64"><h3>${g.name}</h3><p>${g.text}</p>
      <a class="btn" href="${g.link}" data-game="${g.id}">${ok ? 'Completed ✓' : 'Play now'}</a></article>`;
  }).join('');

  $('count').textContent = `${done.length}/${GAMES.length} games completed`;
  $('fill').style.width = done.length / GAMES.length * 100 + '%';

  const streak = load('taraji-streak', {days: 0, last: ''});
  const alive = streak.last === today || streak.last === yesterday();
  $('streak').textContent = `🔥 Streak: ${alive ? streak.days : 0} day(s)`;
}

function markDone(id) {
  if (!done.includes(id)) done.push(id);
  save(today, done);
  const streak = load('taraji-streak', {days: 0, last: ''});
  if (streak.last !== today) {
    save('taraji-streak', {days: streak.last === yesterday() ? streak.days + 1 : 1, last: today});
  }
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 2000);
}

CATEGORIES.forEach(name => {
  const button = document.createElement('button');
  button.textContent = name;
  button.setAttribute('aria-pressed', name === filter);
  button.onclick = () => {
    filter = name;
    [...$('filters').children].forEach(x => x.setAttribute('aria-pressed', x === button));
    render();
  };
  $('filters').appendChild(button);
});

document.addEventListener('click', e => {
  if (e.target.closest('[data-soon]')) {
    e.preventDefault();
    return toast('Coming soon');
  }
  const el = e.target.closest('[data-game]');
  if (!el) return;
  const game = GAMES.find(g => g.id === el.dataset.game);
  // a game without a link does not count as played
  if (game.link === '#') {
    e.preventDefault();
    return toast(`${game.name}: coming soon`);
  }
  markDone(game.id);
  if (el.tagName !== 'A') location.href = game.link;
  else setTimeout(render);
});

const heroButton = document.querySelector('.hero .btn');
heroButton.href = GAMES.find(g => g.id === 'missing11').link;

// shirts: [left %, top %]
[[50,9],[30,25],[70,25],[15,42],[50,40],[85,42],[30,61],[70,61],[18,79],[82,79],[50,87]].forEach(([x, y], i) => {
  const shirt = document.createElement('button');
  shirt.className = 'shirt' + (i === 10 ? ' gk' : '');
  shirt.style.left = x + '%';
  shirt.style.top = y + '%';
  shirt.dataset.game = 'missing11';
  shirt.setAttribute('aria-label', `Player ${i + 1}: play Missing 11`);
  $('pitch').appendChild(shirt);
});

function tick() {
  // new day while the page is open: reset without reloading
  if (dayKey() !== today) {
    today = dayKey();
    done = load(today, []);
    render();
  }
  const now = new Date(), end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const t = Math.floor((end - now) / 1000);
  $('timer').textContent = [t / 3600, t / 60 % 60, t % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':');
}

// refresh the cards when the player comes back from a game
window.addEventListener('pageshow', () => { done = load(today, []); render(); });

setInterval(tick, 1000);
tick();
render();
