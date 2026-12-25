// HOT HNA LES LIENS MTE3 EL GAMES (link)
const GAMES = [
  {id:'missing11', icon:'icons/missing11.png', name:'Missing 11',      text:'Guess the starting XI',            cat:'Lineups',     link:'Missing-11'},
  {id:'career',    icon:'icons/career.svg', name:'Career Path',     text:'Guess the player by club history', cat:'Career Path', link:'careerpath'},
  {id:'bingo',     icon:'icons/bingo.svg', name:'EST Bingo',       text:'Complete 5 in a row',              cat:'Bingo',       link:'bingo'},
  {id:'wordle',    icon:'icons/wordle.svg', name:'Name Wordle',     text:'Guess the player, letter by letter', cat:'Career Path', link:'namewordle/index.html'},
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

// les dailies terminés sont enregistrés par auth.js (date de Tunis)
const tunisDay = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Africa/Tunis'}).format(new Date());
const readDone = () => load('done.' + load('done.uid', '') + '.' + tunisDay(), []);
let today = dayKey();
let done = readDone();
let filter = 'All';

function render() {
  $('games').innerHTML = GAMES.filter(g => filter === 'All' || g.cat === filter).map(g => {
    const ok = done.includes(g.id);
    return `<article class="card ${ok ? 'done' : ''}"><img class="icon" src="${g.icon}" alt="" width="64" height="64"><h3>${g.name}</h3><p>${g.text}</p>
      ${ok ? '<span class="badge-done">✓ Completed</span>' : ''}<a class="btn ${g.link === '#' ? 'soon' : ''}" href="${g.link}" data-game="${g.id}">${g.link === '#' ? 'Coming soon' : 'Play now'}</a></article>`;
  }).join('');

  if (done.length) keepStreak();
  $('count').textContent = `${done.length}/4 games completed`;
  $('fill').style.width = done.length / 4 * 100 + '%';
}

function keepStreak() {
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
  if (el.tagName !== 'A') location.href = game.link;
  
});


function tick() {
  // new day while the page is open: reset without reloading
  if (dayKey() !== today) {
    today = dayKey();
    done = readDone();
    render();
  }
}

// refresh the cards when the player comes back from a game
window.addEventListener('pageshow', () => { done = readDone(); render(); });

setInterval(tick, 1000);
tick();
render();
window.addEventListener('daily-done', () => { done = readDone(); render(); });
