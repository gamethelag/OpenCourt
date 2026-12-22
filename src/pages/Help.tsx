import { useState } from 'react';
import { Segmented } from '../components/controls';

/** One topic: the steps, a worked example, and a screenshot from public/help (made by `npm run help-shots`). */
type Topic = { title: string; steps: string[]; example?: string; note?: string; shot?: string; wide?: boolean };

/** For everyone at the club night. */
const PLAYERS: Topic[] = [
  {
    title: 'Arriving',
    example: 'Ava arrives at 7:05. She taps “I’m here”, taps A, then “Ava Singh” and “Attending”. She’s number 12 in the queue.',
    shot: 'check-in',
    steps: [
      'Tap “I’m here” on the Courts page.',
      'Find your name (tap its first letter to jump to it) and tap “Attending”.',
      'You join the back of the queue. On a phone, tap Queue at the top of the Courts page to see it.',
    ],
    note: 'New here? Tap “I’m a guest”, type your name and choose a colour group.',
  },
  {
    title: 'Your turn to pick',
    example: 'Ava reaches the front. She picks Mia, Grace and Sophie, chooses Ava & Mia v Grace & Sophie, and taps “Start game” (or “Add to Next up” if every court is busy).',
    shot: 'pick',
    steps: [
      'When you reach the front of the queue, your name shows by the “Pick a game” button.',
      'Tap it and choose three others, ideally from the next 8 in the queue (they’re listed first).',
      'Choose the pairs, or leave them to decide on court, and confirm.',
    ],
    note: 'Notes warn you gently if a game is uneven or the same people have already played together tonight.',
  },
  {
    title: 'Random and Balanced',
    example: 'On a busy night the club switches to Random. Each time a court is nearly free, someone taps “Make next game” once and the next four are drawn.',
    shot: 'queue',
    steps: [
      'The switch above the queue changes how games are made.',
      'Random: one tap makes the next game from the front of the queue. Tap Undo if it’s wrong.',
      'Balanced: suggests the most even games to choose from.',
    ],
  },
  {
    title: 'Going on court',
    example: 'Court 4 finishes. The chime sounds: “Court 4: Kieran and Amelia versus Olivia and Isla.” Their game moves from Next up onto Court 4.',
    shot: 'board',
    wide: true,
    steps: [
      'When a court is free, a chime plays and your names are called and shown in a banner.',
      'Your game shows on its court. If every court is busy, it waits in “Next up” above the courts.',
    ],
  },
  {
    title: 'After your game',
    example: 'Oliver & Jack beat Harry & George 21–17. Oliver taps “Game over”, then Oliver & Jack. They rejoin the queue first, then Harry and George.',
    shot: 'game-over',
    steps: [
      'Tap “Game over” on your court.',
      'Tap the winning pair. If points are on, enter the losers’ score (the winners’ fills in).',
      'You go back into the queue: winners first.',
    ],
    note: 'If you picked the game, you go behind your partner.',
  },
  {
    title: 'Taking a break or leaving',
    example: 'Leo needs ten minutes. He taps his name, then “Take a break”. Three games go on without him, and when he’s back he’s near the front.',
    steps: [
      'Tap your name in the queue and choose “Take a break”. You keep your place and won’t be picked.',
      'Tap it again when you’re ready: you’ll be nearer the front.',
      'Going home? Tap “I’m leaving” and then your name.',
    ],
  },
];

/** For the committee: whoever runs the night and the admin settings. */
const ORGANISERS: Topic[] = [
  {
    title: 'Before the first night',
    example: 'In Members → Import list, paste one player per line, like “Alice Smith, 4, F” (name, level 1–5, M or F). Then drag Court 5 and 6 to match the hall.',
    shot: 'admin-courts',
    wide: true,
    steps: [
      'Admin → Members: add or import your member list (paste names, or choose a CSV file), with each player’s colour group and level.',
      'Admin → Courts: drag courts into your hall’s layout. Tap the “New row” or “New column” strips to add one.',
      'Admin → Club settings: choose how games are picked, scoring and call-outs.',
    ],
    note: 'Set an admin PIN in Club settings so players can’t change settings by accident.',
  },
  {
    title: 'Each club night',
    example: 'At 10pm the organiser taps “Close club”. Anyone still signed in gets a leaving time, and tomorrow’s attendance starts fresh.',
    steps: [
      'The night starts when the first player taps “Attending”.',
      'Use “Full screen” in the top bar for the hall display.',
      'Someone left without signing out? Admin → Members → “Here tonight”, then “Send home” by their name.',
      'At the end, tap “Close club”: everyone is signed out and the night is saved.',
    ],
  },
  {
    title: 'Team practice',
    example: 'The first team trains on Court 1 for an hour. Reserve it as “Team practice” with its six players. The court shows “Not for regular play” until it’s released.',
    shot: 'reserved',
    steps: [
      'Tap “Reserve” on a court, give it a label and choose the players.',
      'If a game is on it, that game finishes first. The court is then held, not given to Next up or auto-pick, and any time limit starts then.',
      'Those players leave the queue. Anyone mid-game joins after their game.',
      'Tap “Release” when practice ends and they rejoin the queue.',
    ],
  },
  {
    title: 'Auto-pick',
    example: 'It’s 8pm and the hall is packed. Switch on Auto-pick: Balanced, for 1 hour. Every time a court frees up, the next game is made and called without anyone tapping.',
    shot: 'admin-settings',
    wide: true,
    steps: [
      'Admin → Club settings → Who gets picked → Auto-pick.',
      'Choose Balanced or Random, and how long: 30 min, 1 hour, 2 hours or until stopped.',
      'Games are made by themselves whenever a court comes free (and one waits in Next up if pre-picking is on).',
      'The board shows “Auto-pick” instead of the pick button. Stop it, extend it or switch Random/Balanced in the same place.',
    ],
    note: 'It switches itself off when its time is up, and only runs while the club night is open.',
  },
  {
    title: 'Records',
    example: 'At the AGM, download Attendance as CSV and open it in Excel to see how many nights each member came.',
    shot: 'admin-attendance',
    wide: true,
    steps: [
      'Admin → Attendance: who came each night, with arrival and leaving times (download as CSV).',
      'Rankings (switch on in Club settings): wins, ratings, partners and game history.',
    ],
  },
  {
    title: 'Keeping data safe',
    example: 'The club laptop is replaced. Download a backup on the old one, open OpenCourt on the new one, and choose “Restore backup”.',
    steps: [
      'Everything is stored in this browser, on this screen only. Nothing goes online.',
      'Admin → Club night & data → “Download backup” every few weeks.',
      'Use “Restore backup” to move to a new screen or recover after the browser is cleared.',
    ],
  },
];

