---
title: VS Code Shortcuts
layout: sheet
technologies: [VS Code]
legacy: true
area: Editors
updated: 2026-05-01
description: Open files, edit multiple matches, format selections and troubleshoot keybindings.
---

Someone sends you a stack trace pointing to `index.js:42`. Open **Quick Open**, paste `index.js:42` and choose the file. VS Code takes you straight to the line.

## Find your way

| Action | Windows | Linux | macOS |
| --- | --- | --- | --- |
| Command Palette | Ctrl+Shift+P | Ctrl+Shift+P | Cmd+Shift+P |
| Quick Open | Ctrl+P | Ctrl+P | Cmd+P |
| Go to symbol in file | Ctrl+Shift+O | Ctrl+Shift+O | Cmd+Shift+O |
| Search workspace | Ctrl+Shift+F | Ctrl+Shift+F | Cmd+Shift+F |
| Go to definition | F12 | F12 | F12 |
| Peek definition | Alt+F12 | Alt+F12 | Option+F12 |
| Toggle sidebar | Ctrl+B | Ctrl+B | Cmd+B |

Want to check what the function on that line does without leaving the file? Use **Peek definition**. You can also type `@` in Quick Open to list symbols in the current file or `>` to switch to commands.

## Edit

| Action | Windows | Linux | macOS |
| --- | --- | --- | --- |
| Add next occurrence | Ctrl+D | Ctrl+D | Cmd+D |
| Select all occurrences | Ctrl+Shift+L | Ctrl+Shift+L | Cmd+Shift+L |
| Move line | Alt+Up/Down | Alt+Up/Down | Option+Up/Down |
| Toggle line comment | Ctrl+/ | Ctrl+/ | Cmd+/ |
| Rename symbol | F2 | F2 | F2 |
| Quick Fix | Ctrl+. | Ctrl+. | Cmd+. |
| Format document | Shift+Alt+F | Ctrl+Shift+I | Shift+Option+F |

For three identical labels, select the first and press **Add next occurrence** twice. Type once, then press Esc. For a variable shared across files use **Rename Symbol** instead: a language provider can distinguish references from unrelated text.

## Two-step shortcuts

Press and release `Ctrl+K`, then press `Ctrl+F` to format a selection or `Ctrl+S` to open Keyboard Shortcuts. On Mac use Cmd in both steps. Formatting requires a formatter for the file type.

If an extension changes a binding, run **Developer: Toggle Keyboard Shortcuts Troubleshooting** and press the key to see which command wins.

[VS Code keyboard shortcuts](https://code.visualstudio.com/docs/configure/keybindings)
