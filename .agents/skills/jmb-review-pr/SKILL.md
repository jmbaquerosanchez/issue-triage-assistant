---
name: jmb-review-pr
description: "Review a ticket's PR along two axes and post the report as a comment on it. Use when asked to review a PR, by its number or by its ticket's."
disable-model-invocation: true
---

# jmb-review-pr `<n>`

Review the PR of ticket `<n>` along the two axes of `jmb-code-review` (Standards and Spec) and leave the report as a comment on the PR. It is **the flow's only review**, sequential and parallel alike, and the human launches it after the ready.

Orchestrate from any checkout, and **the working tree stays as it is**: everything is read from `origin/<branch>`. That is why the ticket's worktree is not needed, which may also be half done if a fixer lives in it.

What is specific to the project comes from `docs/agents/flow.md`: each § is one of its headings, and each *italic* is the label of one of its fields. If the project does not have it, stop and ask for `jmb-setup` to be run.

## Steps

1. **The PR.** GitHub shares the number space, so `<n>` works as a PR and as a ticket: `gh pr view <n>` succeeds → that PR; it fails → the open PR whose branch starts with `<n>-` (`gh pr list --state open --json number,headRefName,isDraft`). Without a PR, stop and say so. With a `Closes #<t>` in its body, look at that ticket's labels (`gh issue view <t> --json labels`): with `wayfinder:map`, the ticket is a map and the PR is a **spec PR**, the one `jmb-to-spec` opens to land a spec. Done when you have the PR number, the branch, the ticket of the `Closes #<t>` in its body, if it has one, and whether the PR is a spec PR.
2. **Guards.** In draft: stop, "come back when it is ready". CI pending or red (`gh pr checks`): stop. Reviewing a branch that is still going to change is wasted quota; the human decides whether to wait for green or take it out of draft. Done when the PR is ready and green.
3. **The fixed point.** `git fetch origin`, and from there:

   ```bash
   git merge-base origin/main origin/<branch>      # the fixed point
   git diff origin/main...origin/<branch>          # the diff (three dots: against the merge-base)
   git log origin/main..origin/<branch> --oneline  # the commits
   ```

   A ref that does not resolve or an empty diff stops here, not inside the two subagents. Done when you have the merge-base, the head (`git rev-parse origin/<branch>`) and the list of commits.
4. **The axes.** Read [../jmb-code-review/SKILL.md](../jmb-code-review/SKILL.md) (installed with the kit: it is read, not edited or copied) and paste into each prompt what belongs to it, since the subagent has no other way to see it: Fowler's smell baseline and the Standards brief in one, the Spec brief in the other, each with its 400-word cap. Two `general-purpose` subagents in parallel, `model: "sonnet"`, and in both prompts:
   - The three commands of step 3, literal, and the rule that goes with them: **every file is read in the branch's version** (`git show origin/<branch>:<path>`, `git grep -n <pattern> origin/<branch> -- <path>`). The working tree is another commit, and reading it would give `main`'s spec.
   - The report in the tracker's language per the "Languages" table of AGENTS.md, with references as `path:line` in backticks; the kit's briefs are in English.
   - **Standards**, its sources: `AGENTS.md`, the glossary and the ADRs (where they live, in `docs/agents/domain.md`) **in the branch's version** (a PR can change them), the PR's title and body (`gh pr view <pr> --json title,body`) and the commit messages: conventional commit, `Closes #<t>` in the PR body, in the tracker's language, without attribution. And, next to the kit's brief, its mark: each finding starts with `**hard**` or `**judgement call**`, literal and in English whatever the report's language, since it is protocol syntax like `Closes #N`. A baseline smell is always a judgement call; a breach of a documented standard is hard, unless the standard leaves room for interpretation.
   - **Spec**, its source: the ticket with its comments (`gh issue view <t> --comments`) and the spec sections (*Path* of § Spec) that its `Spec:` line cites, read from the branch. Without a ticket, the spec is the PR body. And three rules that the kit's brief does not bring:
     1. **The spec follows reasoned code**: the code is compared with the spec **of the branch**, not with `main`'s; each hunk of the spec carries its why in a commit message or in the PR body, and one that does not is a finding.
     2. What the branch resolves **by analogy** goes to *Analogies* of § Spec, not to `AGENTS.md`.
     3. An edit to the spec **is checked against the sections that cite it**.

     On a **spec PR**, the source is instead the map's resolutions, as step 2 of [Reading a map](../jmb-to-spec/SKILL.md#reading-a-map) in `jmb-to-spec` reads them: paste that step into the prompt, with the map's number. The kit's brief stays as it is, and its three items read as resolutions missing from the spec, spec decisions that no resolution backs, and resolutions the spec misrepresents. Rule 1 reads as: the why of each hunk of the spec is the resolution it comes from. Rule 3 still applies when the spec replaces sections already on `main`.

   Done when both axes have returned their report.
5. **Fact check and comment.** Before posting, check every finding of both reports against the code yourself, as a second reader with the whole diff and both reports in view. Each check that fails gives the finding a note, with its label:
   - `false`: a fact it cites is not what the branch has (`git show origin/<branch>:<path>`);
   - `before the branch`: what it credits to the branch was already there at the merge-base (`git show <merge-base>:<path>`);
   - `no defect`: its own text concludes that there is no defect;
   - `unmarked`: on Standards, it does not start with its mark; the note says which mark fits.

   The comment carries the two reports under `## Standards` and `## Spec` as they are, without editing them or mixing or reordering findings between axes (the separation is what keeps one axis from covering up the other). Then the kit's summary line, which leaves out of its count only the `no defect` findings, and says how many it left out on each axis: a `false` one still counts until the fixer has checked it. After it, always, the `## Fact check` block with the notes, or with the line that says none was needed, so that it shows the check ran. The block is input for the fixer, not a verdict, and carries no findings of your own. The first line and the exact format are in [protocol.md](protocol.md). Post it with `gh pr comment <pr> --body-file` and show the report in the terminal too. Done when every finding of both reports has been checked in the four ways and the comment, with its fact check, is on the PR.

## Limits

- **No state between reviews.** Relaunched on a PR already reviewed and fixed, it reviews the whole PR against the same merge-base and without passing the earlier comments to the axes: what was fixed disappears by itself, what was not reappears, and the earlier context would bias the reviewer toward confirming what it already saw. The human compares the two comments.
- The fixes belong to `jmb-implement-ticket <n>`, which recognizes this comment and makes them on the branch. You fix nothing, push nothing and merge nothing.
