"""Optional provenance check for GDPval figure 11. Requires Poppler and Pillow.

Run with the original GDPval paper from the OpenAI site. Only read bars on the
documented axes, without estimating any model version, date, or missing job.
"""
import argparse
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import tempfile

PDF_SHA = "37c7604bc9da68cd8d9345ad16938164fe985182ad723fcb09e9415f84dc25d4"
# Panel order in Figure 11, including the empty panel at the end of Retail.
JOBS = """39-6012 41-2021 11-9141 41-9021 41-9022
13-1020 51-1011 17-2112 17-2141 43-5071
13-2011 11-3021 23-1011 13-1082 15-1252
11-3012 21-1021 13-1041 33-1012 39-9032
43-1011 43-6013 11-9111 29-1171 29-1141
43-4051 11-3031 13-2051 13-2052 41-3031
41-1011 11-1021 29-1051 33-9021 -
41-1012 43-4151 11-2022 41-4012 41-4011
27-4011 27-3041 27-4032 27-3023 27-2012""".split()
COLORS = [(114, 146, 247), (1, 193, 89), (255, 175, 0), (244, 105, 32),
          (235, 86, 197), (124, 77, 255), (255, 48, 64)]
ZERO = [1287, 2293, 3299, 4305, 5310, 6316, 7322, 8328, 9333]


def read_bar(image, x, zero, color):
    samples = []
    # Sample on both sides of the whisker, away from the rounded ends.
    for dx in (-28, -20, 20, 28):
        pixels = [image.getpixel((x + dx, zero - y)) for y in range(656)]
        win = max((k for k, rgb in enumerate(pixels) if rgb == color), default=0)
        light = max((k for k, rgb in enumerate(pixels)
                     if all(abs(a - (.7*b + 76.5)) < 2 for a, b in zip(rgb, color))), default=0)
        samples.append((win, max(win, light)))
    return [int(statistics.median(axis)) for axis in zip(*samples)]


def extract(pdf):
    from PIL import Image
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != PDF_SHA:
        raise ValueError("Unreviewed GDPval PDF")
    with tempfile.TemporaryDirectory(dir=".temp") as temp:
        base = Path(temp) / "figure"
        subprocess.run(["pdfimages", "-f", "13", "-l", "13", "-png", pdf, base], check=True)
        with Image.open(f"{base}-000.png") as image:
            if image.size != (7462, 9412):
                raise ValueError("Unexpected panel layout")
            for i, job in enumerate(JOBS):
                if job == "-":
                    continue
                row, col = divmod(i, 5)
                yield {"soc": job, "px": [
                    read_bar(image, round(405 + col*1459.6 + j*177.6), ZERO[row], color)
                    for j, color in enumerate(COLORS)
                ]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    for item in extract(parser.parse_args().file):
        print(json.dumps(item, separators=(",", ":")))
