"""Photo panel resolution model.

Question: are the old site's photos sharp enough for a full-height left panel?

Inputs (units in names):
- source: largest photos in OldSite/images (1480 x 868 px, landscape).
- panel_width_fraction: share of viewport width the panel uses (0.40 in the mockup).
- viewports: common laptop and desktop sizes (CSS px).
- dpr: device pixel ratio (1 = standard screen, 2 = Retina).

Rule: upscale > 1.0 means the image is stretched and looks soft.
"""

SOURCE_W_PX, SOURCE_H_PX = 1480, 868
PANEL_WIDTH_FRACTION = 0.40
VIEWPORTS_CSS_PX = [(1280, 720), (1440, 900), (1920, 1080), (2560, 1440)]
DPRS = [1, 2]


def needed_px(viewport_w: int, viewport_h: int, dpr: int) -> tuple[int, int]:
    return round(viewport_w * PANEL_WIDTH_FRACTION * dpr), viewport_h * dpr


def main() -> None:
    print(f"{'viewport':<11}{'dpr':>4}{'need W x H px':>16}{'crop from src (W x H)':>24}{'upscale':>9}")
    for vw, vh in VIEWPORTS_CSS_PX:
        for dpr in DPRS:
            nw, nh = needed_px(vw, vh, dpr)
            # Fill the panel: crop the full source height to the panel aspect ratio.
            crop_h = SOURCE_H_PX
            crop_w = round(crop_h * nw / nh)
            upscale = nh / crop_h
            print(f"{vw}x{vh:<6}{dpr:>4}{nw:>8} x {nh:<6}{crop_w:>12} x {crop_h:<10}{upscale:>8.2f}x")
    print("\nMinimum source height for no upscale at 2560x1440, dpr 2:", 1440 * 2, "px")
    print("Minimum source height for no upscale at 1440x900, dpr 2:", 900 * 2, "px")


if __name__ == "__main__":
    main()


# --- Check of the new originals (added 2026-12-11) ---
NEW_SOURCES_PX = {
    "Cholla.jpg": (5000, 3295),
    "MtHodSunrise.jpg": (4000, 2666),
    "TetnonBarn.jpg": (5000, 3307),
    "MesaArch.jpg": (6237, 4158),
    "GreenRiver.jpg": (5811, 3874),
    "MtStHelens_Meteor.jpg": (3300, 2550),
}


def check_new_sources() -> None:
    print("\nNew originals: upscale on the panel (<= 1.2x looks sharp)")
    print(f"{'file':<24}{'H px':>6}{'1440x900@2x':>13}{'2560x1440@2x':>14}")
    for name, (_w, h) in NEW_SOURCES_PX.items():
        print(f"{name:<24}{h:>6}{1800 / h:>12.2f}x{2880 / h:>13.2f}x")


if __name__ == "__main__":
    check_new_sources()
