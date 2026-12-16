---
title: How OpenAI Skydive Controls Your Mac in Real Time
date: 2026-12-15 14:23:22
categories: AI
tags: [AI, OpenAI]
---

You open a test report in your browser and see three failed tests. As you copy the error messages into a bug report, you notice that two of the tests passed on retry. How many tests should you include in the bug report?

OpenAI introduced [Skydive](https://openai.com/index/meet-skydive/) on **December 14, 2026**. With Skydive, you can ask ChatGPT to go through the report on your Mac. While it's copying the errors, you can say or type, "Skip the ones that passed on retry."

In this blog, we'll use these three test cases to see how you can guide Skydive as it works and how it keeps track of what's happening on your screen.

<!--more-->

Let's take a look at [OpenAI's Skydive demo on Vimeo](https://player.vimeo.com/video/1255049710?h=7dc4f241f3). Notice that Skydive starts working before the user finishes speaking.

<iframe title="OpenAI Skydive demo" src="https://player.vimeo.com/video/1255049710?h=7dc4f241f3" style="display:block;width:100%;aspect-ratio:16/9;border:0" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>

## Which Operating Systems Does Skydive Support?

As of December 16, 2026, you'll need the **ChatGPT desktop app for macOS 26 or later** to use Skydive. You can ask it to work with a report in your browser, but you can't start it from the web version of ChatGPT.

OpenAI plans to support Windows but hasn't announced a release date yet. Skydive isn't available on Linux, iOS or Android either.

If you're using a Mac and can't find Skydive in the sidebar, check your plan first. According to the [OpenAI Help Center](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), you can use Skydive with the following plans:

- **Pro 100, 200 and 500** outside the European Economic Area, the United Kingdom and Switzerland.
- **ChatGPT Business Premium seats** wherever ChatGPT is available, including those regions.

ChatGPT Plus and Business Standard seats don't include Skydive. If your plan includes it, update the ChatGPT app and reopen it. You'll find **Skydive** next to your profile at the bottom of the sidebar.

## Preparing a Bug Report with Skydive

The first time you open Skydive, macOS will ask you to allow **Screen Recording**. This lets Skydive see your desktop. To let it click and type for you, you'll need to grant a separate permission under **Accessibility** or **Device Control and Data Access**.

If you prefer typing, you can skip the microphone setup. Once you've finished the setup, you can open Skydive with `Control + Space`, the default keyboard shortcut.

Let's go back to our test report. Open a sample report in your browser and create a blank note on your Mac. If you're using this reporting tool for the first time, you may not know where to find the results of each retry. Try the following prompt:

```text
Show me where to check the final result of each test.
Point to the retry information without clicking anything.
```

Here we just want Skydive to show us where to click. It can draw a circle around the control on a layer above the application. The next time you open the report, you'll know where to look.

Now let's ask Skydive to copy the error messages for us:

```text
Open the failed tests in this report. Copy each test name and
its last error into the blank note. Don't submit or share anything.
```

Let's say Skydive opens the `login` test. You see a red cross next to the first attempt and a green check mark next to the second one. You don't have to wait for Skydive to finish copying all the errors. You can tell it right away:

```text
Keep only tests whose final attempt failed.
Remove any recovered tests you already copied into the note.
```

{% image /assets/images/skydive/interaction.svg, width=760px, alt="Skydive follows a correction while reading a test report and keeps only the final failure in a local note" %}

The diagram illustrates how the conversation might go. Let's check what we should see in the note for the following three test cases:

| Test | First attempt | Retry | Include in the note? |
| --- | --- | --- | --- |
| `login` | Failed | Passed | No |
| `checkout` | Failed | Failed | Yes |
| `search` | Failed | Passed | No |

All three tests failed the first time. If you check the **last attempt** of each test, you'll see that only `checkout` failed again. So the note should contain just `checkout` and its last error.

Why did we add the second line to the prompt? By the time you notice that `login` passed on retry, Skydive may have already copied its error message. We want it to remove `login` from the note and skip `search` later on.

## How Skydive Works

When you click `login`, how long does it take to display the retry history? The details panel may open right away, but if you take a screenshot at that moment, all you'll see is a loading indicator.

With [OpenAI's earlier computer use implementation](https://openai.com/index/meet-skydive/#how-we-built-this), the model would request a screenshot, locate `login` and click it. It would then request another screenshot to check the result. If the page was still loading, the model would have to request yet another screenshot to see the retry history.

How does Skydive handle the same situation?

- **Screen:** The ChatGPT app streams live video of your entire desktop to the model. Even while Skydive is clicking, the model keeps receiving video frames. It can see the loading indicator disappear and the test results show up without asking for another screenshot.
- **Voice:** As you speak, the model receives a stream of audio tokens, small units that represent sound. That's why Skydive can get started while you're still describing the task. You can switch to typing at any time during the same session.
- **Mouse and keyboard:** Skydive can move its pointer, click and type for you, or simply point out where to click using the overlay. When it types an error message into your note, the model can see the updated note in the video stream.

OpenAI also optimized the inference software that processes the video and audio and rebuilt the software that connects the model to your Mac. In our example, Skydive saves the time it would take to request another screenshot. It still has to wait for the test server to return the results, just as you do.

## Using Skydive in Your Daily Work

With only three tests, it's easy to go through the results yourself. What if you have another hundred to check? As soon as you see that `login` passed on retry, you can ask Skydive to change the way it selects the tests. If you're still getting familiar with the reporting tool, you can ask Skydive to show you where to click first and then let it do the rest.

How much faster is Skydive? [OpenAI shared two sets of results](https://openai.com/index/meet-skydive/#a-new-era-of-computing) when it introduced Skydive:

- **Time to click:** Once something new appeared on the screen, how quickly could the model respond with a click? OpenAI reported a 17x speedup on Default and 26x on Fastest compared with the existing ChatGPT computer use feature running GPT-6.1 Terra on the Fast tier.
- **Time to finish a task:** On the OSWorld 2.1 desktop benchmark, Skydive took about **2 minutes per task instead of 11 minutes**, with similar accuracy.

Neither benchmark measured how long it takes to prepare our bug report. A faster click won't help much if you spend most of the time waiting for the report to load.

For a one-time investigation, you can use the browser to figure out which results you need without writing a parser. If you need the same report after every build, use the test runner's structured output in your continuous integration pipeline instead.

## Before You Share Your Desktop

Does the error message in your test report contain customer data? Keep in mind that Skydive can see your entire desktop. Close any windows you don't need and hide sensitive notifications before you start.

OpenAI says it doesn't store screen images, video or microphone audio from Skydive. However, if a safety check flags a concern, OpenAI may keep a transcript, a text summary of what was on the screen and a record of the actions Skydive took.

When you're done, click **Stop** to end the task. Moving your mouse may pause Skydive, but it can start working again when you stop moving it. Clicking `X` only minimizes Skydive, and listening in the background still counts toward your usage. The [Mac guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) shows you how to mute the microphone or quit Skydive from the Dock.

For your first try, keep the draft on your Mac and check that only `checkout` and its last error appear in the note. If you decide to automate the report later, you can put the same rule in code and use the three rows above as a regression test.
