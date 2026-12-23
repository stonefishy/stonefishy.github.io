---
title: AI-Assisted Development Guidelines
layout: sheet
area: AI
technologies: [AI, AI Agents, GitHub Copilot, Testing]
updated: 2026-12-20
flow: ['Resolve the rule', 'Bound the task', 'Inspect the diff', 'Verify behavior']
diagramSection: 1. Resolve the Rule Before You Prompt
description: Eight guidelines for working with coding assistants and agents, covering clear requirements, bounded tasks, context, failing tests, data access, diff review and independent verification.
---

AI-assisted development means using a coding assistant or agent to write, change or explain code while you stay responsible for the result. The assistant can produce a plausible patch in seconds. Whether that patch is right depends on what you asked for, what context you gave it and how you check its work. This guide covers how to frame a task, what to share, what to forbid and how to verify the output before it merges.

Our example is a bike-share app. A rider bought a day pass "valid through July 15". At 8:30 p.m. New York time on July 15, the app rejects it. It's already July 16 in UTC.

## 1. Resolve the Rule Before You Prompt

An assistant will happily pick an interpretation for you. If the business rule is ambiguous, you'll get a confident fix for the wrong rule.

Whose July 15 is it: the rider's phone, the server or the city? Suppose the operator confirms that passes end at midnight in the **city's** time zone, wherever the rider's phone is set.

✅ **Good:** settle the rule with the owner, then write it down in one sentence you can put in the prompt and the test.

❌ **Bad:** "Fix the early pass expiry." The assistant might use the phone's time zone, and its generated tests would pass too.

## 2. Bound the Task and Its Permissions

A narrow task produces a diff you can review. Tell the assistant which files it may change, which tools it may run and when it must stop and ask.

✅ **Good**

```text
Day passes are valid until midnight at the end of the expiry date
in the city's time zone (America/New_York for this city).
Only change pass_validity.py and test_pass_validity.py.
Use the injected clock and zoneinfo. Do not add dependencies.
If the city time zone isn't available to the caller, stop and report it.
Return a summary of the diff and the commands you actually ran.
```

❌ **Bad:** "Fix the pass expiry and clean up the pricing module while you're there."

The second prompt invites unrelated changes that hide the fix and widen what you must review. If your agent can run commands, require approval for anything that writes outside the workspace, installs packages or calls external services.

## 3. Supply Concrete Examples and Project Context

Exact inputs and expected outputs leave less room for interpretation than prose. Existing code shows the assistant your conventions.

✅ **Good:** give the function, its caller, one existing test as a style example and boundary cases: "For expiry 2026-07-15, `2026-07-16T03:59:59Z` is valid and `2026-07-16T04:00:00Z` is not."

❌ **Bad:** pasting the whole repository, or nothing but the error message.

GitHub's [Copilot best practices](https://docs.github.com/en/copilot/get-started/best-practices) make the same recommendation: open the relevant files and give specific examples.

## 4. Reproduce the Failure With a Test First

A failing test turns "it seems fixed" into evidence. Write it before asking for the fix, or ask the assistant to write it first and confirm that it fails.

✅ **Good**

```python
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest


def pass_is_valid(expires_on, city_tz, now):
    end = datetime.combine(expires_on + timedelta(days=1), time.min, tzinfo=ZoneInfo(city_tz))
    return now < end


@pytest.mark.parametrize("expires_on, now, expected", [
    (date(2026, 7, 15), "2026-07-16T03:59:59+00:00", True),
    (date(2026, 7, 15), "2026-07-16T04:00:00+00:00", False),
    (date(2026, 1, 15), "2026-01-16T04:59:59+00:00", True),
    (date(2026, 1, 15), "2026-01-16T05:00:00+00:00", False),
    (date(2026, 3, 8), "2026-03-09T03:59:59+00:00", True),
    (date(2026, 3, 8), "2026-03-09T04:00:00+00:00", False),
])
def test_pass_ends_at_midnight_in_city(expires_on, now, expected):
    assert pass_is_valid(expires_on, "America/New_York", datetime.fromisoformat(now)) is expected
```

Run it with `pytest` on Python 3.9 or later. On Windows, install the `tzdata` package so `zoneinfo` can find the time zone. The function here is the corrected version. With the old comparison of the UTC date against the expiry date, every case that expects `True` fails.

❌ **Bad:** accepting a patch whose only tests were generated alongside it and were never seen failing.

## 5. Share Only the Data and Access the Task Needs

Anything in the prompt or workspace can leave your machine, depending on the tool and its configuration. Use synthetic data and the least access that works.

✅ **Good:** a made-up rider ID and pass, an approved assistant, read access to the one service and no production credentials in the workspace.

❌ **Bad:** pasting a real rider's account export or an `.env` file with live keys into the chat.

Check your organization's policy on which assistants may see which code. GitHub's [responsible use](https://docs.github.com/en/copilot/responsible-use) pages describe the limitations to keep in mind.

## 6. Review the Whole Diff as Your Own Code

You'll be the one maintaining it, so review it as strictly as a colleague's pull request. Look beyond the function you asked about.

✅ **Good:** read every changed file, including tests, lockfiles and configuration, and ask "why did this change?" for each one.

❌ **Bad:** skimming the summary. Watch for weakened assertions, deleted test cases, new dependencies, broadened exception handling and changes outside the allowed files.

If a test was edited to expect the new behavior instead of the code being fixed, send the patch back. The [Code Review Checklist](/handbook/best-practices/code-review-checklist/) applies unchanged.

## 7. Verify With Cases the Assistant Didn't See

A patch can be tuned to the examples in the prompt. Test it against cases you held back.

✅ **Good:** after the July fix passes, try January. New York is UTC−4 in July and UTC−5 in January, so "add four hours" only works in summer. Then try the day daylight saving time starts, as in the March 8, 2026 case above.

❌ **Bad:** checking only the example from the prompt, on a laptop that's set to New York time.

Run the tests in CI or with `TZ=UTC` locally, so the machine's time zone can't hide the bug.

## 8. Report What Was Run and What Wasn't

The record of a change should say what was verified, not what was assumed. That matters more when part of the work was generated.

✅ **Good:** "Ran `pytest tests/test_pass_validity.py` (6 passed) and the pass purchase tests. Did not test the Android widget, which has its own expiry check."

❌ **Bad:** "All tests pass" when only the new file was run, or an agent's claim that it ran tests with no output to show for it.

Follow your team's policy on noting AI assistance in commits or pull requests. For prompts that run inside your product rather than in your editor, see [Prompt Engineering Patterns](/handbook/best-practices/prompt-engineering-patterns/).

[GitHub Copilot best practices](https://docs.github.com/en/copilot/get-started/best-practices) · [GitHub Copilot responsible use](https://docs.github.com/en/copilot/responsible-use) · [Python zoneinfo](https://docs.python.org/3/library/zoneinfo.html)

## Checklist

- Resolve ambiguous business rules with their owner before prompting.
- State the allowed files, tools and actions that need approval.
- Provide exact inputs, expected outputs and an existing test as context.
- Confirm a regression test fails before the fix and passes after it.
- Use synthetic data and keep credentials out of the workspace.
- Review the full diff, including tests, lockfiles and configuration.
- Test held-back cases such as other seasons, time zones and boundaries.
- Report the commands actually run and any checks you skipped.
