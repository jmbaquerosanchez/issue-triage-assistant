<!-- jmb-setup:start -->
<!-- Written by jmb-setup, which on a rerun rewrites it whole and keeps the value of "PRs as a request surface". What the project adds goes after the end marker. -->

# Issue tracker: GitHub

Issues for this repo live as GitHub issues, and its spec in a file of the repo (see "When `/jmb-to-spec` publishes a spec"). Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --comments`, filtering comments by `jq` and also fetching labels.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/jmb-triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue, unless what is published is a spec: see the next section.

## When `/jmb-to-spec` publishes a spec

The spec goes to the file of *Path* in § Spec of `docs/agents/flow.md`. The flow corrects it in the same PR as the code that departs from it, and `jmb-review-pr` reads it in the branch's version: both things ask for it to travel with the code.

- **No issue and no label.** The spec is not a ticket, and with *Label* of § Tickets it would enter the frontier of `jmb-implement-frontier`.
- **With the section of *Analogies*** of § Spec, even if it is empty: that is where what a branch resolves by analogy with something already decided will go.
- **If the file already has a spec**, ask before writing whether the new one extends it or replaces it.
- **It reaches `main` through a PR of its own**, which `/jmb-to-spec` opens as soon as it writes the spec.
- `/jmb-to-tickets` receives it by its path, only once it is on `main`, and the tickets cite its sections in their `Spec:` line.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.

## Wayfinding operations

Used by `/jmb-wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (`gh api` on the sub-issues endpoint). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Post a draft resolution**: `gh issue comment <n> --body-file <file>`, which prints the comment's URL; its `<comment-id>` is the number after `#issuecomment-`.
- **Find a draft resolution**: `gh api --paginate repos/<owner>/<repo>/issues/<n>/comments --jq '.[] | select(.body | startswith("> **Draft resolution**:")) | "\(.id) \(.html_url)"'` prints the `<comment-id>` and the URL of the ticket's draft resolution, and nothing if it has none.
- **Edit a draft resolution**: reread it with `gh api repos/<owner>/<repo>/issues/comments/<comment-id> --jq .body`, then `gh api --method PATCH repos/<owner>/<repo>/issues/comments/<comment-id> -F body=@<file>`, to a new version or to its final text.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, or, for a ticket with a draft resolution, the edit of the draft to its final text; then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.

<!-- jmb-setup:end -->
