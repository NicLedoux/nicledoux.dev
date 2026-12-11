"""Photo overlay contrast model (WCAG 2.2).

Question: how dark must the black overlay on the panel photo be, so that
white text passes WCAG AA on ANY photo pixel (worst case: a pure white pixel)?

Method: composite a black layer with opacity a over a white pixel -> sRGB value
255 * (1 - a). Compute relative luminance (WCAG formula) and the contrast with
white text (#F5F3EE, the panel text color).

Thresholds: 4.5:1 for normal text, 3:1 for large text (>= 24 px, or >= 18.66 px bold).
"""


def channel_to_linear(c8: float) -> float:
    c = c8 / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(r: float, g: float, b: float) -> float:
    return 0.2126 * channel_to_linear(r) + 0.7152 * channel_to_linear(g) + 0.0722 * channel_to_linear(b)


TEXT = (0xF5, 0xF3, 0xEE)
L_TEXT = luminance(*TEXT)


def contrast_on_white_pixel(alpha: float) -> float:
    v = 255 * (1 - alpha)
    l_bg = luminance(v, v, v)
    return (L_TEXT + 0.05) / (l_bg + 0.05)


def main() -> None:
    print(f"{'overlay':>8}{'contrast':>10}  normal  large")
    for a in [0.35, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65]:
        c = contrast_on_white_pixel(a)
        print(f"{a:>8.2f}{c:>9.2f}:1  {'pass' if c >= 4.5 else 'fail':<6}  {'pass' if c >= 3 else 'fail'}")
    a = 0.0
    while contrast_on_white_pixel(a) < 4.5:
        a += 0.005
    print(f"\nMinimum overlay for normal text on a white pixel: {a:.3f}")


if __name__ == "__main__":
    main()
