---
title: 'Statsig: Feature Flags, Experiments and Analytics in One Platform'
date: 2026-05-19 10:00:00
categories: Tools
tags: [Statsig, Feature Flags, A/B Testing, JavaScript, React]
---

Let's say your team has rebuilt the checkout page. The old one has three steps; the new one fits on a single page. It looks better in the design review, but two questions are left. How do you release it without betting every order on the first deploy? And after it's live, how do you know it actually sold more?

[Statsig](https://statsig.com/) answers both questions in one place. It's a product development platform that combines feature flags, A/B testing and product analytics. You ship the new checkout behind a flag, turn it on for a few users at a time, run it as an experiment, and read the effect on purchases in the same console.

In this blog, we'll take a look at what Statsig is, its main features, when it's worth using, and how to integrate it into a React frontend and a Node.js backend using the checkout page as our running example.

<!--more-->

## What is Statsig?

Statsig was founded in 2021 by Vijaye Raji, who previously spent a decade leading engineering at Facebook (Meta), with the goal of giving other teams the kind of experimentation tooling large tech companies build internally. [OpenAI acquired Statsig](https://openai.com/index/vijaye-raji-to-become-cto-of-applications-with-acquisition-of-statsig/) in September 2025, and in May 2026 [Statsig joined Amplitude](https://www.statsig.com/blog/statsig-amplitude-phase-1). The platform and SDKs keep running as Statsig.

The core idea is simple: the code that decides **what a user sees** and the data that shows **what the user did** should share the same user identity. When they do, every release can be measured.

{% image /assets/images/statsig/statsig-platform.svg, width=960px, alt="Statsig platform overview: an app uses the SDK to ask for gates, configs and experiments and to log events; release tools, analytics tools and data storage options" %}

Let's walk through the diagram:

1. Your app calls the Statsig SDK with a user, for example `checkGate(user, 'new_one_page_checkout')`.
2. The release tools in the top row (gates, configs, experiments) decide what this particular user gets.
3. Your app also calls `logEvent()` for things you care about, such as `purchase`.
4. The analytics tools in the middle row turn those events into experiment results, funnels and session recordings.
5. The bottom row is about where the data lives. With **Statsig Cloud**, Statsig stores the events for you. With [Warehouse Native](https://docs.statsig.com/statsig-warehouse-native/introduction), the analysis runs on the data already in your own warehouse, such as Snowflake, BigQuery or Redshift.

## Main features

Statsig lists more than a handful of products on its homepage. Here are the ones you'll use most as a developer.

### Feature Gates

A [Feature Gate](https://docs.statsig.com/feature-flags/overview) is a boolean feature flag. For each user, it returns `true` or `false` based on rules you set in the console: a percentage of users, a country, an app version, an email domain, or a custom attribute you pass in.

One detail that's easy to miss: gates are always **off** by default. If Statsig can't be reached or the gate name is wrong, `checkGate` returns `false`, so your users get the old, safe code path.

### Dynamic Configs

Sometimes you need a value, not a yes/no. A [Dynamic Config](https://docs.statsig.com/dynamic-config/overview) returns a JSON object that can differ by targeting rule. For example, the free shipping threshold could be `50` in the US and `40` in Germany. You change the JSON in the console and the next request picks it up, with no deploy.

### Experiments and Layers

An [experiment](https://docs.statsig.com/experiments/overview) is a randomized A/B or A/B/n test. Statsig splits users into control and test groups, serves each group different parameters and reports the difference in your metrics with confidence intervals.

[Layers](https://docs.statsig.com/experiments/layers-overview) group experiments that touch the same parameters. If two teams both want to test the checkout button text, putting both experiments in one layer keeps them mutually exclusive, so a user is never in both.

### Pulse and product analytics

Pulse is the results view of an experiment. It shows each metric's change between groups and whether that change is statistically significant. Next to it, you'll find [Product Analytics](https://statsig.com/analytics) for funnels and retention charts, [Session Replay](https://statsig.com/session-replay) to watch what users actually did, and Web Analytics for traffic.

### More tools worth knowing

- **[Autotune](https://docs.statsig.com/autotune/overview)** is a multi-armed bandit. Instead of a fixed 50/50 split, it moves more traffic to the variant that's winning.
- **Holdouts** keep a small group of users away from all new features for a while, so you can measure the combined impact of a quarter's releases.
- **Parameter Stores** let you read a named parameter in code and decide later in the console whether it's backed by a static value, a gate or an experiment.
- **[Statsig MCP server](https://docs.statsig.com/integrations/mcp/overview)** lets AI coding tools such as Cursor or Claude Code read and manage your gates and experiments.

## When should you use Statsig?

This comes in handy when you're shipping changes that carry risk or that you want to measure. Typical cases include:

| Scenario | Statsig tool | Example |
| --- | --- | --- |
| Gradual rollout | Feature Gate | Release the new checkout to 5%, then 25%, then everyone. |
| Emergency off switch | Feature Gate | Turn off a payment provider that starts failing, without a hotfix. |
| Beta or internal testing | Gate with targeting rules | Show a feature only to `@company.com` emails or beta testers. |
| Remote configuration | Dynamic Config | Change the free shipping threshold or a banner text per country. |
| Measuring impact | Experiment + Pulse | Does the one-page checkout increase purchases? |
| Tuning AI features | Experiment or Autotune | Compare two prompts or models on user satisfaction. |
| Understanding behavior | Product Analytics, Session Replay | Find where users drop off in the checkout funnel. |

You may be wondering whether you need all of it. You don't. Many teams start with feature gates only, then add experiments once events are flowing. On the other hand, if you only need a couple of on/off switches and never plan to measure anything, an environment variable or a simpler flag service may be enough.

Here's what a gradual rollout of our checkout gate looks like:

{% image /assets/images/statsig/statsig-rollout.svg, width=960px, alt="Gradual rollout of a feature gate from internal users to 5, 25, 50 and 100 percent, with a kill switch that returns users to the old checkout" %}

Notice the red dashed arrow. At any step, if error rates rise, you switch the gate off in the console and users return to the old checkout without a redeploy. Because Statsig assigns users by hashing their `userID`, a user who saw the new checkout at 5% keeps seeing it at 25%. Nobody flips back and forth between versions.

## How the SDKs work

Before writing code, it helps to know that Statsig has two kinds of SDKs, and they evaluate rules differently.

{% image /assets/images/statsig/statsig-sdk-flow.svg, width=960px, alt="Client SDK fetches values evaluated for one user with a client key; server SDK downloads the full rule set with a secret key and evaluates locally; both send events to Statsig" %}

- **Client SDKs** (web, React, iOS, Android) use a client key that's safe to put in your frontend bundle. On initialization, the SDK sends the current user to Statsig and receives the values already evaluated for that user. After that, `checkGate` reads from the local cache.
- **Server SDKs** (Node.js, Python, Java, Go and more) use a server secret key. They download the full rule set, keep it in memory and refresh it in the background. Every check is evaluated locally, so it doesn't add a network call per request.

Both kinds of SDK batch up exposures (who saw what) and your custom events, and send them back to Statsig. That's what Pulse uses to compute results.

There's one rule to keep in mind: never put the **server secret key** in client code. It can read your whole rule set.

## Integrating Statsig: a checkout example

We'll build the example in four steps. The React app checks the gate and reads the experiment; the Node.js API reads the free shipping threshold from a Dynamic Config.

### 1. Create the project and keys

Sign up at [console.statsig.com](https://console.statsig.com/sign_up) and create a project. On the [API Keys](https://console.statsig.com/api_keys) page, copy two keys:

- a **Client API Key**, which starts with `client-`
- a **Server Secret Key**, which starts with `secret-`

Then create three entities in the console:

| Type | Name | Setting |
| --- | --- | --- |
| Feature Gate | `new_one_page_checkout` | Rule: pass 5% of users |
| Dynamic Config | `shipping_settings` | Default value `{ "free_shipping_threshold": 50 }` |
| Experiment | `one_page_checkout_test` | Parameter `layout`: `multi_step` for Control, `one_page` for Test |

### 2. Check a gate in React

Install the [JavaScript client SDK](https://docs.statsig.com/client/javascript-sdk) and its React bindings:

```bash
npm install @statsig/js-client @statsig/react-bindings
```

Initialize the client once at the top of your app. `useClientAsyncInit` creates the client and fetches the values for the user; `StatsigProvider` makes it available to the components below:

```tsx
import { StatsigProvider, useClientAsyncInit } from '@statsig/react-bindings';
import Checkout from './Checkout';

export default function App({ currentUser }) {
  const { client, isLoading } = useClientAsyncInit(
    import.meta.env.VITE_STATSIG_CLIENT_KEY,
    {
      userID: currentUser.id,
      email: currentUser.email,
      country: currentUser.country,
      custom: { plan: currentUser.plan },
    },
  );

  if (isLoading) {
    return <div>Loading...</div>;
  }

  return (
    <StatsigProvider client={client}>
      <Checkout />
    </StatsigProvider>
  );
}
```

The user object is what your targeting rules will see. If you want a rule like "only users on the `pro` plan", the attribute has to be passed here.

Now the checkout component can ask for the gate:

```tsx
import { useGateValue } from '@statsig/react-bindings';

export default function Checkout() {
  const useNewCheckout = useGateValue('new_one_page_checkout');

  return useNewCheckout ? <OnePageCheckout /> : <MultiStepCheckout />;
}
```

That's the whole change in your code. From now on, moving from 5% to 25% happens in the console. If the user changes after login, call `client.updateUserAsync({ userID: ... })` so the SDK fetches values for the new identity.

### 3. Read a Dynamic Config in Node.js

On the backend, we'll use the [Node Server SDK](https://docs.statsig.com/server-core/node-core), built on Statsig's Server Core:

```bash
npm install @statsig/statsig-node-core express
```

Here's a small Express API that calculates shipping:

```javascript
import express from 'express';
import { Statsig, StatsigUser } from '@statsig/statsig-node-core';

const statsig = new Statsig(process.env.STATSIG_SERVER_SECRET);
await statsig.initialize();

const app = express();
app.use(express.json());

app.post('/api/shipping', (req, res) => {
  const user = new StatsigUser({
    userID: req.body.userId,
    country: req.body.country,
  });

  const config = statsig.getDynamicConfig(user, 'shipping_settings');
  const threshold = config.getValue('free_shipping_threshold', 50);
  const shipping = req.body.subtotal >= threshold ? 0 : 5.99;

  res.json({ shipping, freeShippingThreshold: threshold });
});

const server = app.listen(3000);

process.on('SIGTERM', async () => {
  await statsig.shutdown();
  server.close();
});
```

Notice that `initialize()` is awaited once at startup, not inside the route. After that, `getDynamicConfig` is evaluated in memory, as we saw in the SDK diagram. The second argument of `getValue` is a fallback, used when the key is missing.

Remember the Germany example from earlier? Add a rule to `shipping_settings` for `country` equals `DE` with `{ "free_shipping_threshold": 40 }`. The next request from a German user gets `40`, and you didn't touch this code.

`shutdown()` flushes any queued events before the process exits, so you don't lose the last batch.

If you're using Next.js, there's one more setting to check: the Server Core SDK ships native binaries, so add `@statsig/statsig-node-core` to `serverExternalPackages` in `next.config.js`.

### 4. Run the experiment and log events

The gate answers "is it safe?". The experiment answers "is it better?". Let's switch the checkout to read the experiment and log a purchase event:

```tsx
import { useExperiment, useStatsigClient } from '@statsig/react-bindings';

export default function Checkout() {
  const { client } = useStatsigClient();
  const experiment = useExperiment('one_page_checkout_test');
  const layout = experiment.get('layout', 'multi_step');

  async function handlePlaceOrder(order) {
    await submitOrder(order);

    client.logEvent({
      eventName: 'purchase',
      value: order.total,
      metadata: { order_id: order.id, items: String(order.items.length) },
    });
  }

  return layout === 'one_page'
    ? <OnePageCheckout onPlaceOrder={handlePlaceOrder} />
    : <MultiStepCheckout onPlaceOrder={handlePlaceOrder} />;
}
```

Two things happen here. Reading the experiment logs an **exposure**: Statsig records that this user saw `one_page` or `multi_step`. Then `logEvent` records the `purchase`. Statsig joins both by `userID` to compute the purchase rate in each group.

{% image /assets/images/statsig/statsig-experiment.svg, width=960px, alt="Users are split into control and test by hashing their userID; exposures and purchase events feed Pulse, which shows metric lift with confidence intervals" %}

The numbers in the Pulse panel are illustrative, but they show how to read it. Each bar is a confidence interval for the difference between Test and Control:

- **purchase rate** sits entirely to the right of 0%, so the one-page checkout likely increased purchases.
- **checkout errors** crosses 0%, so we can't tell it apart from noise yet.
- **page load time** got worse. Here, worse is a guardrail warning: you may want to optimize the page before shipping it to everyone.

Once the results are clear, ship the winning variant in the console, then remove the experiment and gate checks from your code. Statsig's [feature gate lifecycle](https://docs.statsig.com/feature-flags/feature-flags-lifecycle) tools help you find gates that are ready to clean up.

## Testing tips

A few things make the integration easier to verify:

- Use **overrides** in the gate or experiment settings to force your own `userID` into a specific variant while you test.
- Set the environment tier, such as `development` or `staging`, in the SDK options. Rules can be limited to certain environments, so test traffic doesn't mix with production results.
- Each gate and experiment shows recent exposures in the console. If you don't see yours, check the key, the entity name and the `userID` you passed.

## Summary

Statsig puts the release decision and its measurement in one place. Gates let you roll out and roll back without a deploy, Dynamic Configs move values out of code, and experiments with Pulse tell you whether a change helped. Client SDKs fetch values for one user; server SDKs evaluate everything locally.

For your next risky change, start small: wrap it in one feature gate, pass a stable `userID`, and log the one event that defines success. Once that works, turning the rollout into an experiment is a console change, not a rewrite.
