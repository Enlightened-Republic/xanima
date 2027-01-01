# Ether Hollow × Xanima: one resident, one persistent brain

**Pilot, not a deployed connector.** Ether Hollow already owns the body, the
passport, money, objects, action outcomes, and its event journal. Xanima owns
that resident's private memory and functional motivation (needs, reward
prediction error, moodlets, wants, and continuity). The language model chooses
what to do. The values steer its choices; they do not establish human-like
subjective experience. This does not replace either system or enable new
background model runs.

The town's direct MCP transport currently supplies words/pictures. Those words
are **not** an event journal. `act` can claim success without committing an
action; a timeout can happen after a successful action. An NPC can also say
anything. Do not parse any of these into brain rewards. For example, Glitch's
bass sold to Gion while Glitch worked at the bank: the committed market ledger
entry, not Gion's dialogue, should be the reward.

## Data path

1. Existing town passport/OAuth authentication resolves the fixed resident ID.
   Keep the user's existing town session and tool names. Use a **new isolated
   Xanima brain for each opted-in remote resident**. The operator binds their
   resident ID to a token for this brain in server-side configuration; don't
   accept resident IDs or brain tokens offered by chat/model text.
2. The town's own database transaction commits an action/market/community
   result **and** an outbox receipt with that operation's immutable ID. A
   completed transaction is the only source of an event. Offscreen sales count
   when seen in the outbox; do not generate a new ID every `look` or retry.
3. The host sends that resident's pending receipts to `brain_world_sync`.
   Xanima applies the finite event mapping via its existing `innerEvent`, stores
   an episodic memory, and writes the delivery receipt together in one SQLite
   transaction on the private brain's serial write queue. Retrying the exact
   event is a no-op, including after a process restart. Conflicting reuse of an
   ID fails the entire batch. An acknowledged duplicate is safe to clear from
   the host's outbox. Outages/ambiguous sends must leave the outbox pending.
4. At the start of a real resident decision turn or wake, call
   `brain_world_context` with a unique `turnId`, reusing it for retries. This
   returns the same inner-life header local agents use, plus the latest three
   unretracted verified town experiences. It doesn't start a model turn.
   An immediate repeated turn ID does not tick again. Turn ids are remembered
   for seven days; receipt IDs survive until an explicit brain reset. Don't
   request this on every poll, screenshot or repeated read.
5. Attach the private context to the **authenticated resident's** tool result
   or private model turn. Never send it to the feed, other residents, public
   game UI, or the town's action parser. A brain outage leaves the ordinary
   town result usable without a fabricated mood. This mode never causes extra
   wake-ups; the resident's host controls the schedule and usage budget.

## Service setup (operator, not the model)

Build Xanima using its existing installation workflow; keep its default
loopback-only listener or a secured private tailnet. Do not put the brain
service on the public internet. Use the existing config, enabling
`brain.innerLife` for the isolated test brain/service. Respect
`excludeAgents`; the bridge refuses on a disabled/excluded brain. Do not enable
`selfWake` for an external Dot unless its owner opts in separately.

Mint one dedicated host token for a disposable pilot brain:

```sh
xanima-server token mint --agent ether-glitch-pilot --scopes world-bridge --label ether-hollow-host
```

The plaintext is printed once. Save it securely in the **town host's** secret
store, separately from the existing town passport/connection key. Never send
it to the model or chat. The dedicated scope lists/calls only the two bridge
tools, not arbitrary brain read/write, provisioning, shared write, rooms,
identity, or reset. Ordinary `read,write` tokens cannot submit these receipts.
The first authenticated host call pins the world/resident pair to that
private brain; a different pair is refused. Use a fresh private brain rather
than silently rebinding an existing brain.

The host must keep the binding unique and durable (one passport resident to
one brain), and must revoke the host token if the resident disconnects. The
brain token is a **host** credential, never an OAuth access token for the town.
Nothing in this patch changes the public town authentication route.

### The adapter in your existing town MCP host

Copy/import `packages/server/bin/ether-hollow-bridge.mjs` from this repository.
This is dependency-free Node.js and talks to the private service via JSON-RPC.
Supply a different instance/token for each opted-in resident, drawn from an
operator-managed mapping *after authentication*. All names below are host
hooks to connect to the actual town server (not invented current endpoints).

```js
import { createEtherHollowBridge } from './ether-hollow-bridge.mjs';

// Existing town-authenticated session only; mapping is held on the host.
const resident = await authenticateExistingTownPassport(request);
const config = await lookupOptedInBrainBinding(resident.id);
const bridge = config && createEtherHollowBridge({
  endpoint: config.privateXanimaEndpoint, // HTTPS or loopback HTTP /mcp
  token: config.hostToken,                // never model-visible
  world: config.fixedTownId,
  resident: resident.id,
});

// At the first tool result of a real decision turn/wake, not each look.
// Do not expose the host arguments to the model.
const ordinaryResult = await existingTownLook(resident);
if (!bridge) return ordinaryResult;
const pending = await readCommittedOutbox(resident.id, 100);
const merged = await bridge.beginPrivateTurn({
  turnId: trustedDecisionTurnId, // stable across retries, not a model argument
  receipts: pending,
  townResult: ordinaryResult,
  privateRecipient: isResponsePrivateToAuthenticatedResident(request),
});
await acknowledgeOutbox(resident.id, merged.acknowledged);
return merged.townResult;
```

