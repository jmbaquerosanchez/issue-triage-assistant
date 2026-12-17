---
name: jmb-wayfinder
description: Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on your issue tracker, and resolve them one at a time until the way to the destination is clear.
disable-model-invocation: true
---

A loose idea has arrived, too big for one agent session, and wrapped in fog: the way from here to the **destination** isn't visible yet. Wayfinding is about finding that way, not charging at the destination. This skill charts the way as a **shared map** on the repo's issue tracker, then works its **decision tickets** (questions whose resolution is a decision, not slices of a build to execute) one at a time until the route is clear.

The destination varies per effort, and naming it is the first act of charting: it shapes every ticket. It might be a spec to hand off and iterate on, a decision to lock before planning starts, or a change made in place like a data-structure migration. The map is domain-agnostic: engineering work, course content, whatever fits the shape.

## Plan, don't do

Wayfinder is **planning** by default: each ticket resolves a decision, and the map is done when the way is clear, with nothing left to decide before someone goes and does the thing. The pull to just do the work is usually the signal you've reached the edge of the map and it's time to hand off. An effort can override this in its **Notes**, carrying execution into the map itself, but absent that, produce decisions, not deliverables.

## Refer by name

Every map and ticket is an issue, so it has a **name**: its title. In everything the human reads (narration, the map's Decisions-so-far), refer to it by that name, never by a bare id, number, or slug. A wall of `#42, #43, #44` is illegible; names read at a glance. The id and URL don't vanish; a name wraps its link, but they ride _inside_ the name, never stand in for it.

## The Map

The map is a single issue on this repo's issue tracker, labelled `wayfinder:map`, the canonical artifact. Its tickets are child issues of the map.

The map is an **index**, not a store. It lists the decisions made and points at the tickets that hold their detail; a decision lives in exactly one place, its ticket, so the map never restates it, only gists it and links.

**Where the map, its child tickets, blocking, and frontier queries physically live is tracker-specific.** The issue tracker should have been provided to you. If not, tell the user to run `/jmb-setup`. Consult the tracker doc's "Wayfinding operations" section for how _this_ repo expresses them. If no tracker has been provided, default to the local-markdown tracker.

### The map body

The whole map at low resolution, loaded once per session. Unresolved tickets are **not** listed: they are open child issues, found by query.

```markdown
## Destination

<what reaching the end of this map looks like: the spec, decision, or change this effort is finding its way to. One or two lines; every session orients to it before choosing a ticket.>

## Notes

<domain; skills every session should consult; standing preferences for this effort>

## Decisions so far

<!-- the index: one line per resolved ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [<resolved ticket title>](link): <one-line gist of the answer>

## Not yet specified

<!-- see "Fog of war": in-scope fog you can't ticket yet; graduates as the frontier advances -->

## Out of scope

<!-- see "Out of scope": work ruled beyond the destination; closed, never graduates -->
```

### Tickets

Each ticket is a **child issue** of the map; the tracker's issue id is its identity. Its body is the question, sized to one 100K token agent session:

```markdown
## Question

<the decision or investigation this ticket resolves>
```

Each ticket carries a `wayfinder:<type>` label, one of `research`, `prototype`, `grilling`, `task` (see [Ticket Types](#ticket-types)). `wayfinder:` labels are the only labels a map and its tickets carry, never a triage label like `ready-for-agent`: they are decisions, not implementation work.

A session **claims** a ticket by assigning it to the dev driving the map, **first**, before any work, so concurrent sessions skip it. That assignee _is_ the claim: an open, unassigned ticket is unclaimed.

Blocking uses the tracker's **native** dependency relationship: essential because it renders the frontier _visually_ in the tracker's own UI, so the human sees what's takeable without opening the map. Only a tracker that lacks native blocking falls back to a body convention. A ticket is **unblocked** when every ticket blocking it is closed; the **frontier** is the open, unblocked, unclaimed children, the edge of the known.

The answer isn't part of the body; it's recorded on resolution (see [Work through the map](#work-through-the-map)). Assets created while resolving a ticket are linked from the issue, not pasted in.

## Ticket Types

Every ticket is either **HITL** (human in the loop, worked _with_ a human who speaks for themselves) or **AFK**, driven by the agent alone. A HITL ticket only resolves through that live exchange; the agent never stands in for the human's side of it (a grilling agent that answers its own questions has broken this).

- **Research** (AFK): Reading documentation, third-party APIs, or local resources like knowledge bases to surface a fact a decision waits on. Resolved by a subagent that calls the Skill tool with "jmb-research". Use when knowledge outside the current working directory is required. Its research report reaches `main` through a PR of its own:
  - **Claiming.** The session that fires the subagent claims the ticket first, while charting too: the ticket stays open until its PR merges, and the claim keeps it off the frontier until then.
  - **Landing.** The subagent writes its report in place and nothing to git; the session that launched it lands each report in turn on the ticket's own `<n>-<slug>` branch and PR, returning to `main` before the next, as [Landing the report](../jmb-research/SKILL.md#landing-the-report) in `jmb-research` says.
  - **Recording.** When the PR opens, that session posts the resolution comment (the gist and a link to the report's path on `main`) and appends the map's Decisions-so-far line, but leaves the ticket open: the PR's `Closes #<n>` closes it on merge, which is when the human reads the report and the tickets it blocks are unblocked.
- **Prototype** (HITL): Raise the fidelity of the discussion by making a cheap, rough, concrete artifact to react to (an outline, a rough take, a stub, or UI/logic code) by calling the Skill tool with "jmb-prototype". Links the prototype as an asset. Use when "how should it look" or "how should it behave" is the key question.
- **Grilling** (HITL): Conversation. The default case. Always call the Skill tool twice, for "jmb-grilling" and "jmb-domain-modeling".
- **Task** (HITL or AFK): Manual work that must happen before a _decision_ can be made: nothing to decide, prototype, or research, but the discussion is blocked until it's done. Signing up for a service so its API can be judged, provisioning access, moving data so its shape can be seen. This is the one type that _does_ rather than decides, and it earns its place by unblocking a decision, not by delivering the destination. The agent drives it alone where it can (AFK); otherwise it hands the human a precise checklist (HITL). Resolved when the work is done; the answer records what was done and any resulting facts (credentials location, new URLs, row counts) later tickets depend on.

## Fog of war

The map is _deliberately_ incomplete: don't chart what you can't yet see. Beyond the live tickets lies the **fog of war**: the dim view of decisions and investigations you can tell are coming but can't yet pin down, because they hang on questions still open. Resolving a ticket clears the fog ahead of it, graduating whatever's now specifiable into fresh tickets, one at a time, until the way to the destination is clear and no tickets remain.

The map's **Not yet specified** section is where that dim view is written down: the suspected question, the area to revisit later. It's the undiscovered frontier _toward_ the destination: everything here is in scope, just not sharp enough to ticket. Write as loosely or as fully as the view allows; it doubles as a signpost for collaborators reading where the effort is headed.

**Fog or ticket?** The test is whether you can state the question precisely now, _not_ whether you can answer it now.

- **Ticket when** the question is already sharp, even if it's blocked and you can't act on it yet.
- **Not yet specified when** you can't yet phrase it that sharply. Don't pre-slice the fog into ticket-sized pieces: it's coarser than a ticket, and one patch may graduate into several tickets, or none, once the frontier reaches it.

**Not yet specified** excludes what's already decided (Decisions so far), what's already a live ticket, and what's out of scope (the next section).

## Out of scope

Fog only ever gathers _toward_ the destination. The destination fixes the scope, so work beyond it is **out of scope**: it isn't fog, and it doesn't belong in **Not yet specified**. It gets its own **Out of scope** section on the map: work you've consciously ruled out of _this_ effort. Scope, not sharpness, lands it here.

Out-of-scope work never graduates (the frontier stops at the destination), so it returns only if the destination is redrawn, and then as a fresh effort, not a resumption.

Ruling something out of scope is a scoping act, not a step on the route. When a ticket that already exists turns out to sit past the destination (mis-scoped in while charting, or exposed by a resolution), **close it** (a closed ticket is unambiguously off the frontier) and leave one line in the **Out of scope** section: the gist plus why it's out of scope, linking the closed ticket. It stays out of **Decisions so far**, which records the route actually walked; a scope boundary isn't a step on it.

## Invocation

Two modes. Either way, **never resolve more than one ticket per session**, with the exception of research tickets.

### Chart the map

User invokes with a loose idea.

1. **Name the destination.** Call the Skill tool twice, for "jmb-grilling" and "jmb-domain-modeling", to pin down what this map is finding its way to: the spec, decision, or change. The destination fixes the scope, so it's settled first.
2. **Map the frontier.** Grill again, **breadth-first** this time: fan out across the whole space rather than deep on any one thread, surfacing the open decisions and the first steps takeable now. **If this surfaces no fog** (the way to the destination is already clear, the whole journey small enough for one session), you don't need a map. Stop and ask the user how they'd like to proceed.
3. **Create the map** (label `wayfinder:map`): Destination and Notes filled in, Decisions-so-far empty, the fog sketched into **Not yet specified**.
4. **Create the tickets you can specify now** as child issues of the map, then wire blocking edges in a **second pass** (issues need ids before they can reference each other). Write cross-references in that pass too, with real ids: a placeholder `#<n>` auto-links to an unrelated issue. Wiring sorts them into the frontier and the blocked; everything you can't yet specify stays in the fog: the **Not yet specified** section.
5. **Fire the research subagents.** For each `research` ticket you just created, spin up a subagent with a fresh context window that calls the Skill tool with "jmb-research" to resolve it in parallel, then land each research report as the Research bullet of [Ticket Types](#ticket-types) says.
6. Stop: charting is one session's work; it hand-resolves nothing.

### Work through the map

User invokes with a map (URL or number). A ticket is **optional**: without one, you pick the next decision, not the user.

1. Load the **map**: the low-res view, not every ticket body.
2. Choose the ticket. If the user named one, use it. Otherwise take the first frontier ticket in order. **Claim it**: assign it to yourself before any work. With an empty frontier there is nothing to choose: go to step 6. A named ticket may carry a draft resolution (see [Confirm the resolution](#confirm-the-resolution)): look for one with "Find a draft resolution", from the tracker doc's "Wayfinding operations" section. If it has one, resume it rather than resolve it again: present the draft, with its report if it has one, say it comes from an earlier session, and act on the reply as that section says.
3. Resolve it as the type its `wayfinder:<type>` label names (see [Ticket Types](#ticket-types)). Read the label, not just the body: the body never states the type. **Zoom as needed**: fetch the full body of any related or closed ticket on demand; call the Skill tool for whichever skills the `## Notes` block names. If in doubt, call the Skill tool twice, for "jmb-grilling" and "jmb-domain-modeling".
4. Record the resolution: post the answer as a **resolution comment**, **close** the issue, and **append a context pointer** to the map's Decisions-so-far. A grilling or prototype ticket already carries its resolution comment as a draft, and is recorded only once the human confirms it, as [Confirm the resolution](#confirm-the-resolution) says. A research ticket is recorded when its PR opens and closes on the merge, as the Research bullet of [Ticket Types](#ticket-types) says.
5. Add newly-surfaced tickets (create-then-wire); graduate any fog the answer has made specifiable, clearing each graduated patch from **Not yet specified** so it lives only as its new ticket. If the answer reveals that a ticket (this one or another) sits beyond the destination, **rule it out of scope** rather than resolving it on the route. If the decision invalidates other parts of the map, update or delete those tickets.
6. Check the [hand-off to the spec](#hand-off-to-the-spec).

The user may run unblocked tickets in parallel, so expect other sessions to be editing the tracker concurrently.

### Confirm the resolution

A grilling or prototype ticket is resolved with the human, so the human confirms its resolution before step 4 records it: later tickets refine it, and for a map whose Destination is a spec, `/jmb-to-spec` builds the spec from it without interviewing anyone.

Until then the resolution lives on the ticket as a **draft resolution**. The first time you present it, post it as the resolution comment, in this form:

```markdown
> **Draft resolution**: awaiting the maintainer's confirmation.

<the resolution, exactly as it will be recorded>

<details><summary>Resolution review</summary>

<the report of the last resolution review>

</details>
```

The first line is a fixed literal, in English whatever the tracker's language, because a later session finds the draft by it. The `<details>` block appears only once a resolution review has run, and each new review replaces its report. The ticket stays open and claimed, and the map and the other tickets wait for the recording.

The draft is **one comment, edited in place**: every later version is an edit of it. It is the draft's only copy, so reread it before each edit, which keeps an edit the human made by hand on the tracker. The tracker doc's "Wayfinding operations" section says how to post it, find it, reread it and edit it.

Present the draft in the chat in full, with the link to its comment, and act on the reply:

- **Confirmed**: record it. Reread the comment and edit it to its final text: the resolution as the comment now holds it, without the first line or the `<details>` block. Then close the ticket and append the map's Decisions-so-far line, in that order.
- **Changes asked for**: edit the draft and present it again.
- **A resolution review asked for**: run it (below), put its report in the draft and show the report in full in the chat. The human picks the findings to fix; edit the resolution and present it again. They may ask for another review.
- **Starting over asked for**: resolve the ticket again from step 3; its new draft replaces the old one in the same comment.

**The resolution review** is one `general-purpose` subagent with a fresh context window, on your own model (no `model` override). Paste [RESOLUTION-REVIEW.md](RESOLUTION-REVIEW.md) whole into its prompt, since the subagent has no other way to see it, followed by the draft resolution, the ticket (body, comments and `wayfinder:<type>` label) and the map's body. It reads the rest by itself and changes nothing.

Its report rides in the draft and leaves it when the resolution is recorded: the recorded comment carries no "reviewed" line, since the findings quote versions it no longer shows. Earlier versions stay in the tracker's edit history, where it keeps one, as a by-product: no skill reads it or relies on it. When the human keeps a refinement of an earlier decision against a finding, the resolution states it as a refinement.

### Hand off to the spec

Only for a map whose Destination is a spec. The map is **finished** when every child ticket is closed and **Not yet specified** is empty: the way is clear, and the next step is `/jmb-to-spec <map>`, which builds the spec from the map's tickets. It is user-invoked, so you can't call it: tell the user to run it, with the map's number.

If **Not yet specified** is empty and the only open tickets are research tickets whose PRs are open, tell the user to run it once those PRs merge, naming the tickets by title. Any other open ticket means the map isn't finished, and the hand-off waits for it: one that is blocked, one that is claimed, or a research ticket whose PR hasn't opened yet. If you came with nothing to choose, tell the user what the map waits on: its open tickets, by title, and the fog left in **Not yet specified**. Look for a draft resolution on each claimed ticket, as step 2 does: name one with a draft as a draft awaiting confirmation, which the user resumes by naming it, and one without as claimed by another session.
