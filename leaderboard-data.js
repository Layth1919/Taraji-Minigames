/* Calcul du classement : fonctions pures, sans Firebase. */
export const MAX_STREAK = 5;

/** Numéro du jour à Tunis (UTC+1, sans heure d'été). */
export const dayNumber = (ms) => Math.floor((ms + 3600000) / 86400000);

/**
 * scores = { uid: { date: { jeu: { score, name, at } } } }
 * Le jour vient de l'heure du serveur (at), et un jeu ne compte qu'une fois par jour.
 * Points d'un jour = score / 100 × streak (1 à 5). Les totaux sont en centièmes (entiers).
 */
export function ranking(scores, now) {
  const today = dayNumber(now);
  const monday = today - ((today + 3) % 7);          // le jour 0 (1/1/1970) était un jeudi
  const rows = [];
  for (const [uid, dates] of Object.entries(scores || {})) {
    const days = new Map();
    let name = "";
    Object.values(dates).flatMap((games) => Object.entries(games))
      .sort((a, b) => a[1].at - b[1].at)
      .forEach(([game, r]) => {
        const day = dayNumber(r.at);
        if (!days.has(day)) days.set(day, new Map());
        if (!days.get(day).has(game)) days.get(day).set(game, r.score);
        name = r.name;
      });
    const row = { uid, name, today: 0, week: 0, all: 0, streak: 0, bestStreak: 0, runs: [], days: new Map(), games: {} };
    let run = 0, previous = null;
    [...days.keys()].sort((a, b) => a - b).forEach((day) => {
      run = previous === day - 1 ? run + 1 : 1;
      previous = day;
      const units = [...days.get(day).values()].reduce((sum, s) => sum + s, 0) * Math.min(run, MAX_STREAK);
      row.all += units;
      row.days.set(day, { units, count: days.get(day).size });
      row.bestStreak = Math.max(row.bestStreak, run);
      if (run === 1) row.runs.push(1); else row.runs[row.runs.length - 1] = run;
      days.get(day).forEach((score, game) => { row.games[game] = Math.max(row.games[game] || 0, score); });
      if (day >= monday) row.week += units;
      if (day === today) row.today += units;
    });
    if (previous >= today - 1) row.streak = run;     // streak perdu si hier est raté
    rows.push(row);
  }
  return rows;
}

/** Les joueurs d'une période, triés sur la valeur exacte. */
export const sorted = (rows, period) =>
  rows.filter((r) => r[period] > 0).sort((a, b) => b[period] - a[period] || a.name.localeCompare(b.name));

/** Chaque trophée avec le nombre de fois où il a été gagné : [fichier icône, nom, compteur]. */
export function trophies(me, rows, now = Date.now()) {
  const days = [...me.days];
  const every = (n) => me.runs.reduce((sum, run) => sum + Math.floor(run / n), 0);
  return [
    ["match", "Match: every daily finished", days.reduce((sum, [, d]) => sum + d.count, 0)],
    ["on-fire", "On Fire: every 5 days in a row", every(5)],
    ["fidele", "Fidèle: every 30 days in a row", every(30)],
    ["kol-chay", "Kol Chay: 4 dailies in one day", days.filter(([, d]) => d.count >= 4).length],
    ["centurion", "Centurion: every 100 points", Math.floor(me.all / 10000)],
    ["el-malek", "El Malek: first of a day", days.filter(([day, d]) => day < dayNumber(now) && d.units > 0 &&
      rows.every((r) => (r.days.get(day)?.units || 0) <= d.units)).length],
  ];
}
