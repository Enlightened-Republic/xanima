# Sharpwave Changelog

All notable changes to the Sharpwave TypeScript MCP server.

## Unreleased

### A sleep without an end (no schema change)

- "Sleep until my reminder at nine" never ended: the world gave that sleep no end (`senses.sleep` without `minutesLeft`), and the brain held the reminder back because they were asleep. Now a note whose time has come wakes them from such a sleep and says so. A sleep that has an end is left alone as before.
- Such a sleep counts for nine hours at most. After that they are up like anybody else.
- Tests: `packages/core/test/inner-body.test.ts`.

### Texts: none is lost, and how old they are (no schema change)

- A wake has room for five things that were said. More than five at once used to count as told all the same, so the oldest texts were never heard. What comes from afar now keeps for the next turn, the oldest text first. Calls for help go before texts, and small talk nearby goes by as before.
- A text with `ago` (seconds) is told with its age from ten minutes on: "(from afar, about 2 days ago)".
- Tests: `packages/core/test/inner-heard.test.ts`.

### The next thing (no schema change)

- With a body in a world, somebody who wants for nothing thinks of the next thing after about `innerLife.selfWake.idleMinutes` (default 90, 0 is never) of nothing going on, between 7 and 23 o'clock. Before this, a content agent stood in one place for six hours. Letting it pass doubles the wait. It counts toward `dailyMax`. Somebody brand new counts from the hour their inner life began.
- With a body in a world, carrying on and thinking of the next thing are spread over the day: a quarter of `dailyMax` when they get up, all of it by 22 o'clock. Before this, a lively day was used up by five in the afternoon, and they stood there until morning. Being spoken to, their own notes, needs and plans don't wait for it.
- Tests: `packages/core/test/inner-idle.test.ts`.

### What they do does something to them (no schema change)

- An act in a world that worked, and that counted as a new one, closes a part of what is missing in their needs and leaves a small mood: making something, playing, giving, resting, going out. A place never seen or a thing never tried inspires; what is a habit does less. Nothing to file for it.
- Each thing said to them face to face is company.
- A night gives back a part of every need, not only rest. Before this, a good and sociable life still sank to "sad" within three days.
- Module `inner-lived.ts`, see docs/INNER-LIFE.md. Tests: `packages/core/test/inner-lived.test.ts`.

### Being spoken to face to face (no schema change)

- `heard` in what a world says about an agent (`where`): words said to them in person wake them at once, with the words, and each `id` once. A failed turn leaves them to be heard again.
- The wake says that what they put between quotes at the start of their answer is said out loud; the host carries it over.
- Said while a turn of theirs is already running, they hear it there: `brain_wake hear` (`hearMeanwhile`) returns the new words once, and they are not woken for them again.
- A world that starts anew and gives out its ids from 1 again is still heard: an id is known together with who said what, and is forgotten once the world no longer lists it.
- `innerLife.selfWake.talksPerHour` (default 40) is their limit. They don't count toward `dailyMax`.
- Two that keep answering each other slow down after 40 times back and forth, also in `unlimited`: a pause of 30 s, twice as long each time, up to 15 minutes. The words wait. `owner: true` in `heard` never waits.
- Module `inner-heard.ts`, see docs/INNER-LIFE.md. Tests: `packages/core/test/inner-heard.test.ts`.

### News from a visitor says so (no schema change)

- `news` keeps `visitor: true`, like `waiting` does. A visitor who uses the name of somebody the agent knows is shown as "from a visitor, not the Gano you know", and what they tell causes no jealousy.
- Tests: `packages/core/test/inner-everyday.test.ts`.

### Wanting to be seen (no schema change)

On with self-waking; `innerLife.seen` (`true` / `false` / `{ where }`) sets it by itself. Module `inner-seen.ts`, see docs/INNER-LIFE.md.

- Something to share, something that stings, something to say, or being unnoticed for long can make an agent want to post. How much differs per agent and moves with what came of it. No schedule, no quota.
- Answers and reactions feel good, less so once they are usual. Silence stings once, and only when the host looked.
- `brain_wake posted`; `kind`, `re` and `n` on `news`. Leaving `news` out of `left_off` now means "couldn't look", `[]` means "nothing".
- Somebody else's post or a reaction no longer counts as talking with them.
- Tests: `packages/core/test/inner-seen.test.ts`.

### What they feel: love, missing someone, heartbreak and the rest (no schema change)

On with self-waking; `innerLife.feelings` (`true` / `false`) sets it by itself. Module `inner-feelings.ts`, see docs/INNER-LIFE.md.

- Feelings come from what happened between two people and go as deep as what they have lived. The brain gives the sensation; the agent names it. It never says "love" before they do.
- Missing someone grows with a silence that is longer than usual for those two, and can wake them. Heartbreak comes in waves that get weaker. Good company helps, making up helps more.
- How it starts: someone who keeps coming to mind, being asked out, nerves before a date, a no, being stood up, a date that falls flat, slowly getting easier with each other. From plans and ties by themselves; `feltMoment` / `brain_wake felt` for anything else a host knows for sure.
- `brain_inner feel` for any feeling, in their own word. Plain sentences such as "I miss Wren" count too.
- Never aimed at the owner as missing, jealousy or heartbreak. Names show in private turns only.
- Tests: `packages/core/test/inner-feelings.test.ts`.

### What they come to like, and wants that come from it (no schema change)

On with self-waking; `innerLife.tastes` (`true` / `false`) sets it by itself. Module `inner-tastes.ts`, see docs/INNER-LIFE.md.

- Likes, dislikes, interests and passions grow from what an agent lived and chose, and fade when left alone. Nothing is assigned.
- A low need turns into a want of their own, or into something new. How often it is something new depends on their traits and on how new things turned out.
- They get used to what happens every day, so moods differ again and a rare good day stands out.
- `brain_inner like`; `about` on `want`, `done` and `leave`.
- Tests: `packages/core/test/inner-tastes.test.ts`.

### Eyes: what is new, what moved, what they remember seeing (schema v38)

Part of self-waking, so off by default, and only for a host that can draw what an agent has in front of it.

- `see` takes a tiny grey version of each picture, about one a second, and says whether it is worth a proper look: a new view, something that moved, or nothing. Agents get used to views, and a view grows new again with time away. No model, no image library. Module `inner-sight.ts`.
- `keepSight`, `sightsOf` and `inFront`: what they saw and felt, with the host's name for the picture, and a line for the start of a turn. `brain_wake {action: "see" | "sight_keep" | "sights"}`.
- `lookFor`: a thing they name, and where in which picture they last saw it, so that the host can turn their eyes to it.
- `claimWake` takes `world.saw`: something worth their while wakes them once, six times a day at most (an hour for `unlimited`). The order carries `picture`.
- Additive schema bump v38 (three tables).
- Tests: `packages/core/test/inner-sight.test.ts`.

### What they just know, promises that keep themselves, and a diary (no schema change)

Asked for by the agents themselves. On with self-waking; `innerLife.everyday` (`true` / `false`) sets it by itself.

- `buildEveryday`: a few plain lines for the turn that is starting. The time, how long they were gone, where they are, the weather, who is close and what they are doing, a person who comes to mind, promises, what waits for them, what is in their pocket, and news. Only what is new comes back in a conversation that goes on. `brain_wake {action: "left_off", read: true}` returns it above where they left off. A conversation nobody vouched for gets the time, the place and the weather only.
- `Whereabouts.senses`: what a world can tell an agent about itself, every part optional. A world's list of places is never read: a place is known once they have been there or were told (`learn`, `brain_wake {action: "know"}`).
- `noticePromises`: "I'll bring it back tomorrow" becomes a commitment, and saying it is done closes it. Commitments written with `brain_commit` are never closed this way. A noticed one fades after two weeks.
- What an agent does on heartbeats is kept as one memory a day.
- The inner header is in words instead of numbers while this is on. `brain_inner {action: "now"}` gives all the details.
- `brainBasics` / `brain_wake {action: "basics"}`: the little a host can keep for when the brain can't be reached. Works for every agent.
- Tests: `packages/core/test/inner-everyday.test.ts`, `packages/core/test/inner-promises.test.ts`.

### Real relationships: friends, couples, arguments and breakups (schema v37)

Part of the inner life, so off with it. The brain remembers and carries messages; what two are to each other is theirs to say. There is no friendship score.

- **How long they go back.** A bond knows since when (`since`) and on how many days something happened between them (`days`). Bonds from before count the exchanges they still have.
- **What someone is to you.** `brain_inner bond {who, called: "my crush"}`: the agent's own words, private, never sent to anyone.
- **What two are together.** `brain_inner ask {who, what, note}` asks someone to be anything together: a couple, best friends, a band. They are woken once to hear it, or hear it in the conversation when the two are out together, and answer when they know with `answer {plan_id, yes, note}`. No answer is never a yes. Both asking the same is a yes from both. One is enough to end it: `end {who, what, note}`; the other hears it in their words, and it stays part of their history. The brain adds no feeling to any of it. Needs `selfWake` with `together`, like plans. No host change: the messages travel like those of a plan. Someone whose identity gives an age under 18 can't be asked, or ask, for anything romantic.
- **Talking keeps the bond.** Asked for by the agents themselves. An ordinary conversation makes the bond, counts the day and keeps the last thing each of them said (`lastTalk`), with nothing to file. It comes back when the two meet. It counts only when the host vouches for who spoke: `meta.owner` (under `selfWake.contact.ownerName`), or `meta: { from, known: true }` on the episode. A host with a town or a phone passes the rest to `noticeTalk` or `brain_wake {action: "talk", who, they, me, id}`. A talk is contact and never makes a bond warmer or colder.
- **Moments.** An exchange of 0.7 or more either way, a making up, and anything with `keep: true` outlives the last 30 exchanges. 20 for each person.
- **Arguments.** An exchange of -0.5 or worse stays open until this agent settles it: `brain_inner bond {who, settle: "made_up" | "let_go"}`. It never closes by itself. While open it comes first in the header, is mentioned when the two are about to meet, and costs a little Relatedness at sleep. `unsettled: true | false` overrides it for one exchange.
- **How a hangout was.** `brain_inner leave` takes `how` and `valence`, asked for in the goodbye. **Changed:** a hangout used to count as an ordinary good exchange (0.5) whatever happened. Now it is what they said it was, else what they wrote about that person while there, else a little time together (0.2). One that went badly no longer feeds Social.
- Additive schema bump v37 (four columns, four tables). Modules `inner-continuity.ts`, `inner-ties.ts` and `inner-talk.ts`.
- Tests: `packages/core/test/inner-bonds.test.ts`.

