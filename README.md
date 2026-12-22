# OpenCourt

**Court rotation and queue board for sports clubs.**

OpenCourt is a free, open source digital pegboard. It was built for badminton club nights, and works for any sport where players take turns on a set of courts. It runs in a web browser on one shared screen, ideally a large touchscreen in the hall.

- **No accounts, no server.** Players tap their name and press **Attending**. Everything is stored in the browser on that device.
- **Works offline** once it has loaded, and can be installed as an app.

## Features

- **Check-in and sign-out:** tap your name, then **Attending**. Press **I'm leaving** to sign out. Guests can add themselves with the on-screen keyboard. Every visit is logged with arrival and leaving times.
- **Queue:** players join the back as they arrive, and go to the back again after each game.
  - **Take a break** to stop being picked without losing your place.
  - While you're on a break, others play past you, so you come back nearer the front.
- **Three picking modes**, switched on the board at any time:
  - **Pick:** the first person in the queue chooses from the next 8. An admin can change the 8, or remove the limit.
  - **Random:** the first person in the queue plus random players from the next 8.
  - **Balanced:** the first person in the queue plus the players who make the most even game.
- **Pre-picking:** pick the next games while courts are busy, up to a set limit. They're called to the next free court in order.
- **Decide pairs on court:** pick four players now, sort out partners on court, and log the pairs at Game over.
- **Courts:** a layout editor lets you draw the hall as a grid, place, move and remove courts, and leave gaps. The board draws each court with real badminton markings, and long names never overflow.
- **Call-outs:** when a game goes on court, a chime plays, a large banner appears, and the names are read aloud.
- **Quick results:**
  - Tap the winners, and that's the whole result.
  - Optionally record points too: type the losers' score, and the winners' score fills itself in (21, or the deuce score up to 30).
- **Elo ratings:**
  - Ratings move with every win and loss, starting from each player's skill level.
  - They balance games automatically, and can suggest updated skill levels.
- **Rankings and stats** (switched on in Admin): Elo rating, games, wins, win rate, and frequent partners and opponents, tonight or for all time.
- **Admin panel**, optionally locked with a PIN:
  - members and list import, and attendance history;
  - court layout;
  - scoring and call-outs;
  - on/off switches for scores, points, ratings and rankings;
  - backups.
- **Player colours:** names are colour-coded by male/female and member/guest, like coloured pegs, with an M or F badge. The four colours can be set in Admin. When a pick includes one female player, mixed doubles is suggested, but never required.
- **Team practice:** reserve a court for a club team, with its players. The court is shown as not for regular play, and those players are out of the queue until it ends.
- **Hide court numbers:** a switch shows games on court as one list (longest on court first), and players are called to "the next free court".
- **Close club:** one button signs everyone out and ends the night.
- **Doubles by default.** Singles can be switched on in Admin.

- **Tournaments**, alongside the pegboard:
  - **Knockout** (seeded bracket, with byes for the top seeds), **Swiss** (teams on the same score meet, no rematches), or **Groups + knockout**.
  - **Groups + knockout:** balanced groups, each playing Swiss rounds or a full round robin, then the top teams from each group go into a knockout. Group winners meet another group's runner-up, so teams from the same group can only meet again in the final.
  - Matches are **one game** or **best of three**.
  - Doubles partnerships are made **at random**, **balanced** (strongest with weakest) or **by choice**.
  - Ties are broken on points difference, so tournament results always ask for the score.
  - A **Match order** view lists every match in each group, numbered in play order, with scores, the court in use or its place in line.
  - Courts never sit idle: any match whose two teams are off court can start, earliest round first, taking each group in turn.
  - The tournament uses the courts you choose; the rest keep running the pegboard. Courts can be given back (or added) mid-event, for example once the groups finish.
  - Matches go onto courts with call-outs. Knocked-out players rejoin the queue straight away, and everyone returns when the tournament ends.

### Planned

- **Live sync**, so players can check in from their own phones.

## Using it

1. Open OpenCourt on the club's screen. Press **Full screen** in the top bar.
2. Go to **Admin → Members** and add your players, or use **Import list** to paste names or load a CSV file. Optional columns give skill and M/F, e.g. `Alice Smith, 4, F`. Members stay saved, so this only needs doing once.
3. Draw your hall in **Admin → Courts**. The default is 3 rows of 2 courts.
4. On the night, players tap **I'm here**, find their name, and press **Attending**. The club night starts automatically.
5. The person at the front of the queue presses **Pick a game**. When a game ends, tap **Game over** on its court, then tap the winners.

> **Your data lives in this browser on this device only.** Use **Admin → Club night & data → Download backup** regularly. Restore it with **Restore backup** if the browser is cleared, or to move to another device.

## Development

You need [Node.js](https://nodejs.org) 20 or later.

```sh
npm install
npm run dev      # start a local dev server
npm test         # run the unit tests
npm run build    # production build into dist/
npm run lint
```

### How the code is organised

| Folder | What's there |
|---|---|
| `src/domain/` | All the rules (queue, games, courts, scoring, teams, matchmaking, Elo, stats, attendance) as pure TypeScript with unit tests. No React, no storage. |
| `src/store/` | A [zustand](https://github.com/pmndrs/zustand) store. It applies actions with the domain reducer and saves to IndexedDB. Also backup/import. |
| `src/callout/` | Chime (Web Audio), speech (Web Speech API) and the call-out queue. |
| `src/components/`, `src/pages/` | The React interface, built for touch. |

Every change goes through an action handled by `reduce(state, action)` in `src/domain/reducer.ts`. The caller creates ids and timestamps, so the same actions always produce the same state. That keeps the rules easy to test, and it's what will let future live sync share actions between devices.

### Deploying

The workflow in `.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main`. To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. If your repository isn't called `OpenCourt`, change `base` in `vite.config.ts`.

## Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run lint` before sending a change.

## Licence

[MIT](LICENSE)
