---
title: Code Review Checklist
layout: sheet
area: Programming
technologies: [Git, Testing, Code Review]
updated: 2026-12-25
flow: ['Read the intent', 'Trace a failure', 'Check the tests', 'Label each comment']
diagramSection: 1. Start With the Intent
description: Ten review habits that catch real defects, from reading the intent and tracing failure paths to checking tests, security, dependencies, generated code, rollout safety and comment severity.
---

A code review is a second developer checking that a change does what it claims, doesn't break anything else and leaves the code easier to work with. Style matters less than behavior: a linter can catch formatting, but it can't tell you that two requests can race. This guide covers what to look at in a pull request and how to write feedback the author can act on.

We'll use one pull request throughout, titled "Prevent duplicate invitations". It's for a team workspace app where administrators invite colleagues by email.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Start with the intent | Read the description and issue before the diff. | You can't judge correctness without knowing the goal. |
| 2. Keep changes small | Ask for a split when a pull request is too big. | Large diffs get skimmed. |
| 3. Trace a failure path | Follow a race, timeout or retry through every side effect. | Tests usually cover only the happy path. |
| 4. Enforce invariants where they can't be bypassed | Database constraints for must-hold rules. | Application checks can be raced or skipped. |
| 5. Require a test that fails without the change | Run the new test against the old code. | Otherwise it doesn't prove the fix. |
| 6. Check security and data exposure | Authorization, trusted input, logged data. | Each endpoint change can drop a check or leak data. |
| 7. Question new dependencies and build changes | Justify packages; read lockfile and CI diffs. | Supply chain attacks arrive through dependencies. |
| 8. Hold generated code to the same standard | Author explains it; no weakened tests. | Fluent code is easy to skim and can be wrong. |
| 9. Check compatibility during deployment | Old and new versions run side by side. | Migrations and messages must work for both. |
| 10. Write specific comments and label severity | Point to the line, explain the consequence, mark blocking. | Authors need to know what must change. |

## 1. Start With the Intent

You can't judge whether a change is correct until you know what it's supposed to do. Read the description and the linked issue before the diff, then look for changes that fall outside that scope.

✅ **Good**

```text
Why: Admins can send the same colleague two invitations.
What: Reject a second active invitation per workspace and email.
How to test: Invite someone twice; the second attempt shows
"Already invited". Revoke, then invite again; it succeeds.
```

❌ **Bad:** "Fix invites" with no description, plus an unrelated change to the billing page in the same pull request.

If the description is missing, ask for it before you review the code.

## 2. Keep Changes Small Enough to Review

You can hold a 200-line change in your head. A 2,000-line change gets skimmed. Google's guide on [small changes](https://google.github.io/eng-practices/review/developer/small-cls.html) makes the same point: small changes are reviewed more quickly and more thoroughly.

✅ **Good:** the database constraint, the API change and a rename of `InviteService` arrive as three pull requests.

❌ **Bad:** all three in one pull request, with the rename touching 60 files and hiding the five lines that matter.

As a reviewer, it's fine to ask for a split. Suggest where to cut.

## 3. Trace a Failure Path, Not Just the Happy Path

Most tests cover the path the author had in mind. Pick one failure and follow it through every side effect: concurrent requests, a timeout, a retry or a missing permission.

Let's say the patch calls `findActiveInvite()` before sending the email. Now open two browsers as two administrators and invite the same colleague at the same moment:

| Step | Administrator A | Administrator B |
| --- | --- | --- |
| 1 | Finds no active invitation | |
| 2 | | Finds no active invitation |
| 3 | Sends the email, saves the invitation | |
| 4 | | Sends the email, saves another invitation |

✅ **Good:** "Both admins can pass this lookup before either saves."

❌ **Bad:** "Clicked Send twice locally, got 'Already invited'. LGTM."

## 4. Enforce Invariants Where They Can't Be Bypassed

A check in application code can be raced or skipped by another code path. If a rule must always hold, ask for it in the database. In PostgreSQL, a partial unique index only counts invitations that haven't been revoked:

✅ **Good**

```sql
CREATE UNIQUE INDEX invitation_one_active
  ON invitation (workspace_id, lower(email))
  WHERE revoked_at IS NULL;
```

Now the second insert fails however close together the clicks are, and a revoked invitation doesn't block a new one. Would the index alone fix it? Not quite: the colleague already has two emails. Save the invitation and a notification record in the same transaction, and let a worker send the email afterwards. Only the request that created the invitation queues one.

❌ **Bad:** relying on `findActiveInvite()` alone, or sending the email before the insert succeeds.

## 5. Require a Test That Fails Without the Change

