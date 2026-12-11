"""LCP budget model for the photo panel on a Lighthouse mobile run.

Question: how large can the mobile panel photo be and still give a top
Lighthouse performance score?

Inputs (units in names):
- Lighthouse mobile throttling (simulated "Slow 4G"): 1638.4 Kbps down, 150 ms RTT.
  Source: Lighthouse throttling docs (constants.js, mobileSlow4G).
- Connection setup to a new origin: DNS + TCP + TLS ~ 3 RTT. Same origin: 0 extra.
- HTML document: 1 RTT request + transfer of html_kb.
- Critical CSS inlined; fonts do not block LCP when font-display: swap is used.
- LCP image starts after the HTML is parsed (preload link: starts at the same time as CSS).

Model (sequential, simple, pessimistic):
  LCP_ms = setup + html + image_request + image_transfer
Lighthouse score curve for mobile LCP: score 0.9 at 2500 ms, about 1.0 below ~1200 ms.
Target in this spec: LCP <= 1800 ms (green with margin).
"""

DOWN_KBPS = 1638.4
RTT_MS = 150
HTML_KB = 20
SETUP_RTTS = 3  # first visit, DNS + TCP + TLS to nicledoux.com
TARGET_LCP_MS = 1800


def transfer_ms(kb: float) -> float:
    return kb * 8 / DOWN_KBPS * 1000


def lcp_ms(image_kb: float, image_same_origin: bool) -> float:
    setup = SETUP_RTTS * RTT_MS
    html = RTT_MS + transfer_ms(HTML_KB)
    image_setup = 0 if image_same_origin else SETUP_RTTS * RTT_MS
    image = image_setup + RTT_MS + transfer_ms(image_kb)
    return setup + html + image


def main() -> None:
    print(f"{'image KB':>9}{'same origin LCP':>18}{'other origin LCP':>19}")
    for kb in [60, 90, 120, 150, 200, 300, 500, 2680]:
        a, b = lcp_ms(kb, True), lcp_ms(kb, False)
        flag = "ok" if a <= TARGET_LCP_MS else "over"
        print(f"{kb:>9}{a:>14.0f} ms {flag:<4}{b:>14.0f} ms")
    # Largest image that meets the target from the same origin:
    kb = 0
    while lcp_ms(kb + 1, True) <= TARGET_LCP_MS:
        kb += 1
    print(f"\nLargest same-origin LCP image for {TARGET_LCP_MS} ms: {kb} KB")


if __name__ == "__main__":
    main()
