---
title: Generate a QR Code with Python
layout: sheet
area: Programming
technologies: [Python, Pillow, QR Code]
flow: ['Install qrcode', 'Encode URL', 'Save PNG', 'Scan printout']
updated: 2025-01-15
description: Create a high-contrast QR code locally, check its dimensions and test the printed result.
---

You've printed a poster with a QR code for your workshop guide. A week later, you move the guide to another site. Do you have to print the poster again?

That depends on the URL you put in the QR code. Let's use Python to generate a PNG for a short public URL you control, such as `/guide` on your site. If that URL redirects to the latest guide, you can change the redirect later and keep the poster.

## 1. Prepare an isolated environment

We'll use Python 3.11 or later with `venv` and pip. Open a new project directory and run the following on macOS or Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install "qrcode[pil]"
```

In Windows PowerShell, run `py -m venv .venv` and `.\.venv\Scripts\Activate.ps1` instead of the first two commands. Use the same pip command. The `pil` extra installs Pillow, which we'll also use to open the PNG and check its dimensions.

## 2. Save the image

Save the following as `make_qr.py` and replace `https://example.org/guide` with your full URL. Avoid naming the file `qrcode.py`, or Python may import your script instead of the package we just installed.

```python
from pathlib import Path
import qrcode
from PIL import Image

url = "https://example.org/guide"
code = qrcode.QRCode(
    version=None,
    error_correction=qrcode.constants.ERROR_CORRECT_M,
    box_size=10,
    border=4,
)
code.add_data(url)
code.make(fit=True)
output = Path("guide.png")
code.make_image(fill_color="black", back_color="white").save(output)

with Image.open(output) as image:
    print(output, image.format, image.size)
    image.verify()
```

Run `python make_qr.py`. You should see `guide.png`, `PNG` and a pair of equal dimensions. Open `guide.png` and notice the white space around the code. `border=4` leaves four small squares, or modules, on each side. Each module is ten pixels wide because we set `box_size=10`.

Why might your image be a different size after you change the URL? With `fit=True`, the library picks a QR code version that can hold the text. A longer URL may need more modules. Each run replaces `guide.png`.

## 3. Check the actual destination

`image.verify()` can tell us whether the PNG is damaged. It can't tell us whether we typed the URL correctly. Scan the image with your phone, compare the preview with the URL in your script and open it to check that the redirect takes you to the guide. Anyone who can photograph the code can read the URL, so keep private tokens out of it.

Before you print a whole batch, try one copy at the final size. Stand where a visitor would stand and scan it again. If it works on your monitor but not on paper, check whether the layout cropped the white border or blurred the squares. Increase `box_size` and regenerate the original rather than stretching a small PNG.

[Python qrcode package](https://pypi.org/project/qrcode/) · [Pillow: Image.verify](https://pillow.readthedocs.io/en/stable/reference/Image.html#PIL.Image.Image.verify)