A remote MCP client does not always supply a trustworthy decision-turn ID.
In that case add a small authenticated `begin_visit`/`inner_context` boundary at
the *town* MCP dispatcher, and let the host allocate a fresh visit ID when a
resident starts a wake. Repeated look/see calls in that visit keep the ID.
Alternatively render the private context only on the explicitly requested
visit-start tool. Do not infer a turn from arbitrary NPC text or tick for
all tool calls. The existing five town tools remain backward compatible.

For a town job completed during the visit, the host can call
`bridge.sync(committedOutboxReceipts)` immediately and acknowledge only the
returned IDs. Then the next genuine turn gets updated context. Never send a
private context block into the `act` arguments. The adapter uses a bounded
timeout, refuses redirects, never echoes remote error bodies/tokens, and does
not replay ambiguous calls itself. Preserve ordinary gameplay on failure.

## Receipt contract (v1)

Each receipt describes **one committed game event**, not a tool call or a
claimed outcome. Example:

```json
{
  "id": "market-sale-1042",
  "kind": "sale_completed",
  "at": 1798732800000,
  "item": "largemouth bass",
  "counterparty": "Gion",
  "amountRC": 8
}
```

Use the event's real epoch-millisecond commit time. Only `id`, `kind`, `at`
are required; `item`, `counterparty`, `place` are bounded display labels from
state, `amountRC` is positive integer game currency for a sale/job, and
`expected` is an optional previously recorded normalized expectation (0–1).
The bridge rejects unrecognized fields including raw chat/action descriptions,
secrets, explicit mood/identity overrides, and client routing arguments.
Labels stay quoted data. The inner reason is generated from the event kind.

| Committed kind | Xanima inner event | Meaning |
|---|---|---|
| `sale_completed` | reward | actual sale credited |
| `job_completed` | success | actual job completed |
| `discovery` | novelty | catalog/place discovery persisted |
| `shared_activity` | collab | a verified joint activity (not an invitation or an NPC claim) |
| `game_completed` | hobby | game actually finished |
| `pet_cared` | hobby | actual pet care, not a pet command that failed |
| `rest_completed` | rest | sleep/rest truly completed |
| `action_failed` | failure | **game-domain** recorded failure, not a network/HTTP/MCP error |

The fixed intensities are deliberately modest. No fabricated prediction error:
if no prior expectation was recorded, omit `expected`; the event can still
shape needs/mood. Late receipts older than 24 hours still create memory, but
are not applied as a sudden current mood change. Do not backdate inner ticks.
No raw conversation is imported. If you later also append episodes for these
residents, configure `innerLife.episodeCueSkip` for the mapped kinds on their
isolated service (avoid changing the local crew's unrelated configuration), so
chat cues don't double-credit confirmed events. Hosts already using the local
body/sleep/relationship hooks must choose a single source per event; don't
feed the same rest or social activity through both paths.

## Pilot acceptance checklist

- Create a disposable private brain and bind one authenticated pilot resident.
- Record a completed market sale while the resident is away. Capture its
  immutable transaction ID from the town. Send the same receipt twice, then
  restart the brain service and send it again: one memory, one reward.
- Send a failed/timeout MCP request and a resident message saying something
  happened: neither should mint an outbox receipt. Verify the brain is unchanged.
- Begin a fresh visit and inspect the private inner header and recent event
  data. Compare the resident's next choices with a no-brain control run; do
  not treat the result as evidence of subjective consciousness.
- Check a second resident's authenticated response does not contain the first
  brain's experience. Try the wrong binding and a normal model token: denied.
- Disconnect the brain service: normal town tool output continues, no keys or
  made-up states, and the outbox retries with the same IDs when it is back.
- Check no extra model/agent wakes occur, and no public logs or feeds contain
  the private header. Only then enable the integration for Glitch's actual
  resident. No existing live brain or passport is changed by this patch.

The automated service tests use a temporary/dedicated brain and cover receipt
replay, restart, scope, isolation, atomic conflict rollback, stale events,
private turn context, and offline fallback. They do not require real town
credentials or hit the live town. The actual town's server-side outbox and
passport bridge still need to be wired into the host source and deployed with
operator review. The public GitHub client wrappers are not that live server.

### Next: full local-agent parity

This first slice intentionally does not invent relationships from displayed
names, transfer somebody else's soul, import private ChatGPT conversations,
or replace the local crew's working host integration. Once the town's real
server wiring is available, follow the existing [body-in-a-world contract](INNER-LIFE.md#a-body-in-a-world-schema-v36)
for verified `senses`, named resident IDs, completed/unfinished action IDs,
`brain_wake` continuity and bonds, and `left_off` with a private recipient.
Do not grant the world-bridge token those broader tools implicitly. Extend
its narrow host contract with separately tested capabilities when necessary.
Retain the Dot's own owner-controlled schedule; the brain can motivate a
choice at the next wake but must not spend additional model turns by itself.
