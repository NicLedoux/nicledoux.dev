"""Contrast of the site palette (WCAG 2.2). Normal text needs >= 4.5:1."""
from overlay_contrast import luminance


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def ratio(fg: str, bg: str) -> float:
    a, b = luminance(*hex_rgb(fg)), luminance(*hex_rgb(bg))
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


PAIRS = [
    ("text", "#1a1a18", "bg", "#f7f6f3"),
    ("muted", "#5f5c55", "bg", "#f7f6f3"),
    ("muted", "#5f5c55", "card", "#ffffff"),
    ("accent", "#2f5d50", "bg", "#f7f6f3"),
    ("accent", "#2f5d50", "card", "#ffffff"),
    ("accent-hover", "#234a3f", "bg", "#f7f6f3"),
    ("focus ring", "#2f5d50", "bg", "#f7f6f3"),
]

if __name__ == "__main__":
    for fn, fg, bn, bg in PAIRS:
        r = ratio(fg, bg)
        print(f"{fn:<13} on {bn:<5} {r:5.2f}:1  {'pass' if r >= 4.5 else 'FAIL'}")