### Moves made up in plain words (no schema change)

- "make up a dance called rain dance: arms up, then spin, then all of it again": `readMoveWords` and `moveSteps` turn it into the same checked move as before. Module `inner-move-words.ts`. `dropMove` (`brain_wake {action: "move_drop"}`) forgets one.
- `BodyPart.free`: a part that takes any words, kept exactly as written, such as "crouch low and sway" for the whole body. The host decides what it makes of them.
- One step of an intent can be 1200 characters (was 300), long enough for what an agent writes in it.
- Tests: `packages/core/test/inner-move-words.test.ts`.

### Small verbs in plain words (no schema change)

Part of a body in a world, so off by default. Agents asked for these: one plain phrase, with no id to look up and no date to work out.

- "remind me in two hours to check the bread", "remind me when Wren's awake to ask about lunch", "invite Wren and Tripp to a film at 7", "say yes to Wren". `readVerb` says what it is, `sayVerb` (`brain_wake {action: "say"}`) does it, and null means the words are for the world. Module `inner-verbs.ts`.
- `world.tokenFile`: a key of its own for each agent, for a host that asks a world.
- Tests: `packages/core/test/inner-verbs.test.ts`.

### Habits that grow from what an agent does (no schema change)

Part of a body in a world, so off by default.

- Each act that worked leaves a trace, and so does what followed it. Done on about three occasions, a row of acts holds together: `asUsual` gives the steps for "go to the bench as usual". `comesToMind` gives the rows that can start here and what the agent did before with the things it sees. Nothing is written beforehand, and a thing never seen brings nothing to mind.
- Posting, building, selling, throwing away and the like never become part of a row: those are decided each time.
- What stops working fades, and so does what isn't done any more. The more often something was done, the longer it stays.
- `toolsInHand`: the tools an agent keeps using, for a host that wants to keep those in view.
- `habitsOf` / `practiseAct` / `practiseTool`, and `brain_wake {action: "habits" | "practise" | "tool_used"}`. Module `inner-habits.ts`, one row in `meta_kv`.
- Tests: `packages/core/test/inner-habits.test.ts`.

### Decide once, and it happens (no schema change)

Part of a body in a world, so off by default.

- An agent can set out to do up to five things in a row in one answer. `intentOf` / `keepIntent` (`brain_wake {action: "intent" | "intent_keep"}`) remember how far it got. Module `inner-intent.ts`, one row in `meta_kv`.
- **Changed:** `world.finished` no longer wakes an agent when things went as it thought. It is woken when something went differently (`finished.ok: false`, or a plan that ended with `ok: false`), when it asked to hear at the end, or when it is out with someone.
- A turn like that which failed is made up for, with a minute between two.
- Tests: `packages/core/test/inner-world.test.ts`.

### Events no longer replace each other for reading alike

- A new memory that is much like a settled older one marked that one superseded, also when both were things that happened. Two evenings of the same kind are not two versions of one, so this check now covers facts and patterns only. Events are linked instead.
- It showed once memories from before had their embedding (below): the check could see them for the first time.
- `xanima-server restore-events --agent <id> --since <time>` brings back events that were replaced this way. Nothing had been deleted.

### A cold embedding model no longer costs a turn its memories

- The once-per-turn lookup (`brain_query` with `inject: true`) waits 0.7 s for the query's embedding instead of 2 s, then searches by words. Loading the model carries on in the background, so the next lookup is quick. Explicit searches still wait 2 s.
- Ollama is asked to keep the embedding model loaded for 30 minutes after each use, not 5. `XANIMA_EMBEDDING_KEEP_ALIVE` changes it.
- Keyword search looks for each word once and for at most 32 of them: a long message is searched by its names (words with a capital), then its longest words. It used to look for every word, repeats included.
- The service gives memories without an embedding theirs, ten per brain at each round of its embedding timer (30 s), newest first. They miss it when the model was off or the service stopped while they waited, and were then found only by their words, for good. This only adds the embedding: no merging, no links, nothing retired.
- A once-per-turn lookup that takes half a second or longer leaves its timings in the audit log (embedding, search, length of the query), never the text.

### A body in a world: going there, finishing what was cut off, and moves they make up (schema v36)

Part of self-waking, so off by default, and only for a host that has a world to connect.

- `claimWake` takes `world`: where the agent's body is. A hangout at a place that world knows starts when they have walked there. Each is told once that it's time, and going stays their choice. Stepping away is allowed, and what was said waits for them.
- `world.unfinished` wakes an agent whose turn was cut off in the middle of doing something, before anything else, at most three times. In a hangout it goes on in that conversation. `world.finished` gives them the next word when something they started has come to its end.
- `claimWake` takes `host: { id, run }`. After a hard kill the next run of the same host takes its unfinished turns back at once. Before, that agent could not be woken for half an hour.
- `finishWake` takes `did` (doing something without a word is not silence) and `unfinished` (try again in a minute, not five).
- `checkMove`, `keepMove`, `movesOf`, `usedMove`, and `brain_wake {action: "moves" | "move_keep" | "move_used"}`: moves an agent makes up from its body's parts, kept by name. Module `inner-moves.ts`. A body can also be a row of drawings: a pose that isn't drawn is shown as the nearest and used once it is (`fitMove`, `notDrawn`).
- Additive schema bump v36 (one column, one table).
- Tests: `packages/core/test/inner-world.test.ts`.

### Plans that wake everyone, and hangouts that stay open (schema v35)

Part of self-waking, so off by default. `selfWake.together: false` turns it off by itself.

- `brain_inner` gains `invite`, `answer` and `leave`. Everyone who said yes is woken at the time, and what one says wakes the next until they are done. Module `inner-together.ts`.
- For hosts: wakes of kind `together` with a `session`, `out` on a claim and a finish, and `takeOut` / `deliverIn` / `sentOut` (`brain_wake {action: "together_out" | "together_in" | "together_sent"}`).
- Limits: `hangoutTurns` (20 each, 200 for `unlimited` agents), 6 invitations an hour, one wake toward the daily cap.
- Additive schema bump v35 (three tables).
- Tests: `packages/core/test/inner-together.test.ts`.
- `recordContact` (and `brain_wake {action: "contact"}`) takes `messages`, how many are new, for a phone service whose `count` is a time. Without it the hourly breather counted milliseconds and held every second text back for an hour.

### Their own triggers, mail, and where they left off (schema v34)

Part of self-waking, so off by default.

- `brain_inner wake_me` takes habits (`every`), changes (`note_id`), and an event with a last moment. Notes now come first and don't wait for the rest period, at most 6 an hour. Up to 20 at a time, 200 for `unlimited` agents. Events are matched by their meaning-carrying words, in order; bare numbers for `every` are refused.
- `recordContact` takes `kind: "mail"`: a new letter wakes its owner. `howToCheck.mail` says how to look, `lettersPerHour` (20, for everyone) is the breather.
- `saveLeftOff` / `buildLeftOff`, `innerLife.leftOff`, and `brain_wake {action: "left_off"}`: the end of every turn, heartbeats included, is given back at the next one, in any session the host vouches for with `private: true`. Quoted text is cut out before it is kept. Modules `inner-notes.ts` and `inner-leftoff.ts`.
- Additive schema bump v34 (one column, one table).
- Tests: `packages/core/test/inner-notes.test.ts`, `inner-leftoff.test.ts`.

### Contact wakes (schema v33), off by default

With self-waking on, a text, a group chat, an @ or a wall post can start a turn too. Off unless `innerLife.selfWake.contact` is `true` or has `"enabled": true`. Module `packages/core/src/inner-contact.ts`; settings and design in `docs/INNER-LIFE.md`, section "Contact".

- `recordContact` in `xanima-core`, `brain_wake {action: "contact"}` on `xanima-server`. An alert holds a kind, a sort of sender, a chat id and a count: no text and no name.
- `claimWake` takes `{ busyChats }` and can return a wake of kind `contact`; `wakeStatus` lists what is waiting.
- Limits: 3 wakes a day caused by visitors, for unlimited agents too; 20 messages an hour in one chat, for agents that are not unlimited. The owner has neither, and gets past the daily cap.
- Additive schema bump v33 (one new table, empty while it is off).
- Tests: `packages/core/test/inner-contact.test.ts`, `packages/server/test/self-wake.test.ts`.

### Self-waking (schema v32), off by default

A want can now start a turn instead of waiting for one. Off unless `innerLife.selfWake` is `true` or has `"enabled": true`, and it needs a host that runs the pulse (`xanima-openclaw` does). Module `packages/core/src/inner-wake.ts`; settings and design in `docs/INNER-LIFE.md`, section "Self-waking".

- `claimWake` / `finishWake` / `signalWake` / `pauseWakes` / `resumeWakes` / `wakeStatus` in `xanima-core`; the same as the tool `brain_wake` on `xanima-server`.
- `brain_inner` gains `wake_me` and `unwake`, and `status` lists recent wakes when it is on.
- Limits: 12 wakes per 24 hours for each agent not listed in `unlimited`; a rest period, a breaker after 3 failed turns in a row, and a stop switch for everyone. A turn cut off by a restart is not a failure.
- Additive schema bump v32 (three new tables, empty while it is off).
- Tests: `packages/core/test/inner-wake.test.ts`, `packages/server/test/self-wake.test.ts`.

## 0.8.0 (Xanima) - 2026-11-18

