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
      'You join the back of the queue on the right.',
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

/** For whoever runs the night. */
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
      'Tap “Reserve” on a free court, give it a label and choose the players.',
      'Those players leave the queue. Anyone mid-game joins after their game.',
      'Tap “Release” when practice ends and they rejoin the queue.',
    ],
  },
  {
    title: 'Running a tournament',
    example: '24 players, 12 pairs: 2 groups of 6 play each other once, and the top 2 from each group go into the semi-finals. The bracket shows “Winner of Group A” until the groups finish.',
    shot: 'tournament-knockout',
    wide: true,
    steps: [
      'Admin → Club settings → “Set up a tournament”.',
      'Choose the format (knockout, Swiss, or groups then knockout), match length, pairs and which courts it uses.',
      'Matches are called onto their courts automatically. Results go in from the court or the Tournament page.',
    ],
    note: 'Other courts keep running the normal queue. Courts can be given back mid-event with “Change courts”.',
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

export function Help() {
  const [who, setWho] = useState<'players' | 'organisers'>('players');
  const topics = who === 'players' ? PLAYERS : ORGANISERS;
  return (
    <div className="page help">
      <div className="row-between">
        <h1>How to use OpenCourt</h1>
        <Segmented
          value={who}
          onChange={setWho}
          options={[
            { value: 'players', label: 'Players' },
            { value: 'organisers', label: 'Organisers' },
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
