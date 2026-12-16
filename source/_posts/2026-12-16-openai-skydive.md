---
title: How OpenAI Skydive Controls Your Mac in Real Time
date: 2026-12-16 14:23:22
categories: AI
tags: [AI, OpenAI]
---

Your browser test report shows three failures. You start copying them into a bug report, then notice that two of them passed on retry. Wouldn't it be handy to say, "Skip the retries that passed," while ChatGPT is still going through the results?

OpenAI [introduced Skydive](https://openai.com/index/meet-skydive/) on **December 14, 2026**. It lets you type or speak instructions, watch ChatGPT operate your Mac and change the instructions as you go. Let's use a test report to see how that interaction works and why the way Skydive reads the screen makes a difference.

<!--more-->

In [OpenAI's Skydive demo on Vimeo](https://player.vimeo.com/video/1255049710?h=7dc4f241f3), watch how Skydive starts working while the user is still speaking.

<iframe title="OpenAI Skydive demo" src="https://player.vimeo.com/video/1255049710?h=7dc4f241f3" style="display:block;width:100%;aspect-ratio:16/9;border:0" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>

## Which operating systems does Skydive support?

As of December 16, 2026, Skydive is available **only in the ChatGPT desktop app for macOS 26 or later**. OpenAI says Windows support is planned but hasn't announced a release date. There is no Skydive client for Linux, iOS or Android, and you can't start it from ChatGPT in a browser.

If you are on a Mac but don't see Skydive, check your plan before troubleshooting permissions. According to the [OpenAI Help Center](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), the rollout covers:

- **Pro 100, 200 and 500** outside the European Economic Area, the United Kingdom and Switzerland.
- **ChatGPT Business Premium seats** wherever ChatGPT is available, including those regions.

Plus and Business Standard seats don't include Skydive. If you're eligible, update and reopen the Mac app, then select **Skydive** next to your profile at the bottom of the sidebar.

## From a failed test to a draft bug report

During setup, macOS asks for **Screen Recording** so Skydive can see the desktop. To let it click and type, follow the separate prompt for **Accessibility** or **Device Control and Data Access**. Microphone access is optional. After setup, the default shortcut is `Control + Space`.

For a first try, open a sample test report in your browser and a blank local note. Start with a request that leaves the mouse in your hands:

```text
Show me where to check the final result of each test.
Point to the retry information without clicking anything.
```

Skydive can draw on an overlay above the app. This is handy when you want to learn where a control is so you can use it yourself next time. Once you've found the retry history, ask Skydive to do the copying:

```text
Open the failed tests in this report. Copy each test name and
its last error into the blank note. Don't submit or share anything.
```

Suppose the first test opens and you see a green check mark on its second attempt. You can change the selection rule right there:

```text
Keep only tests whose final attempt failed.
Remove any recovered tests you already copied into the note.
```

{% image /assets/images/skydive/interaction.svg, width=760px, alt="Skydive follows a correction while reading a test report and keeps only the final failure in a local note" %}

The diagram shows an illustrative session. To check the result, compare the note with the **last attempt** of each test, not the number of red rows in the report. For the three tests below, the note should contain only `checkout` and its last error.

| Test | First attempt | Retry | Include in the note? |
| --- | --- | --- | --- |
| `login` | Failed | Passed | No |
| `checkout` | Failed | Failed | Yes |
| `search` | Failed | Passed | No |

The second sentence in the correction matters. A new instruction can change what Skydive does next, but you may also need to tell it what to do with work it has already finished.

## How does Skydive react while it is working?

Think about what happens after you click a test name. The details panel opens, a loading indicator appears and the retry history arrives a little later. A screenshot taken just after the click might contain nothing but the loading indicator.

In [OpenAI's earlier computer use implementation](https://openai.com/index/meet-skydive/#how-we-built-this), the model requested a screenshot, inspected it, performed an action and requested another screenshot to see the result. In our example, it would need another look to find out whether the retry history had loaded.

Skydive changes how information travels between the Mac and the model:

- **Screen to model:** The desktop app streams live video of the entire desktop. The model continues receiving frames while an action is running, so it can see the loading indicator disappear without requesting another screenshot.
- **Voice to model:** When you speak, the model receives a stream of audio tokens, small units representing the sound. It can start the first step before you finish describing the task. You can also switch to typing in the same session.
- **Model to desktop:** Skydive can move its pointer, click and type, or use the overlay to point something out. The resulting screen changes feed back into the video stream.

OpenAI also optimized the inference software that processes these inputs and rebuilt the software connecting the model to the desktop. Streaming removes the wait for a separate screenshot request. It can't make the test server return results any sooner.

## What changes for developers?

**You can correct a decision while it is still cheap to change.** In this example, seeing the first recovered test tells you the original filter was too broad. You can refine it before Skydive copies another hundred entries. If you're learning an unfamiliar reporting tool, you can switch between asking where to click and asking Skydive to click for you.

How much time does that save? [OpenAI's launch benchmarks](https://openai.com/index/meet-skydive/#a-new-era-of-computing) measure two different things. In a test of how quickly the model could click in response to new visual information, OpenAI reported a 17x speedup on Default and 26x on Fastest over existing ChatGPT computer use with GPT-6.1 Terra on the Fast tier. On the OSWorld 2.1 desktop benchmark, **whole tasks took about 2 minutes instead of 11**, with similar accuracy. Neither result measures the test report example above.

For a one-off investigation, working directly in the browser saves you from writing a parser before you know which results you need. For every build in a continuous integration pipeline, use the test runner's structured output instead. You can put the final-attempt rule in code and use the three rows above as a regression test.

## Before you share your desktop

Close unrelated windows and hide sensitive notifications first. OpenAI says it doesn't retain screen images, video or microphone audio from Skydive. If a safety check flags a concern, it may retain a transcript, a text summary of the screen and a record of actions. That distinction matters when a test failure contains customer data.

Use **Stop** to end the task. Moving the mouse can pause Skydive, but it may resume when you let go. The `X` only minimizes it, and background listening still counts toward usage. The [Mac guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) explains how to mute the microphone or quit from the Dock.

For a first session, keep the result local and easy to check. Once you can describe exactly which failures belong in the note, you've also got a useful starting point for automating the report in your build.