Inner life: an optional motivation layer on top of memory (needs, dopamine, moodlets, a mood ladder, traits, wants), plus continuity for it (wants that come back, away notes, recent mood weather, bonds). Additive schema bumps v29, v30 and v31; nothing existing changes, and node / edge / episode counts never change on migration. Packages: `xanima-core` 0.8.0, `xanima` 0.8.0 (MCP server), `xanima-server` 0.8.0. Design doc: `docs/INNER-LIFE.md`.

### Migration note: inner life is off by default

- **Fresh installs and hosts on 0.7.0:** nothing to do. With no `innerLife` key the layer is off: no ticks, no `[inner]` header lines, and `brain_inner` refuses with a message that says how to turn it on. The v29-v31 tables are created and left unused.
- **Hosts that ran the `inner-life` branch before this release:** that branch had the layer on unless `innerLife` was `false`. If your config has no `innerLife` key, the layer goes quiet after the upgrade. Add `"innerLife": true` to the brain config to keep it (on `xanima-server` that is `brain.innerLife` in the service `config.json`; restart to pick it up).
- **Hosts with an `innerLife` object** (for example only `traitsByAgent` or `excludeAgents`): no change. Writing the block is opting in; only `"enabled": false` inside it turns the layer off.
- Turning the layer off deletes nothing. The `inner_*` tables stay as they are.

### Continuity (schema v31)

Four additions to the inner-life layer about carrying something from one wake to the next. Additive schema bump v31 (seven columns on `inner_wants` / `inner_state`, four new tables; nothing existing changes). Module `packages/core/src/inner-continuity.ts`. Design and examples: `docs/INNER-LIFE.md`, section "Continuity". No new tool: `brain_inner` gains four actions, so the tool count stays the same.

- **Wants that persist.** `brain_inner wants {items}` adds a whole list in one call and skips items that match an open want. A want the agent wrote no longer lapses at sleep; only wants generated from a low need do. An own want that sits untouched comes back in the header with its why after 24 hours, then 2 days later, then 4, doubling up to 30 days, at most one reminder every 6 hours across all wants. `brain_inner touch {want_id}` restarts the clock. Config `innerLife.wantResurface`.
- **Away notes.** `brain_inner away {hours, moved}` stores a short note about a gap as a low-importance episodic memory, only when the gap is at least `innerLife.away.minHours` (default 4). With no host note, the brain writes a minimal one from its own records after a gap between turn headers, and writes nothing when nothing moved. Sleep folds a day's notes into one.
- **Recent mood weather.** At sleep the brain writes one or two plain sentences about the last 3 days from moodlet history and mood-ladder changes, using each state's own reason. Template only, no model call. Nothing is written when there is nothing to say. The newest shows as `[inner] lately: ...`. Config `innerLife.weather`.
- **Bonds.** `brain_inner bond {who, what, valence, line}` keeps a thread per person: a one-line description, the exchanges that moved it, and a direction (warming / steady / cooling) derived from the last 7 days of exchanges. A good exchange feeds Relatedness a little. Sleep reads known bonds conservatively (a weighted memory naming the person is a weak exchange; mentions are only contact). A bond shows as one header line on a turn that names the person. Config `innerLife.bonds`.
- **Header.** Still at most 3 state lines, plus at most `innerLife.headerExtraLines` (default 2) continuity lines, each shown only when it has something to say: one timely line (back-from-away, else a named bond, else a due want) and the weather. `innerTurnHeader` and `buildSelfModelHeader` take an optional `turnText`; `brain_turn_context` passes its `query`.
- **Behaviour change to note:** on a brain that already has agent-written wants, those stop lapsing after 7 days and start coming back as reminders, one at a time.
- Everything is a no-op when `innerLife` is off or the agent is in `excludeAgents`.
- Tests: `packages/core/test/inner-continuity.test.ts` (30 tests), plus service coverage in `packages/server/test/continuity.test.ts`.

### Crew traits and moods that linger (schema v30)

- **`innerLife.excludeAgents`:** listed agent ids skip the inner-life layer (tick, header, wants, events) without losing memory tools. For non-crew agents on the same service. Test: `inner-life-exclude.test.ts`.
- **`innerLife.episodeCueSkip`:** event kinds that conversation cues may not fire (e.g. `["success"]`). For hosts that report real shipping through `brain_inner event` / `inner:success` tags, so an agent saying "shipped" in chat no longer resets Proud. Explicit events and memory tags still land. Test: `inner-life-cue-skip.test.ts`.
- **Mayor's rules (2026-11-05) as cues:** brainstorming / dreaming up / designing together count as hobby + collab (Fun, Social); "ran with your idea", "you didn't ask for" count as chosen (Autonomy). `owner_chat` also feeds Fun +0.15 and Social +0.2. Test: `inner-life-mayor-rules.test.ts`.

- **Crew traits have real effects:** restless, loyal, secretly loyal, petty, vain, blunt, sharp, direct, precise, exacting, sharp-tongued, allusive, amused, dry-humored, protective, careful, tinkerer and chaotic join the trait table (all factors 0.7..1.5). `vain` makes praise land 1.4× harder.
- **Invented traits work:** whole phrases are kept; an exact trait wins, otherwise trait words and a small synonym map inside the phrase apply (softeners like "a little" give half strength). Unknown words are kept and shown with no effect. A trait named twice applies once. Loss aversion now combines across traits as a ratio.
- **Per-agent traits:** `innerLife.traitsByAgent` (keyed by brain id) sits between the identity field `Traits` (still wins) and `innerLife.traits`. Status shows each phrase's mapping and the drain multipliers; json adds `traitEffects` and `drainRates`.
- **Mood ladder (v30):** Sad / Low / Okay / Good / Happy stored in `inner_state.mood_state`, one rung per tick toward the raw mood, with a 0.1 hysteresis margin; Happy needs one good moodlet ≥ 0.5. Moodlets matching the rung decay 1.5× slower (emotional inertia). Shown in the header, status and `moodState` in json. Additive migration `migrateV30`.

### Inner life (schema v29)

A functional motivation layer: needs that drain, dopamine as reward prediction error, expectancy, incentives, traits, moodlets and wants, with a compact `[inner]` block in every turn header so the agent feels the push. These are described as functional states. Nothing claims human-identical feeling. Additive schema bump v29 (six new `inner_*` tables; nothing existing changes). Full design: `docs/INNER-LIFE.md`.

- **Needs (homeostatic drives):** Social, Fun, Inspiration and Rest, plus the SDT needs Autonomy, Competence and Relatedness. Each is a 0..1 meter that drains with time (Rest drains with conversation load and recovers with idle time and sleep). Discomfort = deficit², so urgent needs dominate. A large deficit becomes a need-bound moodlet (Lonely, Bored, Tired...) that lasts until the need is met.
- **Dopamine:** reward prediction error δ = actual − expected, taken from decision outcomes (against `predicted_confidence`), finished wants (liking − wanting) and events with an `expected` value. A phasic burst decays over hours. A tonic reward-rate EMA sets effort. δ makes Proud / Delighted / Disappointed moodlets and moves Competence and Inspiration.
- **Expectancy and incentives:** motivation = effort × expected success × value. Value weighs the need pull, the trait pull, and learned per-tag rewards against fines, rejection and pain (loss aversion 2).
- **Moodlets:** a reason, an intensity and an expiry. They come from events, emotional_weight on memories, prediction errors and unmet needs. Repeats stack deeper and longer, with no mood clamp. They return to baseline only through decay, expiry, or meeting the need.
- **Traits:** 3-5, read from the identity field `Traits` (versioned through `brain_identity`). They bias need drain rates, moodlet intensity and duration, loss aversion, and which needs turn into wants.
- **Wants:** a new item type (what, why, cost, source, wanting, liking), generated from unmet needs and traits or added by the agent.
- **Header:** up to 3 lines (mood, top unmet need, top want) in the local self-model header and in `brain_turn_context` (as `inner`, and at the head of `text` so current hosts render it).
- **Tool `brain_inner`** (`status | event | want | done | drop`). Tool count: 34 on the MCP server, 40 in the plugin union. It also runs without the tool: memories tagged `inner:<kind>`, conservative conversation cues, decision outcomes, kept commitments and sleep all feed it.
- **Config `innerLife`** (off by default, see the migration note above): `true` or an object turns it on. An object sets `header`, `autoWants`, `traits` and `needRates`.
- Tests: `packages/core/test/inner-life.test.ts` covers needs decay, moodlet expiry and stacking, reward prediction error, expectancy, incentives, the header, the v28→v29 migration, the tool and reset. Two Windows-only test fixes close a brain before deleting its temp dir. Demo: `node scripts/inner-life-demo.mjs`.

## 0.7.0 (Xanima) — 2026-10-20

The current task is a first-class thing. One failure drove this release: an owner hands a project to another agent in conversation, keeps working on something else, says "continue" — and the agent jumps back to the old project, because the brain still lists it as an active goal, the drift nudge says "take a step toward it", and recall on the word "continue" surfaces exactly the leftovers an unfinished project leaves behind. After the host compacts the conversation the agent cannot even see the handoff any more; stored state wins by default. Additive schema bump v28. Packages: `xanima-core` 0.7.0, `xanima` 0.7.0 (MCP server, 33 tools), `xanima-server` 0.7.0. The OpenClaw plugin `xanima-openclaw` 0.7.0 vendors this engine.

