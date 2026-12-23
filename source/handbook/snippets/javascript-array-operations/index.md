---
title: JavaScript Array Operations
layout: sheet
flow: ['5 cart updates', 'Tea × 3, cup × 0, milk × 2', '750 + 200 cents', 'Total: $9.50']
area: Programming
technologies: [JavaScript, Node.js]
language: JavaScript
updated: 2025-06-02
description: Merge cart updates by ID, remove zero quantities and compute totals without mutating the input.
---

This JavaScript snippet merges a list of cart updates so the latest quantity per item wins, drops items set to zero, then sorts and totals the lines without mutating the input. Each update carries the item's new quantity, so filtering in the wrong order can bring a removed item back into the total.

## Merge the Latest Updates

Paste the following into a browser console or a Node.js 18+ session. The updates are in the order the user made them, and unit prices are in cents.

```javascript
const updates = [
  { id: "tea", qty: 1, cents: 250 },
  { id: "cup", qty: 1, cents: 500 },
  { id: "tea", qty: 3, cents: 250 },
  { id: "cup", qty: 0, cents: 500 },
  { id: "milk", qty: 2, cents: 100 }
];

const latest = new Map(updates.map(item => [item.id, item]));
const lines = [...latest.values()]
  .filter(item => item.qty > 0)
  .map(item => ({ ...item, subtotal: item.qty * item.cents }));
```

## Sort and Total Without Mutation

Run this in the same session:

```javascript
const byPrice = [...lines].sort((a, b) => a.subtotal - b.subtotal);
const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
console.log(byPrice.map(line => line.id).join(", "));
console.log(total, lines[0].id, updates[0].qty);
```

```text
milk, tea
950 tea 1
```

Milk costs 200 cents and tea 750 cents, so the total is $9.50. The last two values show that tea is still first in `lines` and the original update still has a quantity of one.

## How It Works

- **Last write wins.** The first `cup` entry adds a `cup` key to the `Map`; the second replaces its value. By the time `filter()` runs, the cup's quantity is zero, so it's left out of `lines`.
- **Order of operations.** Filter out zeros before building the `Map` and you lose the update that removed the cup. The earlier quantity of one survives and adds $5 to the total. `new Set(updates)` doesn't help either: the two cup entries are different objects with the same `id`.
- **Copying before sorting.** `sort()` rearranges the array it's given, so `[...lines]` hands it a copy. The copy is shallow: changing a subtotal in `byPrice` changes it in `lines` too.
- **Empty carts.** The initial `0` in `reduce()` returns a total of zero when every item is removed.
- **Out-of-order responses.** If an older API response can arrive after the one that removed the cup, compare revision numbers before replacing the value in the `Map`.

[MDN: Array methods](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array) · [MDN: Map](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map)
