---
title: IntelliJ IDEA Shortcuts
layout: sheet
technologies: [IntelliJ IDEA, Java]
legacy: true
area: Editors
updated: 2026-05-20
description: Jump to symbols, refactor Java code and run tests without leaving the keyboard.
---

When you're reading an unfamiliar Java class, try **File structure** first. Select a method, then use **Find usages** to see who's calling it.

## Navigate

These are the default Windows/Linux and macOS keymaps. Press Shift twice in sequence for Search Everywhere. A plus sign means hold the keys together.

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Search Everywhere | Shift twice | Shift twice |
| Find Action | Ctrl+Shift+A | Cmd+Shift+A |
| Go to class | Ctrl+N | Cmd+O |
| Go to file | Ctrl+Shift+N | Cmd+Shift+O |
| Recent files | Ctrl+E | Cmd+E |
| Go to declaration | Ctrl+B | Cmd+B |
| Find usages | Alt+F7 | Option+F7 |
| File structure | Ctrl+F12 | Cmd+F12 |

## Edit and refactor

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Show intention actions | Alt+Enter | Option+Enter |
| Rename symbol | Shift+F6 | Shift+F6 |
| Extract method | Ctrl+Alt+M | Cmd+Option+M |
| Introduce variable | Ctrl+Alt+V | Cmd+Option+V |
| Reformat code | Ctrl+Alt+L | Cmd+Option+L |
| Optimize imports | Ctrl+Alt+O | Ctrl+Option+O |
| Duplicate line or selection | Ctrl+D | Cmd+D |

If you want to change the method name, use **Rename symbol** on the declaration. You can review the affected calls in the refactoring preview before you make the change.

## Run a focused test

Place the caret inside a test method and use **Run context configuration** (`Ctrl+Shift+F10` or `Ctrl+Shift+R` on Mac). To debug it, toggle a breakpoint with `Ctrl+F8` or `Cmd+F8`, then choose **Debug** from the gutter next to the test.

If a desktop shortcut intercepts a key, use **Find Action** to run the named action and **Settings → Keymap** to rebind it. On laptops, function keys may require Fn.

[JetBrains keyboard shortcuts](https://www.jetbrains.com/help/idea/mastering-keyboard-shortcuts.html)