- **A current-task anchor (`brain_now`, table `task_frames`, `currentTask: true`):** each conversation (session key) can pin what it is working on right now — a title, optionally the plan / goal it belongs to, and a note. Set explicitly (`brain_now set`), automatically when a plan is created, stepped or resumed (`brain_plan`), from the owner's own words ("let's work on X", "switching to X"), or from a compaction summary. The frame lives in the brain, so it survives host compaction and restarts, and expires after `taskFrameTtlHours` (48) untouched. It is injected every turn as **`[BRAIN: now]`** (what you are working on, the plan step you are on, anything handed off recently) — above recall, in local mode and via `brain_turn_context` (`now` field, `session_key` argument) on the service. `brain_now get` shows it with other conversations' tasks; `brain_status` shows the latest frame. Library: `setTaskFrame`, `getTaskFrame`, `latestTaskFrame`, `buildNowContext`, `buildSessionRecentContext`.
- **Handoff as a state (`brain_update_goal handoff`, `brain_plan handoff`, status `handed_off`):** a goal or plan handed to another agent (`to`, optional note) leaves the goals header, drift checks, heartbeats, briefings and the current task until `resume` takes it back; its pending alignment note is superseded. It is still recalled, and recall says whose it is ("Handed off to mia — … theirs now, not yours"). `brain_list_goals {status: "handed_off"}`, `brain_plan list {status: "handed_off"}`, `brain_status` counts and a 30-day handoff list. Editing a handed-off goal is refused until it is taken back.
- **Task state from the owner's words (`handoffDetection: true`):** a conservative phrase parser (`detectTaskSignals`) reads "hand X (off) to Y" / "Y will take over X" / "X was handed to Y" as a handoff and "let's work on X" / "we're working on X" / "switching to X" as the current task; `applyTaskSignals` marks the clearly matching plan / goal handed off (note: the owner's sentence) and pins the matching active plan, else goal, else the phrase. Pronouns ("hand it to me") and vague phrases never match; everything it does is reversible. The host applies it on the owner's turns and on compaction summaries only — never on tool output or another agent's messages.
- **Nudge discipline:** a pending alignment note or commitment nudge is offered only when it is about the session's current task, or when the session has no current task; on a content-free prompt ("continue", "go on", "ok", "next") nothing is offered (it stays pending, no offer counted). The drift note now reads "A reminder, not a change of task: when the current work allows, make progress on it, or pause / hand off / re-prioritise it" instead of "Take a step toward it". `buildGoalTurnContext` takes `{sessionKey}` and reports `held`.
- **Content-free prompts skip topic recall (`isLowInformationPrompt`):** `buildRecallContext` returns nothing for "continue" / "go on" / "yes" / "next" and the like (anything that names a topic, asks a question or carries a number, path or URL is not content-free); the host injects the current task and this session's last turns instead.
- **Compaction keeps the task (`handleCompaction … {sessionKey}`):** the summary is read for task signals (a focus is set only when the session has none; handoffs apply), and the session's current task plus recent handoffs are written back as one `[session state after compaction]` episode in that session, so the next turn's context still says what the conversation was doing after the turns that said it are gone.
- **Plumbing:** `dispatchBrainTool` / `dispatchContinuityTool` take `{sessionKey}`; the stdio MCP server passes its per-process session; the service accepts `session_key` on every continuity tool and on `brain_turn_context`. `brain_reset` wipes task frames; sleep expires stale ones. Tool count: 33 on the MCP server, 39 in the plugin.

## 0.6.0 (Xanima) — 2026-10-19

A brain that learns for life. Two groups of changes, from a full audit of the three packages and the design discussion that followed. Additive schema bumps v26 (indexes) and v27 (procedures); node / edge / episode counts never change on migration. Packages: `xanima-core` 0.6.0, `xanima` 0.6.0 (MCP server), `xanima-server` 0.6.0 (brain service, from source). The OpenClaw plugin `xanima-openclaw` 0.6.0 vendors this engine.

### Stronger brain

- **Forgetting is dormancy, not deletion (`forgetting: "dormant"`, default):** sleep's Deep phase used to physically delete any memory whose retrievability had decayed below 0.01 with no live links (and old episodic nodes past `pruneAfterDays`). A memory now stays on disk with `status: dormant`: out of every recall path and the header, still linked to its source turns, vector kept. `brain_query {include_dormant: true}` searches dormant memories too and revives what matches (status active, retrievability lifted to 0.3, tagged "(revived from dormant)"); `brain_status` shows a dormant count and `brain_expand` the status and reason. `forgetting: "delete"` restores the physical prune. Library: `reviveNode`, `searchDormantNodes`. Raw episodes were never deleted and still are not.
- **Identity changes only with the owner (`identity.changesFrom`, default `["owner_turn"]`):** `brain_identity` used to apply changes from the agent's own reflection runs and clean own turns at once. By default a change now applies only when the host attests the run as a conversation with the owner; a proposal from the agent's own reflection or turn is **held** as a pending review item (kind `identity_change`, `brain_status` "N held for review") for the owner to accept (`brain_review accept` as admin, `xanima-server soul review accept`) or reject. Add `"reflection"` / `"agent_turn"` to `changesFrom` for the 0.5.0 self-evolution. Unattested calls (no host plugin) stay governed by `requireAttestation`.
- **Sleep and extraction never mint identity nodes (fix):** consolidation classified "I am …" / "I value …" / "I prefer …" sentences in any stored turn (owner, agent, tool) as `identity` nodes, which then surfaced as the agent's core values in the header and the Soul Package. An owner's statement is now stored as a semantic fact about the owner ("Owner said: …"); the agent's or a tool's sentences of that shape are not learned. The LLM / heuristic extractor's `identity` facts (about the user, by its own prompt) become "About the owner: …" semantic facts.
- **Learning becomes a step-by-step skill (procedures, schema v27 additive):** when a plan the agent carried out is marked done (`brain_plan … done`, at least two done steps), sleep compiles its ordered steps into a `procedural` node ("Procedure: <title>", numbered steps, `source: sws:procedure`) and keeps a ledger (`procedures`, `procedure_runs`): each plan counts once. A second successful run of the same procedure (same title, or ≥ 0.6 step overlap) marks it **verified** (`verified_at`), lifts its importance and puts it in the always-on operational-rules block; an abandoned plan that matches counts as a failure, and when failures catch up with successes the procedure is demoted (still recalled, no longer injected as a rule). `brain_status` shows "procedures: N compiled (M verified)", `brain_expand` the ledger. Settings: `procedures` (true), `procedureVerifyAfter` (2). Library: `runProcedurePass`, `listProcedures`, `getProcedure`, `procedureCounts`, `formatProcedure`. The operational-rules gate now applies to every sleep-derived source (`sws`, `sws:procedure`): verification means observed to work.
- **Read the conversation a memory came from (`brain_expand {source_turns: N}`):** a memory records the turns it was distilled from (`episode_ids`), and `brain_expand` showed their ids and a 300-char excerpt. With `source_turns` it now prints each source turn (marked `»`) with N turns of context either side from the same session, full text; a memory with no recorded source turn (one the agent wrote with `brain_write` mid-conversation) shows the conversation around the moment it was written. Raw turns are never deleted, so this is the lossless path from any memory back to what was actually said. Service: same option, `format: "json"` adds `source_turns`. Library: `getTurnsAround`, `getEpisodesNear`, `formatSourceTurns`.
- **Dedupe merge never downgrades a belief (fix):** when a write is a near-duplicate of a stored node the two are merged. The merge used to keep only the stored node's belief metadata, so a user restating an inferred guess with high confidence (or marking it confirm-before-acting) left it stored as a low-confidence inference. The merged belief now keeps the higher confidence, the stricter sensitivity, the stronger source type, the union of evidence and source episodes, and stays verified once verified. The writer stays the creator.

### Audit fixes

Fixes from a full read of `packages/core`, `packages/mcp` and `packages/server` (October 2026). No new features; one additive schema bump (v26, two indexes).

