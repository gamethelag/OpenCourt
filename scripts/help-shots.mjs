// Takes the screenshots for the How to use page, in a private copy of Edge or Chrome
// (its own empty profile, so real club data is never touched).
// Run with the dev server going:  npm run dev   then   npm run help-shots
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const URL = process.env.OC_URL ?? 'http://localhost:5179/';
const OUT = new globalThis.URL('../public/help/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const executablePath = process.env.OC_BROWSER ?? browsers.find(existsSync);
const profile = mkdtempSync(join(tmpdir(), 'opencourt-shots-'));
const browser = await puppeteer.launch({ executablePath, userDataDir: profile, headless: true, defaultViewport: { width: 1920, height: 1080 } });
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(name, selector, pad = 0) {
  await sleep(350);
  await dismissCallouts();
  await sleep(150);
  const el = selector ? await page.$(selector) : null;
  if (selector && !el) throw new Error(`Not found: ${selector}`);
  const clip = el ? await el.boundingBox() : null;
  await page.screenshot({
    path: join(OUT, `${name}.png`),
    clip: clip ? { x: Math.max(0, clip.x - pad), y: Math.max(0, clip.y - pad), width: clip.width + pad * 2, height: clip.height + pad * 2 } : undefined,
  });
  console.log('saved', name);
}
const click = (text, scope = 'body') =>
  page.evaluate((t, s) => {
    const b = [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent.trim().startsWith(t));
    if (!b) throw new Error(`No button: ${t}`);
    b.click();
  }, text, scope);
const go = async (hash) => {
  await sleep(800); // let the browser finish saving before reloading
  await page.goto(URL + '#' + hash);
  await page.reload();
  await page.waitForFunction(() => window.__oc);
  await sleep(500);
  await dismissCallouts();
};
const dismissCallouts = () => page.evaluate(async () => {
  for (let i = 0; i < 30 && document.querySelector('.callout'); i++) { document.querySelector('.callout').click(); await new Promise((r) => setTimeout(r, 40)); }
});

await page.goto(URL + '#board');
await page.waitForFunction(() => window.__oc);

// A club night in full swing, built from the simulated club's members.
await page.evaluate(() => {
  const { store, actions, simulateNight } = window.__oc;
  const sim = simulateNight(7).state;
  store.getState().replaceAll({ ...sim, games: [], sessions: [], attendance: [], presence: { ...sim.presence, queue: [], resting: [] }, currentSessionId: undefined, tournaments: [] });
  actions.updateSettings({ callout: { ...store.getState().data.settings.callout, voice: false, chime: false }, features: { ...store.getState().data.settings.features, points: true }, pickMode: 'pick' });
  const members = store.getState().data.members.filter((m) => !m.archived);
  members.slice(0, 40).forEach((m) => actions.checkIn(m.id));
  const q = () => store.getState().data.presence.queue;
  for (let g = 0; g < 7; g++) {
    const [a, b, c, d] = q();
    actions.createGame('doubles', [a, b], [c, d], { override: true, teamsPending: g === 2 });
  }
});
await dismissCallouts();
await shot('board');

// Check-in screen
await click("I'm here");
await page.waitForSelector('.modal');
await page.evaluate(() => { const i = document.querySelector('.modal input'); if (i) { i.value = ''; } });
await shot('check-in', '.modal', 0);
await go('board');

// Queue and picking
await shot('queue', '.queue-panel');
await click('Pick a game');
await page.waitForSelector('.modal');
for (const i of [0, 1, 2]) { await page.evaluate((n) => document.querySelectorAll('.modal .tile')[n].click(), i); await sleep(120); }
await shot('pick', '.modal');
await go('board');

// A court, and Game over
await shot('court', '.court.busy');
await page.evaluate(() => { [...document.querySelectorAll('.court button')].find((b) => b.textContent.includes('Game over')).click(); });
await page.waitForSelector('.modal');
await shot('game-over', '.modal');
await go('board');

// Next up
await shot('next-up', '.next-up', 4);

// Team practice
await page.evaluate(() => {
  const { store, actions } = window.__oc;
  // Free a court: finish one game, with nothing waiting to take its place.
  for (const g of store.getState().data.games.filter((x) => x.status === 'waiting')) actions.cancelGame(g.id);
  const done = store.getState().data.games.find((x) => x.status === 'playing');
  actions.recordResult(done.id, { winner: 'A', scoreA: 21, scoreB: 17 });
  const d = store.getState().data;
  const free = d.courts.find((c) => !d.games.some((g) => g.status === 'playing' && g.courtId === c.id));
  const busy = new Set(d.games.filter((g) => g.status === 'playing').flatMap((g) => [...g.teamA, ...g.teamB]));
  const players = d.presence.queue.filter((id) => !busy.has(id)).slice(-6);
  if (free) actions.reserveCourt(free.id, 'Team practice', undefined, players);
});
await go('board');
await shot('reserved', '.court.reserved');

// Admin pages (auto-pick on, so Club settings shows its controls)
await page.evaluate(() => window.__oc.actions.updateSettings({ autoPick: { method: 'balanced', from: Date.now(), until: Date.now() + 3600_000 } }));
await go('admin');
for (const [tab, name] of [['Members', 'admin-members'], ['Courts', 'admin-courts'], ['Club settings', 'admin-settings'], ['Attendance', 'admin-attendance']]) {
  await click(tab, '.segmented');
  await shot(name);
}

// Tournament: a group stage part-way through
await page.evaluate(() => {
  const { store, actions } = window.__oc;
  actions.updateSettings({ autoPick: undefined });
  const d = store.getState().data;
  for (const g of d.games.filter((x) => x.status === 'playing' || x.status === 'waiting')) actions.cancelGame(g.id);
  actions.releaseCourt();
  const here = store.getState().data.presence.queue.slice(0, 24);
  const teams = [];
  for (let i = 0; i < 24; i += 2) teams.push([here[i], here[i + 1]]);
  actions.updateSettings({ gameMode: 'tournament' });
  const ok = actions.startTournament({ name: 'Summer cup', format: 'groups', mode: 'doubles', bestOf: 1, pairing: 'choice', courtIds: store.getState().data.courts.map((c) => c.id), teams, groupCount: 2, advance: 2, rounds: 5 });
  if (!ok) throw new Error('Tournament not started: ' + (document.querySelector('.toast')?.textContent ?? '?'));
  const t = () => store.getState().data.tournaments.at(-1);
  for (let i = 0; i < 9; i++) {
    const m = t().matches.find((x) => x.status === 'playing');
    if (!m) break;
    actions.recordTournamentGame(t().id, m.id, i % 2 ? { winner: 'A', scoreA: 21, scoreB: 12 + i } : { winner: 'B', scoreA: 15 + i, scoreB: 21 });
  }
});
await go('tournament');
await shot('tournament-groups');
await click('Match order', '.segmented');
await shot('tournament-order');
await click('Knockout', '.segmented');
await shot('tournament-knockout');

await browser.close();
rmSync(profile, { recursive: true, force: true });
