---
title: Python File Operations
layout: sheet
area: Programming
technologies: [Python, pathlib]
language: Python
flow: ['notes.txt: 3 lines', '2 nonblank lines', 'counts.tsv: notes.txt → 2']
updated: 2026-05-12
description: Read UTF-8 files one line at a time and replace a report only after all inputs succeed.
---

This Python function counts the nonblank lines in each `.txt` file in a folder and writes the results to `counts.tsv`, replacing the old report only after every input has been read. Opening `counts.tsv` with mode `w` would clear yesterday's report before the first read, so a single `UnicodeDecodeError` would leave you with half a report.

## Write the Report Beside the Original

Save the following in `report.py` using Python 3.10 or later. The folder you pass to `write_counts()` must be writable.

```python
from pathlib import Path
from tempfile import NamedTemporaryFile

def write_counts(folder: Path) -> Path:
    target = folder / "counts.tsv"
    with NamedTemporaryFile(dir=folder, delete=False) as tmp:
        staging = Path(tmp.name)
    try:
        with staging.open("w", encoding="utf-8", newline="\n") as out:
            for path in sorted(folder.glob("*.txt")):
                if not path.is_file():
                    continue
                with path.open(encoding="utf-8") as source:
                    count = sum(1 for line in source if line.strip())
                out.write(f"{path.name}\t{count}\n")
        staging.replace(target)
    finally:
        staging.unlink(missing_ok=True)
    return target
```

## Run It

Add this to the bottom of `report.py`. It runs the report twice in a new directory. The second time, it removes `coffee` from the notes and adds a file with a byte that isn't valid UTF-8.

```python
from tempfile import TemporaryDirectory

with TemporaryDirectory() as directory:
    root = Path(directory)
    (root / "notes.txt").write_text("tea\n\ncoffee\n", encoding="utf-8")
    report = write_counts(root)
    print(report.read_text(encoding="utf-8").splitlines())

    (root / "notes.txt").write_text("tea\n", encoding="utf-8")
    (root / "orders.txt").write_bytes(b"\xff")
    try:
        write_counts(root)
    except UnicodeDecodeError:
        print("Couldn't read orders.txt as UTF-8")
    print(report.read_text(encoding="utf-8").splitlines())
```

Run `python report.py`. You should see:

```text
['notes.txt\t2']
Couldn't read orders.txt as UTF-8
['notes.txt\t2']
```

The last line still shows `2` even though `notes.txt` now has one line. The new count went to the staging file, and reading `orders.txt` failed before the report was replaced. Change `b"\xff"` to `b"order 42\n"` and run the script again; this time you'll get a count of `1` for each file.

## How It Works

- **Streaming reads.** `line.strip()` returns an empty string for a blank or whitespace-only line, and the generator counts the rest as it reads. Even a large file is read one line at a time; only the list of paths is sorted in memory.
- **Replace after closing.** `staging.replace(target)` runs outside the `with` block, after the staging file is written and closed. `dir=folder` keeps both files on the same filesystem, and `finally` removes the staging file if the report can't be finished.
- **Empty folders.** With no matching files, the loop succeeds and replaces yesterday's report with an empty one. If that usually means an upload is late, check for inputs first.
- **Limits.** Replacing a file doesn't preserve its old permissions or coordinate multiple writers. If filenames can contain tabs or newlines, use `csv.writer` with a tab delimiter instead of assembling rows by hand.

[Python documentation: pathlib](https://docs.python.org/3/library/pathlib.html#pathlib.Path.replace)