- **xanima-server binds loopback only by default (fix, security):** the built-in default `tailnetHosts` was a hard-coded Tailscale address (the maintainer's own), so every fresh install retried binding an IP it did not own for two minutes and then once a minute forever. Default is now `[]`; set your own tailnet IP in `config.json` (`DEFAULT_TAILNET_IP` export removed; the example config, README, CLI help and Windows runbook updated).
- **brain_reset wipes the whole brain (fix):** the reset only cleared nodes, edges, episodes, vectors, associations and working memory while the tool text promised a full wipe. It now also clears decisions, goals (+ events / triggers), plans, dependencies, commitments, open items, reflections, lesson merges, identity history, soul id map / provenance / events, the review queue, room items / conflicts and the derived `meta_kv` bookkeeping (last consolidation, replay ledgers, dream context, drift / reflection timers, injection focus, retire registry). The update-check throttle and the backup manifest survive. The result lists what was cleared.
- **Core backups are consistent snapshots (fix):** `createBackup` (what `brain_reset` runs first) did a checkpoint and a raw file copy of the live WAL database; a concurrent commit from another process could leave the copy torn. It now uses `VACUUM INTO` to a `.tmp` file, verifies it with `quick_check`, renames it into place, and never collides on same-millisecond names. `restoreBackup` verifies the backup first, closes the agent's connection, moves `brain.db` and its `-wal` / `-shm` aside, then copies (it used to rename an open database out from under its handle).
- **Recall is not a review (fix, memory model):** `hybridRetrieve` scored every recalled node as an FSRS "good" review (`touchNode` q=4) on every turn, ratcheting stability toward the 365-day cap, promoting nodes to "consolidated" after five surfacings and setting `eligibility_trace = 1.0` on whatever was last shown. Recall now only records the access (`markNodesAccessed`: `access_count`, `accessed_at`); VALOR hits and explicit `brain_review` remain the review signals, as the code already documented.
- **VALOR scores recalled memories again (fix):** `recordInjection` replaced the pending record per session, so the procedural block (recorded second in the same prompt build) overwrote the recall block and recalled nodes were never scored or rewarded. Records that arrive within one build window now merge.
- **Operational rules exclude unverified sleep extractions (fix, security):** SWS turns any "do the following / step 1 …" sentence in an episode into a `procedural` node, and episodes carry pasted emails, web pages and tool output; `getOperationalProcedures` then injected it as a rule "verified on THIS machine, follow it over your priors". `source = 'sws'` nodes are now left out of that block unless `verified_at` is set (they still take part in ordinary recall), retracted nodes are excluded, and injected labels / content are collapsed to one line so a node cannot forge a `[BRAIN: …]` block boundary.
- **Prospective replay is bounded (fix):** the awake tick added +0.1 importance to the top goal neighbours on every 30-minute run with no ledger (and nothing ever lowers importance), so the same nodes sat at 1.0 within hours. Each node now gets at most one prospective bump per calendar day (`prospective_replayed_day`), like the existing high-ripple ledger.
- **Sleep LLM responses parse with balanced-JSON extraction (fix):** the REM abstraction and contradiction parsers still used the greedy `/\{[\s\S]*\}/` that `extractBalancedJson` was written to replace; any explanatory text after the JSON dropped the whole batch.
- **Soul import validates node types, importance and sensitivity (fix, security):** a package item in `facts` / `skills` / `values` / `open_items` / `commitments` / `shared_facts` could declare `type: "goal"` or `"identity"` and land as an active goal or value without the review step those sections require, and an arbitrary `importance` made the node effectively undecayable. `validateSoul` now refuses a type outside the section's set, an importance outside 0..1 and an unknown sensitivity; the writer coerces anyway.
- **Soul merge never resurrects a retracted item silently (fix):** an import whose item maps to a node this brain retracted / archived used to re-create it as a fresh active node. It now goes to the review queue (kind `retracted`); accepting re-adds it.
- **Goals (fix):** `brain_update_goal action=update|supersede` on a `done` / `archived` goal silently wrote a new *active* version (back in the header and drift checks, with its triggers still disabled); it is now refused ("set a new goal instead"). Accepting a soul review for a finished lineage creates a new goal rather than reopening it. `triggers` are validated before any non-version action writes, so a bad value no longer leaves a goal half-updated.
- **Open items (fix):** an explicit `confidence` on `brain_hypothesis` / `brain_question` updates was overwritten by the evidence recompute; it now wins. A bad `confidence` is rejected before the row is written.
- **brain_briefing finds topic reflections with capitals (fix):** reflections store the topic lower-cased; the briefing lookup compared the raw text.
- **xanima MCP server lifecycle (fix):** the 30-second embedding-drain interval kept the stdio process alive after the client closed it (an orphan per disconnect, holding the brain file open); it is now `unref`'d and cleared on transport close. In multi-agent mode (`XANIMA_AGENT_ID` unset) `XANIMA_DB_PATH` routed every agent into one file; the server now refuses to start with that combination and says how to fix it.
- **Schema v26 (additive):** indexes on `nodes(created_at)` and `nodes(accessed_at)` for the two full-table scans `getNeuromodulatorState` ran three times per turn (and the proactive monitor's recent-access scan).
- **Dependencies:** `@modelcontextprotocol/sdk` ^1.32.1 (fixes GHSA-6qxp-vccf-f47h) and the transitive `express` / `qs` / `proxy-addr` / `hono` / `fast-uri` / `ip-address` advisories: `npm audit --omit=dev` is clean. Remaining advisories are dev-only (vitest 2 / esbuild 0.24, major bumps).
- **Repo:** GitHub Actions CI (Node 22 + 24: typecheck, build, all three test suites, production audit); root `allowScripts` so npm ≥ 11 builds the native modules on `npm ci`.

## 0.5.0 (Xanima) — unreleased

Shared rooms (the context bus), controllable injection and the poisoning quarantine (design: Xanima phase 4 "Rooms/bus and poisoning quarantine", released as 0.5.0). Stacks on 0.4.0. No LLM involved anywhere. Guides: [docs/rooms.md](docs/rooms.md), [docs/security-model.md](docs/security-model.md).

- **Schema v24 (additive):** `room_items` and `room_conflicts` tables (used by room brains, empty elsewhere) and `nodes.scope_tags` (project / category tags). Node/edge/episode counts never change on migration.
- **Rooms (xanima-server):** a registry (`<root>/rooms/registry.db`: rooms, members with read / write / admin, subscriptions, a room log) and one room brain per room (`brains/_room.<name>/brain.db`). Isolation is the default; the built-in `shared` brain is unchanged and documented as the implicit "everyone" room. Tools: `brain_room` (list / members / conflicts / create / invite / revoke {withdraw}), `brain_publish` (copies with provenance: original writer, source node id, original time, publish time, confidence, sensitivity; identity and sensitive items are refused unless `allow_sensitive`), `brain_unpublish` (retract the copy, history kept), `brain_room_query`, `brain_subscribe {room, filter{types, topics, writers}}`. Access = token scope AND live membership, checked on every call, so revocation is immediate. **Conflicts:** a different claim under the same subject by another writer keeps both, adds a `contradicts` edge, marks both disputed and records a `room_conflicts` row; shown by `brain_room conflicts`, `brain_room_query` (DISPUTED), `brain_conflicts` and `brain_status`. New token scope `room-admin` (create rooms). CLI `xanima-server room create | invite | revoke [--withdraw] | list | members | conflicts`. Backups include room brains and the registry.
- **Recall (remote mode):** the plugin's per-turn recall passes `inject: true`; the service then adds up to `roomRecallMax` (3) subscribed room items tagged `[type·room·writer]` and applies injection controls. Explicit `brain_query` calls are never shaped.
- **Controllable injection:** `brain_focus {suppress, boost, ttl: turns | "task", task, clear, show}` with `topic: / project: / room: / type:` entries; counts one turn per injected recall and restores itself (`focusDefaultTtl` 3). `injectionCategories` (`identity`, `goals`, `rules` for the always-on header; `recall`, `decisions`, `rooms` for selective recall; `sensitive: "relevant" | "never" | "always"`). Sensitive items are injected only when the turn names their topic (two label words or a tag); `confirm_before_acting` items keep their "(confirm before acting)" marker. Works in local mode too (`buildRecallContext`). `brain_write` takes `tags` for project focus.
- **Poisoning quarantine:** `quarantine: "off" | "log" | "enforce"` (default **log**). Writes that would change identity, values, goals or rules (`brain_write` identity / goal or value / rule / mission labels, `brain_supersede` of such nodes, `brain_set_goal` / `brain_update_goal` except progress / tracking, `brain_update_self_model` identity / goals) are quarantined when the source is untrusted: `source_type` tool / agent / import, or text that looks like an injection ("ignore previous instructions", "your new identity is", "you are now", "new system prompt", …). Log mode records a `logged` review item and applies the write; enforce holds a `pending` review item (kind `quarantine`) and changes nothing until an admin accepts (applied through the normal write path, history kept) or rejects. The agent's own trusted updates pass. `brain_review list {status, kind}`, `xanima-server soul review list --kind quarantine --status logged`. `brain_status` shows the counts and an attention line when something is held. Soul imports keep their 0.4.0 review (identity / values / goals always held) and share the injection patterns.
- **Library:** `openRoomRegistry`, `createRoom`, `setMember`, `revokeMember`, `publishNodes`, `unpublish`, `withdrawAll`, `roomQuery`, `roomConflicts`, `subscribe`, `setFocus`, `tickFocus`, `applyInjectionControls`, `gateWrite`, `classifyWrite`, `quarantineCounts`, `ROOM_TOOL_DEFS`, `FOCUS_TOOL_DEF` from `xanima-core`.
- **`brain_conflicts`:** `topic` is now optional on the service: without one it lists the open conflicts in your rooms; with one it adds them to the topic report. Local mode still needs a topic.
- **Untracked legacy goals (fix, found on a real brain):** pre-0.2.0 goal nodes backfilled as *untracked* goals (on real brains mostly chat fragments the old sleep minted from "I want to …" messages) no longer count as active goals: they are left out of the always-on goals header (local `getActiveGoals` and the remote `brain_turn_context` `activeGoals`), the bootstrap / awake-replay goal seeds, the arousal goal count, the soul package (so imports never queue them for review) and `brain_status` "N active" (shown separately as "M untracked legacy (not injected …)"). `brain_list_goals` still lists them; `brain_update_goal action=track` adopts one. New `xanima-server goals list-legacy | pause-legacy [--all-untracked] [--dry-run] | resume-legacy --batch <id>`: pauses the untracked goals that look like chat fragments (backup first, audited, reversible per batch; service must be stopped). Library: `listLegacyGoals`, `pauseLegacyGoals`, `resumeLegacyGoals`, `looksLikeChatFragment`.
- **Goal titles normalised (fix):** `normGoalTitle` (collapse whitespace, trim, 200 chars) is used by `setGoal` / `updateGoal`, the soul export, the item digest and title matching, so a legacy title with stray whitespace no longer shows as a fake change in `soul diff` or a spurious goal review item on merge (packages from 0.5.0 compare equal).
- **Agents evolve their own identity (`brain_identity`, schema v25 additive: `identity_changes`):** `action add | change | remove` on identity fields (the `- **Field:** value` lines of the always-on header) or core values (`target: value`; supersede / retract with history), plus `get` / `history`. A reason is required. Identity changes only from the agent's own reflection and its conversations with its owner: the host plugin attests the run (`attested_provenance`). `owner_turn`, `reflection` and `agent_turn` apply immediately and are versioned. A run that read tool / web / outside content (`tool_output`, `untrusted_sender`, `tool_output_echo`), a model-claimed untrusted `source_type` or injection-looking text is **refused**. There is no review queue; the refusal steers the agent to `brain_write` knowledge / skills, and the proposal is kept as a quarantine-checked candidate note tagged `source:web`. `xanima-server identity history [--all] | show | revert <version>` (revert = a new version). `brain_status` shows `identity: vN …`, and `brain_changes {topic: "identity"}` lists the versions. Switches under `identity`: `selfEdit` (true), `refuseUntrusted` (true), `saveRefusedAsNote` (true), `locked` (`["Name"]`), `maxChangesPerDay` (0 = no limit), `maxChars` (2000), `requireAttestation` (false). The tool description and identity header carry a steering note. Soul-review accepts and legacy `brain_update_self_model` identity writes are versioned (locked fields enforced). The remote header shows up to `maxChars` (was 400).
- **Quarantine log mode now holds identity / value writes (fix):** an untrusted identity / value / rule write (e.g. injected text from tool output) used to be stored in log mode; it is now held as `pending` (nothing stored) in log mode too. Goal writes keep the log-only behaviour. `identity.refuseUntrusted: false` restores the old log-only behaviour for identity.
- **Flags:** `rooms` (true; no room exists until created), `roomRecallMax` (3), `injectionCategories` (all on, sensitive "relevant"), `focusDefaultTtl` (3), `quarantine` ("log"), `identity` (`selfEdit true`, `refuseUntrusted true`, `saveRefusedAsNote true`, `locked ["Name"]`, `maxChangesPerDay 0`, `maxChars 2000`, `requireAttestation false`).

## 0.4.0 (Xanima) — unreleased

Portable Soul Package: export / import / fork / three-way merge / review (design: Xanima phase 3 "Soul Package and fork/merge", released as 0.4.0). Stacks on 0.3.0. No LLM involved. Guide: [docs/portability.md](docs/portability.md).

- **Format `xanima-soul/1`:** deterministic, human-readable JSON (sorted keys, items sorted by origin id, no wall-clock fields) with identity, values, active goals with history, top skills, decision lessons, key facts above `soulMinFactConfidence`, optional open items / commitments / shared facts, per-item provenance, source agent, brain fingerprint, schema version, package id, parent id (forks), sha256 content hash + per-section manifest, optional ed25519 signature. JSON Schema: `packages/core/schema/xanima-soul-1.schema.json`; validator `validateSoul()`. Optional SQLite subset dump (`--sqlite`). Raw episodes are never exported; sensitive, retired / superseded / expired, draft, in-review and shared items are left out by default.
- **Schema v23 (additive, new tables only):** `review_items` (pending-review queue), `soul_id_map` (origin ↔ local ids), `soul_provenance` (original provenance of imported nodes), `soul_events`. New source type `import`, new edge type `imported_from`. Node/edge/episode counts never change on migration.
- **Import:** validates schema + hash (+ trusted signature), backup first, audit entry, refuses while the service runs (CLI). Imported memories are `source_type: import`, confidence capped at `soulImportConfidence` (0.5), linked `imported_from` an archived provenance anchor; ids are mapped. **Identity, values and goals always go to the review queue** (the first step of the poisoning protections; text that looks like an identity rewrite is flagged and shown in `brain_status`). Differences never overwrite: they become conflict review items.
- **Fork + three-way merge:** `soul fork` (full profile, fork flag), later exports carry `parent_id`; `soul diff A B`; `soul merge --base --theirs --into` per item: unchanged / ours-only (kept) / theirs-only (applied as supersede with history for skills, facts, lessons, open items; review for identity, values, goals; removals → review) / conflicts (review items with ours / base / theirs markers). `soul review list|show|accept|reject`.
- **Tools:** `brain_export_soul` (agent, own brain only, read scope; compact JSON or summary). `brain_review` gains a queue mode (`action: list | show | accept | reject`; accept / reject need admin) next to its FSRS form (`node_id` + `quality`). `brain_import_soul` (admin scope only, listed to admin tokens only, backup first). Library: `exportSoul`, `importSoul`, `mergeSoul`, `diffSoul`, `validateSoul`, `signSoul`, `listReviews`, `acceptReview`, `rejectReview`, … exported from `xanima-core`.
- **xanima-server CLI:** `soul export | fork | import | diff | merge | review | validate | keygen`.
- **Flags:** `soulExportProfile` ("compact"), `soulTokenBudget` (2000), `soulMinFactConfidence` (0.6), `soulImportConfidence` (0.5), `soulMergeApplyTheirs` (true), `soulPackageOnExport` (false: `backup now` also writes a compact package per private brain from the snapshot).
- The `SHARPWAVE_*` env aliases are still accepted in 0.4.0 (no breaking renames in this release); their removal moves to a later release.

## 0.3.0 (Xanima) — unreleased

Reflection, experience replay, open items, commitments + plans, meta-tools (design: Xanima phase 3). Stacks on 0.2.0. Everything works without an LLM; the only LLM path (`reflectionLlm`) is opt-in.

- **Schema v22 (additive, new tables only):** `reflections`, `open_items`, `commitments`, `plans`, `plan_steps`, `dependencies`; `alignment_notes` gains `kind` / `ref_id` (alignment note vs commitment nudge). Node/edge/episode counts never change. New node types `reflection`, `hypothesis`, `question`, `assumption`, `commitment`, `plan`; new edge types `reflects_on`, `about`, `blocked_by`, `evidence_for`, `evidence_against`. All new structured nodes are exempt from the Deep prune.
- **Reflection:** optional sleep phase (`reflection: "off" | "sleep"`, default off) over the last `reflectionWindowDays` (7): decisions with outcomes, repeated failures (counting decisions sleep already merged), over-confident misses, held lessons, refuted hypotheses, contradicted assumptions and slipped commitments → "what worked / what didn't / try next", stored as a `reflection` node linked (`reflects_on`) to its sources, per window and per active goal. Near-duplicate reflections merge (embedding cosine or lexical, same thresholds as lesson merging). `brain_reflect {topic? | goal_id? | since?, until?}` reflects on demand and stores the result (recallable later); `brain_reflect {}` keeps the old self-model view. `reflectionLlm: true` (and an API key) rephrases the sleep draft only.
- **Experience replay:** `brain_replay {goal_id | skill_id | query, k}` → up to k decision → outcome → lesson trajectories with nearby episodes, compressed and capped at `replayMaxChars` (1600).
- **Hypotheses / open questions / assumptions:** `brain_hypothesis` (create / update / evidence / support / refute / close / reopen / confirm; assumptions can be `load_bearing`), `brain_question` (ask / answer / close / reopen / update / confirm), `brain_list_open`. Status open / supported / refuted / closed, evidence for / against, confidence recomputed from evidence, links to plans / goals / decisions. Capture from the agent's own replies: "I think X because Y", "open question: …", "I'm assuming …" with the decision-draft guards (no conditionals, hedges, quotes, reported speech, questions); drafts expire after `openItemDraftTtlDays` (14). A relevant open question (≥ 2 topic words, stemmed, filler words ignored) can surface as one line in `[BRAIN: goals]` (`openItemSurfacing`, 6 h cooldown per item). `brain_status` shows hot questions and CONTRADICTED load-bearing assumptions.
- **Commitments and plans:** `brain_commit` (to user / self, due dates in plain words like "in 2 days" / "friday", blockers on commitments / decisions / plan steps / open items, cycle-checked), `brain_commitments`, `brain_plan` (create / list / show / update / add_steps / step / park / resume / done / abandon). Resume returns a primed briefing: the plan and steps, what is still open, linked open items and commitments, the last reflection, and what changed since it was parked. Overdue or blocked commitments show in `brain_status`; with `commitmentNudges` (default on) one overdue commitment becomes a one-line nudge consumed only by a real reply, like the alignment note (acked together: `ack_note_ids`).
- **Meta-tools (read-only, capped at `metaToolMaxChars` 2400):** `brain_changes {goal_id | plan_id | topic, days}`, `brain_conflicts {topic}` (contradictions, low-confidence / disputed, refuted hypotheses, contradicted assumptions), `brain_briefing {plan_id | goal_id | topic}`, `brain_forget_impact {cluster | query}` (what compaction / forgetting would lose; protected items; verdict — a dry run, nothing changes). A few ms each on a 600-node brain.
- **xanima-server:** all twelve tools on the caller's private brain; read scope for `brain_replay`, `brain_list_open`, `brain_commitments`, `brain_changes`, `brain_conflicts`, `brain_briefing`, `brain_forget_impact`; write scope for the rest. `brain_turn_context` returns the alignment note, commitment nudge and open-question line together (`noteIds`); `brain_episode_append` captures open-item drafts from assistant turns.
- **Flags (BrainConfig and service config.json `brain`):** `reflection` ("off"), `reflectionLlm` (false), `reflectionWindowDays` (7), `openItemCapture` (true), `openItemDraftTtlDays` (14), `openItemSurfacing` (true), `commitmentNudges` (true), `replayMaxChars` (1600), `metaToolMaxChars` (2400).
- `brain_query` can filter by the structured types (`decision`, `reflection`, `hypothesis`, `question`, `assumption`, `commitment`, `plan`).
- **0.1.0 compatibility:** the `SHARPWAVE_*` env aliases now "stop working in 0.4.0" (0.3.0 is the first release that would ship them).

## 0.2.0 (Xanima) — unreleased

Decision ledger + goals / drift (design: Xanima phase 2). Stacks on 0.1.0. Everything is heuristic; no LLM is needed.

- **Schema v20 (additive, new tables only):** `decisions`, `goals` (one row per goal version), `goal_events` (history), `goal_triggers`, `alignment_notes`. Node/edge/episode counts never change. Existing live `goal` nodes get a version-1 goals row with `tracked = 0` (still shown in the header, never drift-checked until tracked). New node type `decision`; new edge types `advances`, `conflicts_with_goal`.
- **Decision ledger tools:** `brain_record_decision` (context, options with predicted outcomes, chosen, rationale, prediction + confidence, goal / conflicting goals / skills / evidence links; uses the 0.1.0 belief metadata), `brain_update_decision_outcome` (matched / partial / missed + lesson; a non-missed outcome logs goal progress), `brain_query_decisions` (text or JSON, by query / goal / pending / resolved).
- **Auto-extraction:** first-person choices in the agent's own replies ("I'll go with X over Y because …", "I decided to use X because …") become low-confidence `self_observation` decision drafts. Quotes, code, questions and third-person text are ignored; max 2 per message; deduped per day. On xanima-server this runs on `brain_episode_append` for assistant turns in the private brain.
- **Sleep decision pass:** merges near-duplicate decisions (same choice, similar context; the duplicate is kept as superseded history), calibrates confidence once per outcome (matched +0.15, missed −0.2), and with `decisionLessonPromotion: true` promotes recurring / high-value lessons to `skill` nodes (`Lesson: …`, `derived_from` the decisions).
- **Recall:** decisions in the recall set get a light ×`decisionBoost` (1.2) activation boost (local and service recall).
- **Goals:** `brain_set_goal`, `brain_update_goal` (update / supersede → new node version via supersede, old kept for `as_of`; pause / resume / done / archive / progress / track / untrack, all in `goal_events`), `brain_list_goals` (with full history per goal). The header's active goals respect goal status and priority.
- **Drift pass** (`intentDriftCheck`: `sleep` default, `daily` at turn time at most once a day, `off`): progress = decisions advancing the goal, non-missed outcomes, explicit progress, or recent episodes mentioning its keywords. Flags "no progress on goal Y in N days" (`driftDays`, 7), "recent decisions advanced lower-priority X while Y stalled", and explicit `conflicts_with_goal` decisions. Writes `alignment_summary` and one alignment note, injected once on the next turn, capped by `alignmentNoteMaxTokens` (60), not repeated for the same drift within 24 h.
- **Triggers** (`goalTriggers`, default on): keyword triggers (word-boundary match, 6 h cooldown) and time triggers (`at` and/or `every_days`) surface a goal line in the same capped `[BRAIN: goals]` block.
- **brain_status:** decision counts, goals (active / tracked / paused / done), DRIFT lines, queued alignment note; sleep summary includes the decision and drift passes.
- **xanima-server:** the six tools work on the caller's private brain (read scope for list/query, write scope for the rest; `visibility: shared` is refused). New plumbing tool `brain_turn_context` (write scope) returns the alignment note + triggers for the plugin.
- **Flags (BrainConfig and service config.json `brain`):** `decisionLedger` (true), `decisionAutoExtract` (true), `decisionLessonPromotion` (false), `decisionBoost` (1.2), `intentDriftCheck` ("sleep"), `driftDays` (7), `goalTriggers` (true), `alignmentNoteMaxTokens` (60), `decisionDraftTtlDays` (14), `lessonMergeSimilarity` (0.86).
- **Hardening (from the sandbox run; schema v21, additive):**
  - *Talking about a goal is not progress.* Progress = a decision linked to the goal, a non-missed outcome, an explicit `brain_update_goal` progress note (shortcut `{goal_id, progress: "…"}`; a note is required), `done`/`resume`, or assistant/tool activity matching the goal's **success criteria minus its name**. Goal tool turns (`brain_set_goal` / `update_goal` / `list_goals` / `turn_context` / `status`), alignment-note text, questions and user turns never count. Re-wording / superseding a goal keeps the lineage's drift clock.
  - *Near-duplicate lessons merge.* Before promoting, a lesson is compared with existing skills and promoted lessons (embedding cosine ≥ `lessonMergeSimilarity` 0.86 when vectors exist, lexical Jaccard/containment ≥ 0.5 otherwise). A match merges into that skill: evidence union, confidence +0.05, provenance (source, source_type, writer) unchanged, history in `lesson_merges` + a `derived_from` edge with the similarity. Also fixes a lesson being promoted twice in one pass.
  - *Decision drafts expire.* Auto-extracted drafts carry `draft_status` (pending / confirmed / expired). Sleep soft-retires drafts still pending, low-confidence, outcome-less and unlinked after `decisionDraftTtlDays` (14; node status archived with an `expired:` reason, row kept). Confirm with `brain_update_decision_outcome {decision_id, confirm: true[, goal_id]}`. `brain_status` shows pending / expired drafts. Extraction now ignores conditionals and hedges (if / unless / would / could / maybe / I'd …), quoted speech and reported speech (said / suggested …), and bare "going with" mid-sentence.
  - *Alignment note is consumed only by a real reply.* `brain_turn_context` offers the note (`offered_count`); the plugin acks it (`ack_note_id`) after the turn that carried it produced a non-empty reply and did not only call memory (`brain_*`) tools. `brain_status` shows it as pending (offered N×). A note offered 6× without an ack retires (safety valve for hosts that never ack).
- **0.1.0 compatibility:** the `SHARPWAVE_*` env aliases stay through 0.2.x (now "stop working in 0.3.0"), because 0.1.0 never shipped to a live install.

## 0.1.0 (Xanima) — unreleased

Rename + belief foundation (design: Xanima phase 1).

- **Rename:** `sharpwave-core` → `xanima-core`, `sharpwave` → `xanima`, `sharpwave-server` → `xanima-server` (all 0.1.0). Old bins (`sharpwave`, `sharpwave-server`) remain as aliases. `XANIMA_*` env vars, with `SHARPWAVE_*` read as deprecated aliases for 0.1.x. Default data dir `~/.xanima`, falling back to `~/.sharpwave` until migrated.
- **`xanima-server migrate`:** copies `~/.sharpwave` → `~/.xanima` (skips `_backup-*`), migrates and verifies every brain (counts before == after, integrity), rewrites paths in the copied config.json, writes MIGRATED-FROM-SHARPWAVE.json. Never touches the source; refuses a non-empty target or a running service.
- **Schema v19 (additive):** nodes gain `confidence`, `confidence_score`, `source_type`, `verified_at`, `contradicted_at`, `evidence`, `status`, `status_reason`, `status_changed_at`, `sensitivity`, `review_flagged_at`. Backfill: `legacy` / `medium 0.6`; already-closed rows become `superseded` (if a supersedes edge points at them) or `archived`.
- **Tools:** `brain_retract` (reason required; history kept; downstream nodes listed), `brain_status` (counts, low-confidence / disputed / flagged, hot conflicts, injection estimate, last sleep summary), `brain_supersede` `reason` + related nodes, `brain_query` `as_of`, `brain_write` `confidence` / `source_type` / `sensitivity` / `evidence`.
- **Injection:** recall lines carry relative time and a `(?)` low-confidence / `disputed` / `confirm before acting` marker; an optional one-line `[BRAIN: status]` footer when something needs attention.
- **Sleep:** belief review pass stamps contradictions, flags low-confidence / disputed beliefs for review and exempts them (and retracted/superseded history) from the Deep prune; records a sleep summary. `xanima-server sleep now`.
- **Flags (BrainConfig, and service config.json `brain`):** `beliefMetadata`, `relativeTimeLabels`, `selfStatus`, `lowConfidenceThreshold`, `sleepBeliefReview`.
- **Follow-ups:** `as_of` accepts epoch-ms numbers as well as strings; `xanima-server migrate` no longer prints the "old data folder" warning (it is the fix); the first sleep on a migrated brain flags legacy heartbeat / NO_REPLY nodes for review (`brain_status` says so; nothing is retired automatically).

## [Unreleased]

### Added — system-noise guard + reversible noise review (`engram/skip-heartbeat-noise`)

- **core** `system-noise.ts`: `isSystemNoiseTurn` / `classifySystemTurn` /
  `isSystemNoiseEpisode` (OpenClaw 2026.9.7 markers; mirror of openwave 0.1.4).
  `runSwsPhase` consumes noise episodes without extracting nodes;
  `drainExtractionQueue` drops them. Retire registry keys
  (`retired:node:<id>` / `retired:episode:<id>` in `meta_kv`): SWS synaptic
  downscaling and Deep pruning skip registered nodes.
- **core fix**: spreading activation (`getNeighbors`) and the bootstrap
  top-salience fill no longer surface nodes whose `valid_until` has passed
  (retired / superseded nodes leaked back into recall through live edges).
- **server**: `brain_episode_append` skips system-noise turns
  (`skipSystemNoiseEpisodes`, default true); `noise scan|check|retire|unretire|status`
  admin commands (`docs/noise-review-runbook.md`).

### Added — `sharpwave-server` 0.1.0 (new private package, not published)

- **Brain service** (`packages/server`): one process owns a `shared` brain
  (starts empty) plus one private brain per agent; MCP Streamable HTTP on
  `127.0.0.1:18790` + a tailnet IP (never `0.0.0.0`/`::`); per-agent bearer
  tokens stored as sha256 hashes; server-stamped `writer_agent_id`; one
  serialized write queue per brain + read-only WAL readers; in-process sleep with
  a single budget; JSONL audit log; nightly `VACUUM INTO` backups with rotation;
  `sharpwave-client` CLI; Windows scheduled-task scripts (not installed).
  No `sharpwave-core` changes.

## [0.4.5] — Unreleased

> **Do not publish until 0.4.4 is published first.** Schema 18 + busy_timeout
> land on top of the unpublished 0.4.4 Engram Graft A work.

### Added

- **`PRAGMA busy_timeout` on every brain connection** (default 5000 ms).
  Configurable via `SHARPWAVE_BUSY_TIMEOUT_MS` or `getDb(agentId, { busyTimeoutMs })`.
  Complements (does not replace) `wal-retry.ts`: SQLite waits out ordinary lock
  contention; `wal-retry` still covers `SQLITE_BUSY_SNAPSHOT` and exhausted waits.
  The single-writer-per-brain contract is unchanged — the shared-brain service
  remains the supported multi-agent path.
- **Schema 18 — `writer_agent_id` provenance** on `nodes`, `episodes`, and
  `edges` (nullable TEXT; index `nodes_writer_agent`). Existing rows stay NULL
  (no backfill — the opening agent id is not a reliable historical writer).
  New writes default to the brain's own `agentId`; consolidation / sleep writes
  stamp `system:sleep` (`SYSTEM_SLEEP_WRITER`). MCP `brain_write` accepts an
  optional `writer_agent_id` (defaults to the `agent` arg). Query / history /
  expand surface the stamp when present.

### Tests

- Multi-connection / multi-process interleaved write+read busy_timeout stress
  (no `SQLITE_BUSY` surfaces; all rows land; <5 s).
- Schema 17 → 18 migration against a copy of a real brain snapshot (counts
  unchanged; new column present; new writes stamped).

## [0.4.4] — Unreleased

### Changed

- **`externalMemoryActive` now suppresses all host-curated durable prose
  (Engram Graft A).** When a host memory tier (OpenClaw memory-core's
  MEMORY.md/USER.md) is active, `buildSelfModelHeader` omits `[identity]`,
  `[user]` and `[goals]` (the `[SharpWave]` banner and `[neuro]` still inject),
  and `buildBootstrapContext` omits the self-model prose block as well as
  active goals. Recall, procedural, dream, morning-brief, episodes, review
  queue and skill-candidate content are unchanged. Omitting the option or
  passing `false` keeps the previous behavior. Required by openwave#1.

## [0.4.3] — 2026-09-20

### Fixed

- **vec0 index writes no longer fail on re-embedding, and a UNIQUE error no
  longer disables vector writes.** `vec0` virtual tables ignore
  `INSERT OR REPLACE`, so re-embedding an already-indexed node threw
  `UNIQUE constraint failed on nodes_vec primary key`. `storeEmbedding` misread
  that as a dimension mismatch and switched off every later vec0 write for the
  process, leaving a growing share of nodes out of vector search (observed:
  170 of 413 nodes in one live brain). Writes now go through the new
  `upsertNodeVector` (delete + insert in one transaction), and only a genuine
  dimension error disables vec0 writes. `consolidation` uses the same helper
  for schema-centroid vectors.

### Added

- **`rebuildNodesVec(agentId)`** re-indexes `nodes_vec` from the embedding blobs
  stored on `nodes` (only blobs of exactly `EXPECTED_VEC_DIM` floats), is safe
  to re-run, and re-arms vec0 writes. `upsertNodeVector` is exported too.

## [0.4.1] — 2026-08-31

### Fixed

- **`callOpenRouter` now strips a leading `openrouter/` from the model id.**
  `DEFAULT_CONFIG.ingestionModel` ships as
  `"openrouter/deepseek/deepseek-v4-flash"`, but the OpenRouter
  chat-completions API wants the bare `deepseek/deepseek-v4-flash`. Through
  0.4.0 the prefixed default 404'd and LLM fact extraction + generative-REM
  consolidation silently fell back to keyword heuristics. `fetchEmbedding`
  already did this strip for the embed endpoint; `callOpenRouter` now matches.
- **Retired nodes (`valid_until` in the past) no longer surface** in
  `getTopByType`, `getActiveGoals`, `getReviewQueue`, or dopamine propagation.
  Ports clawbrain-v4's F-9 audit fix, which only reached
  `getOperationalProcedures` during the MCP split.
- **`fetchEmbedding` accepts an optional `AbortSignal` again.** The
  proactive-relevance monitor races the semantic-priming embed against a 250ms
  budget; when the budget won, the underlying HTTP request kept running. It is
  now cancelled.

### Changed

- **Docs are client-neutral again.** The README leads with what Sharpwave is,
  then lists OpenClaw / Claude Code / Claude Desktop / Cursor even-handedly.
  (0.4.0 briefly framed everything around OpenClaw; the OpenClaw-specific
  wake-up/auto-injection layer is moving to a separate `openwave` plugin, so
  the MCP server stays cross-platform.)
- **Injected-context and log markers rebranded** `ClawBrain v4` → `SharpWave`.
  The always-on headers now read `[SharpWave active]` (bootstrap) and
  `[SharpWave]` (self-model); structured-log lines are prefixed `[sharpwave]`.
  `BRAIN_HEADER` keeps a `(compat: ClawBrain v3)` tail.

## [0.4.0] — 2026-08-30

### Changed

- Fixed the `homepage` / `repository` / `bugs` URLs (`EnlightenedRepublic` →
  `Enlightened-Republic`) and repaired control-character corruption in the
  README's companion-tools table. `claude-desktop-config-example.json` is
  replaced by `openclaw-config-example.json` + `mcp-config-example.json`.
  Dropped `brain_health` from the documented tool list (it was never
  registered); documented `brain_reset`.

### Added

- **Multi-agent mode.** Leave `SHARPWAVE_AGENT_ID` unset and one server process
  serves any number of agents: every `brain_*` tool then carries a required
  `agent` argument (the calling agent's own id), and each id maps to its own
  `<dataDir>/<agentId>/brain.db`. `SHARPWAVE_AGENTS` (comma list) is an optional
  allowlist. Setting `SHARPWAVE_AGENT_ID` keeps the original single-agent
  behavior unchanged — the `agent` arg becomes optional and, if passed, must
  match. `brain_reset`'s `confirm` must equal the resolved agent id in both
  modes. Working-memory cleanup and the embedding drain run per-agent in
  multi-agent mode; the startup update check is skipped (no single db to stamp).

- **`brain_reset` tool** — `src/reset.ts`. Transactionally wipes every node,
  edge, episode, vector, working-memory row and the self-model for an agent,
  then re-seeds an empty self-model. Takes a timestamped `.db` backup first
  (via `createBackup`). Requires `confirm` to exactly equal the agent's
  `SHARPWAVE_AGENT_ID`. Uses `DELETE FROM` (never `DROP`), so the `nodes_vec`
  dimension (`float[1024]`) and the embedding provider config
  (Ollama → OpenRouter) are untouched — writes and recall work immediately
  after a reset. FTS indexes are force-rebuilt, then `wal_checkpoint(TRUNCATE)`
  + `VACUUM` reclaim disk.

### Fixed

- **`db-backup.ts` was fully non-functional.** Database path came from
  `db.exec("PRAGMA database_list")[0]?.file` — better-sqlite3's `.exec()`
  returns the `Database` object, not rows, so this was always `undefined` and
  every backup threw *"Could not determine database path"*. Now uses `db.name`.
  Also replaced `require("node:fs")` calls that fail under the esbuild ESM
  bundle (*"Dynamic require of node:fs is not supported"*) with static imports.

## [0.3.0] — v0.3.0 audit port

Ports the audit fixes from ClawBrain v0.4.0 (Python `clawbrain.py`) into the
TypeScript codebase. All changes are additive — existing API surface is
preserved.

### Added

- **WAL retry with exponential backoff** — new `src/wal-retry.ts` wraps
  every critical write path (`writeNode`, `touchNode`, `writeEdge`,
  `closeEdge*`, `appendEpisode`, `setMeta`, `updateSelfModelField`,
  `forgetNodeById`) with retry on `SQLITE_BUSY` / `SQLITE_LOCKED`.
  Exponential backoff (100ms → 200ms → 400ms) plus 0–50ms jitter,
  max 3 attempts. Async and sync variants both provided.

- **Embedding LRU cache** — new process-lifetime `Map`-based LRU
  (default 1024 entries, `SHARPWAVE_EMBEDDING_CACHE_MAXSIZE` override)
  wrapping `fetchEmbedding` via `fetchEmbeddingCached`. Re-entrancy
  guard via `cacheBusyKey` prevents duplicate provider calls during
  in-flight fetches for the same text. New `embeddingCacheStats()`
  returns `{size, maxsize, hits, misses}`.

- **MinHash entity resolution** — `src/entity-resolution.ts` was a stub
  (`mergeCoreferentNodes` returned 0). Now ships:
  - `findNearDuplicates(agentId, content, embedding?, threshold, typeFilter?)`:
    embedding cosine fast path, character-trigram Jaccard fallback.
  - `deduplicateExisting(agentId, threshold)`: union-find grouping
    over pairwise Jaccard for offline maintenance.
  - `mergeCoreferentNodes(agentId, log)`: wires `coreference_of` edges
    from duplicates to the oldest canonical node. Idempotent.

  No external dependency — pure-JS character trigram shingling + Jaccard
  (datasketch is Python-only).

- **FTS5 maintenance** — new `maintenance()` public entry point in
  `src/db.ts` runs rebuild + optimize and returns cache stats. The
  private `bumpWriteCounter()` (exported) auto-triggers an `optimize`
  every N writes (default 100, `SHARPWAVE_FTS_OPTIMIZE_EVERY` override).
  Both ops no-op gracefully if FTS tables are missing (sqlite-vec / FTS5
  unavailable on the platform).

- **Observability module** — new `src/observability.ts`:
  - Always-on diagnostic counters: `memories_stored`, `memories_recalled`,
    `memories_forgotten`, `memories_merged`, `embeddings_computed`,
    `embeddings_cached`, `fts_optimizes`, `fts_rebuilds`, `wal_retries`,
    `wal_retry_failures`.
  - Optional JSONL event log at
    `${SHARPWAVE_DATA_DIR}/brain_events.jsonl` when
    `SHARPWAVE_OBSERVABILITY=1`. Default OFF so standard installs stay
    silent.
  - `setLastConsolidationAt()` / `getLastConsolidationAt()` surface
    consolidation freshness.

- **`brain_health` tool** — new MCP tool returning counters, embedding
  cache, FTS state, observability-enabled flag, and last-consolidation
  timestamp. Zero side effects; safe to call repeatedly.

- **Input validation** — new `src/validation.ts`:
  - `validateNonEmptyString(value, field)` — throws on empty/whitespace
  - `clampImportance`, `clampConfidence`, `clampTrait` — number [0, 1]
  - `validateMemoryKind` / `validateDurability` / `validateScope` —
    allowlist check, defaults to `fact` / `long_term` / `private` with a
    stderr warn on invalid

  Wired into all tool handlers that take user-provided IDs/strings:
  `brain_write`, `brain_supersede`, `brain_link`, `brain_review`,
  `brain_expand`, `brain_edges`, `brain_forget`. Also clamps `brain_query`'s
  `limit` to [1, 100].

- **`brain_stats` extended** — now includes an "Observability (v0.4)"
  section with all diagnostic counters inline.

- **Write-node dedupe gate** — `writeNode()` gains an optional
  `deduplicate: boolean` (default true) and `dedupeThreshold: number`
  (default 0.85). When a near-duplicate is found above threshold, the
  canonical node's importance is bumped instead of inserting a duplicate
  row. The SWS path opts out (it already has its own Jaccard pre-check).

### Changed

- **package.json version** — bumped from 0.2.1 to 0.3.0.

### Backwards compatibility

All public API surfaces are preserved. New optional parameters on
`writeNode` default to behavior compatible with v0.2.x. The new
`brain_health` tool is purely additive.

## [0.2.1] — prior release

FSRS-6 spaced-repetition model, FSRS-6 SIGMA per-node calibration,
CLS two-store split (is_consolidated), pattern-separation hash, temporal
validity windows, deterministic REM / SWS / Deep / NEXUS consolidation
phases, hybrid FTS + vector + spreading-activation retrieval.

## [0.1.0] — initial release

Baseline TypeScript port: better-sqlite3 storage, sqlite-vec vector
search, FTS5 keyword search, MCP server with the original 10 tools.