A regression test proves the bug existed and stays fixed. If the test passes on the old code too, it doesn't test the fix.

✅ **Good:** a test that holds both requests at a barrier until both have checked for an invitation, then lets them continue. It asserts one success, one "Already invited" response, one active row and one queued notification. A second case sends the same email to a different workspace and expects both to succeed.

❌ **Bad:** two sequential calls in a test, which pass with or without the fix.

Ask the author to run the new test against the old code, or check it yourself.

## 6. Check Security and Data Exposure

Every change to an endpoint is a chance to lose an authorization check or leak data. Look at who can call the code, what input it trusts and what it writes to logs.

✅ **Good:** the handler checks that the caller administers the workspace in the URL, and the log line records the invitation ID.

❌ **Bad**

```text
log.info("Invite sent to " + email + " with token " + inviteToken)
```

That line puts a working sign-up link in your logs. Also check SQL built from strings and secrets committed in configuration. The [Security cheat sheet](/handbook/cheat-sheets/security/) lists the common attacks to look for.

## 7. Question New Dependencies and Build Changes

Every new package runs with your application's permissions, and so does everything it depends on. Software supply chain failures are now third on the [OWASP Top 10:2025](https://owasp.org/Top10/2025/). Treat changes to manifests, lockfiles and CI workflows as code that needs review, not as noise.

Suppose the pull request adds a package to normalize email addresses before the uniqueness check.

✅ **Good:** "Why do we need this package? `lower(email)` in the index already covers our case." If it stays, check that the name is spelled exactly as intended, that it's maintained, that its licence is acceptable, and that the lockfile diff only adds what you expect. CI actions are pinned to a full commit SHA.

❌ **Bad:** approving a 3,000-line lockfile diff unread, or a workflow change from `actions/checkout@v4` to an unknown fork.

A package one letter away from a popular one is a classic typosquatting attack.

## 8. Hold Generated Code to the Same Standard

Code written with an assistant looks finished and reads fluently, which makes it easy to skim. It can call APIs that don't exist, swallow errors, or pass because a test was adjusted to match the bug.

✅ **Good:** ask the author to explain any part they didn't write by hand and point to the test that proves it. Check that existing tests weren't weakened, and that imported functions and packages really exist in the versions you use.

❌ **Bad:** "Copilot wrote it and CI is green." Green only means the tests that exist passed.

Whether a person or a tool wrote the code, the author is responsible for it. The [AI-Assisted Development and Prompting Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/) cover the author's side.

## 9. Check Compatibility During Deployment

During a rolling deployment, old and new versions run side by side. A database migration runs before or alongside the new code. Ask what happens in between.

✅ **Good:** the unique index is created first with `CREATE UNIQUE INDEX CONCURRENTLY`, after a query confirms there are no existing duplicates. The old mail worker ignores the new notification table until it's upgraded.

❌ **Bad:** a migration that fails on existing duplicate rows halfway through the deployment, or a new message field that the old worker rejects.

## 10. Write Specific Comments and Label Their Severity

"This looks racy" leaves the author guessing. Point to the line, explain the consequence and suggest a direction. Mark which comments block approval and which are optional, as Google's [review comments guide](https://google.github.io/eng-practices/review/reviewer/comments.html) recommends with prefixes such as `Nit:`.

✅ **Good**

> **Blocking:** both administrators can pass this lookup before either saves the invitation, so the colleague gets two emails. Could we add a partial unique index and queue the email in the same transaction? A test with two overlapping requests would catch it.
>
> **Nit:** `inv` → `invitation` would read better here.

❌ **Bad:** "This looks racy." or ten naming comments and one buried security issue, all phrased the same way.

When the fix comes back, recheck the final revision, not just the lines you commented on, and resolve your threads. For the database side of this example, see [Database Design Principles](/handbook/best-practices/database-design-principles/).

[Google: What to look for in a code review](https://google.github.io/eng-practices/review/reviewer/looking-for.html) · [Google: Small CLs](https://google.github.io/eng-practices/review/developer/small-cls.html) · [GitHub pull request reviews](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews) · [PostgreSQL partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)

## Checklist

- Read the description and issue before the diff, and flag out-of-scope changes.
- Ask for a split when a pull request is too large to review carefully.
- Trace at least one failure path through every side effect.
- Enforce must-hold rules with database constraints, not only lookups.
- Confirm the regression test fails without the change.
- Check authorization, trusted input and logged data.
- Justify every new dependency and review lockfile and CI workflow changes.
- Ask the author to explain generated code and confirm no tests were weakened.
- Ask how old and new versions behave together during deployment.
- Label each comment as blocking or optional and explain the consequence.
- Recheck the final revision before approving.