/** Running a tournament alongside (or instead of) the pegboard. */
const TOURNAMENT: Topic[] = [
  {
    title: 'Setting one up',
    example: '24 players want a doubles event. Choose Groups + knockout, pairs “Balanced”, one game per group match and best of 3 for the final, on Courts 1–4. Courts 5 and 6 keep the pegboard going.',
    steps: [
      'Admin → Club settings → “Set up a tournament” (the club night must be open).',
      'Details: a name, the format and how long each match is (1 game, best of 3 or best of 5).',
      'Players: tick who is playing. Pairs can be Random, Balanced (strongest with weakest) or By choice.',
      'Courts: tap the courts it uses. The rest stay on the pegboard.',
    ],
  },
  {
    title: 'Choosing a format',
    example: 'Our club’s summer cup: 4 groups of 6 pairs play everyone in their group once, then the top 2 from each group go into the quarter-finals.',
    steps: [
      'Knockout: lose and you’re out. Top seeds get byes if the numbers aren’t a power of two.',
      'Swiss: everyone plays every round, against pairs on the same score. Good for a fixed number of rounds.',
      'Groups + knockout: round robin in groups, then the top places go into a knockout. Winners meet another group’s runner-up.',
    ],
  },
  {
    title: 'During the event',
    example: 'Group A’s round 2 match is ready while round 1 is still finishing elsewhere, so it goes straight onto the free court instead of waiting.',
    shot: 'tournament-groups',
    wide: true,
    steps: [
      'Matches are called onto the tournament’s courts with the chime and banner, like pegboard games.',
      'Tap “Game over” on the court or the Tournament page and enter the score. Scores matter: ties are decided on points difference.',
      'Any match whose two pairs are free starts on the next free court, so courts are never left waiting.',
      'The Groups tab shows each table: wins–losses, then points difference.',
    ],
  },
  {
    title: 'Match order',
    example: 'Players check the Match order tab to see they’re “2nd in line” and won’t wander off.',
    shot: 'tournament-order',
    wide: true,
    steps: [
      'The Match order tab lists every match in the order it will be played, with scores as they come in.',
      'See all groups side by side, or pick one group for bigger text.',
      'Each match shows its court when live, or its place in line.',
    ],
  },
  {
    title: 'The knockout',
    example: 'Before the groups finish, the bracket already shows “Winner of Group A v Runner-up, Group B”. The real pairs drop in as soon as the groups are done.',
    shot: 'tournament-knockout',
    wide: true,
    steps: [
      'The Knockout tab shows the bracket, with lines showing where winners go and a number for the play order.',
      'Quarter-finals are played across the draw (QF1, QF3, QF2, QF4), so both semi-finals are ready together.',
      'Set each round’s length at the top: 1 game, best of 3 or best of 5, until that round starts.',
    ],
  },
  {
    title: 'Courts, and ending',
    example: 'The groups are done and only 4 knockout matches are left. Tap “Change courts” and give Courts 3 and 4 back to the pegboard.',
    steps: [
      '“Change courts” adds or gives back courts at any time. A match already on a court finishes there first.',
      'Knocked-out pairs go straight back into the pegboard queue.',
      'When the final is done, the winners are shown and everyone returns to the queue. “End tournament” stops it early.',
    ],
  },
];

export function Help() {
  const [who, setWho] = useState<'players' | 'committee' | 'tournament'>('players');
  const topics = who === 'players' ? PLAYERS : who === 'committee' ? ORGANISERS : TOURNAMENT;
  return (
    <div className="page help">
      <div className="row-between">
        <h1>How to use OpenCourt</h1>
        <Segmented
          value={who}
          onChange={setWho}
          options={[
            { value: 'players', label: 'Players' },
            { value: 'committee', label: 'Committee / admin' },
            { value: 'tournament', label: 'Tournament' },
          ]}
        />
      </div>
      <div className="help-grid">
        {topics.map((t) => (
          <section key={t.title} className={`help-card ${t.wide ? 'wide' : ''}`}>
            <div className="help-text">
              <h2>{t.title}</h2>
              <ol>
                {t.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {t.example && (
                <p className="help-example">
                  <strong>Example</strong> {t.example}
                </p>
              )}
              {t.note && <p className="help-note">{t.note}</p>}
            </div>
            {t.shot && (
              <figure className="help-shot">
                <img src={`${import.meta.env.BASE_URL}help/${t.shot}.png`} alt={`Screenshot: ${t.title}`} loading="lazy" />
              </figure>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
