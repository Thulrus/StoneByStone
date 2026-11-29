# Cloud sync: options and recommendation

Spike for #79 (plan §27). No code; this records what a cloud sync would take and which way to
go if it is ever needed.

## Recommendation

**Don't build it now.** Nothing in the field trials so far needs live collaboration: the
Share button (packets, plan §12.1) and the merge wizard cover a team that meets up or swaps
files. If live sync becomes a real need, build a **dumb, encrypted packet relay**: an
append-only log of share packets per cemetery, stored on Cloudflare (a Worker, one Durable
Object per cemetery for the log, R2 for packets and photos). Clients push their own packets
and pull the ones they haven't seen, then apply them with the merge they already run on
import. Use Supabase only if accounts and a permissions UI are wanted on day one.

## Why the data model already fits

- Every record is a set of last-writer-wins fields, each with a hybrid logical clock stamp;
  deletes are tombstone stamps; `aliases` merge by set union (plan §21.1–21.2). That is a
  state-based CRDT: merging is commutative, associative and idempotent. Packets can arrive in
  any order, twice, or late, and every device still converges.
- `buildPacket(since)` already makes "everything I changed after X" (plan §12.1), and
  `importArchive` applies one as a single undo step. Photos are named by `sha256`, so a
  photo is never sent twice and needs no conflict handling.
- What the model doesn't do automatically: cross-ID duplicates (two people creating the same
  stone separately). Those still go through the merge wizard's review once; after that the
  `aliases` make later packets same-ID merges. A sync design must keep that review step.
- Two edits to the same field at the same time keep the later one and are flagged as a
  conflict (plan §21.2). For survey data, where two people rarely edit the same field of the
  same stone, that is acceptable; true text co-editing is not needed.

## Options compared

|                                               | Packet relay (Cloudflare)                                              | Supabase (Postgres)                                                              | CRDT library relay (Yjs, Automerge) |
| --------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------- |
| Server understands the data                   | No: stores opaque packets                                              | Yes: rows, queries, row-level security                                           | Yes: its own document format        |
| Merge logic                                   | One copy, in the app (TS)                                              | App, plus either an SQL copy of the field merge or an insert-only versions table | The library's, replacing ours       |
| End-to-end encryption                         | Easy: AES-GCM per cemetery key in the invite link                      | Hard: row-level security needs readable rows                                     | Possible but awkward                |
| Open file format kept                         | Yes: the log is `.sbs` packets                                         | Partly: rows are JSON records                                                    | No: binary CRDT documents           |
| Photos                                        | R2 by `sha256`, no egress fees                                         | Storage bucket; free tier 1 GB                                                   | Separate store anyway               |
| Accounts and sharing                          | Invite links (capability tokens) to start                              | Built in (magic-link auth, RLS)                                                  | Bring your own                      |
| Rough cost, 2,000 stones with photos (1–2 GB) | A few cents to ~$5/month                                               | Pro plan ($25/month) once photos pass 1 GB                                       | Hosting plus a blob store           |
| Effort                                        | One work package: Worker, sync loop, settings, e2e with a local Worker | Similar, plus schema, RLS and migrations                                         | Largest: re-model every entity      |

A CRDT library relay re-solves a problem the app has already solved, and holds a 10,000-stone
cemetery as one in-memory document. That is the wrong trade, so it is ruled out.

Supabase is the quickest way to get accounts, but a plain upsert keeps whole rows from the
last writer and loses field-level merges. Avoiding that means an insert-only table of record
versions (clients merge them) or a server-side merge function that has to match the app's
exactly. Either works. Both put readable personal data (including people the privacy filter
keeps out of public output) on a third-party database.

## Sketch of the relay, if built

1. **Join:** an invite link carries the cemetery id, a relay room token and a 256-bit
   AES-GCM key in the URL fragment (never sent to the server). Settings → Sync shows who
   joined (by contributor name, from the decrypted packets).
2. **Push:** after each session (and on a timer while open), `buildPacket(since: lastPushed)`
   is encrypted and appended to the room's log. Photos go up separately, keyed by `sha256`,
   only if the room doesn't have them yet.
3. **Pull:** on open or return to the foreground (iOS has no background sync), fetch log
   entries after the last sequence number seen, decrypt, and `importArchive` each one. If one
   needs cross-ID review (a new cemetery id or likely duplicates), queue it for the merge
   wizard instead of applying it silently.
4. **Compaction:** the server can't read packets, so a client replaces old entries with one
   full archive now and then (a room member's "snapshot" push). The log cap and room
   lifetime are server settings.
5. **Offline first stays true:** the app works fully when the relay is down. Sync is a
   setting, off by default, like the AI provider (plan §18).

## Before starting

- Keep high-water marks per remote contributor (plan §21.2 "last known common sync") in
  `settings`, so conflict flags compare against what that person had actually seen.
- History grows with every pulled packet; add history compaction first.
- Decide whether sync rooms may carry possibly-living people. With end-to-end encryption
  they can, since only members can read them.
