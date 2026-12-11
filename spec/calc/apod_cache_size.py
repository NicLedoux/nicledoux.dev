"""APOD cache size model for Workers KV (Free plan).

Question: does the APOD cache grow past the Free plan limits?

Inputs (units in names):
- ARCHIVE_START: first APOD date (1995-06-16).
- explanation_chars: measured on 2026-12-11 from 6 archive pages: 810 to 1523 chars.
- META_BYTES: JSON fields other than the explanation (title, date, url, hdurl,
  copyright, media_type, service_version, keys, quotes). Estimate 300 to 600 bytes.
- KV_STORAGE_LIMIT_BYTES: 1 GB per account (KV limits page, checked 2026-12-11).
- KV_WRITES_PER_DAY: 1,000 (Free plan).

The cache stores JSON only. Images stay on apod.nasa.gov (the cache stores the URL).
"""

from datetime import date

ARCHIVE_START = date(1995, 6, 16)
KV_STORAGE_LIMIT_BYTES = 1_000_000_000
KV_WRITES_PER_DAY = 1_000


def days_between(start: date, end: date) -> int:
    return (end - start).days + 1


def cache_bytes(entries: int, explanation_chars: int, meta_bytes: int) -> int:
    # Upper bound: assume 1 byte per char (APOD text is mostly ASCII).
    return entries * (explanation_chars + meta_bytes)


def main() -> None:
    horizons = {
        "today (2026-12-11)": date(2026, 12, 11),
        "in 10 years (2036-12-11)": date(2036, 12, 11),
        "in 50 years (2076-12-11)": date(2076, 12, 11),
    }
    explanation_sweep = [800, 1200, 1600, 3000]  # chars; 3000 = 2x the measured max
    meta_sweep = [300, 600]  # bytes

    print("Worst case: every APOD date ever is in the cache.\n")
    print(f"{'horizon':<26}{'entries':>8}{'expl chars':>12}{'meta B':>8}{'size MB':>10}{'% of 1 GB':>11}")
    for label, end in horizons.items():
        n = days_between(ARCHIVE_START, end)
        for e in explanation_sweep:
            for m in meta_sweep:
                b = cache_bytes(n, e, m)
                print(f"{label:<26}{n:>8}{e:>12}{m:>8}{b / 1e6:>10.1f}{100 * b / KV_STORAGE_LIMIT_BYTES:>10.2f}%")

    # Writes: the daily pre-fill job writes 1 entry per day.
    # Visitor misses write 1 entry each. The Free plan allows 1,000 writes per day.
    print(f"\nDaily pre-fill uses 1 of {KV_WRITES_PER_DAY} writes per day "
          f"({100 / KV_WRITES_PER_DAY:.1f}%).")
    print(f"Visitor cache misses can add up to {KV_WRITES_PER_DAY - 1} new dates per day before writes fail.")


if __name__ == "__main__":
    main()


# --- Image transformation budget (added 2026-12-11) ---
# Cloudflare Images Free plan: 5,000 unique transformations per month (images pricing page).
# Over the limit: cached ones still serve; new ones return error 9422 (no charge).
FREE_TRANSFORMS_PER_MONTH = 5_000
SIZES_PER_DATE = 4  # srcset widths 480, 960, 1600 + og:image 1200x630
NEW_DATES_PER_MONTH = 31  # daily pre-fill: today's entry


def transform_budget() -> None:
    used_by_daily = NEW_DATES_PER_MONTH * SIZES_PER_DATE
    left = FREE_TRANSFORMS_PER_MONTH - used_by_daily
    print(f"\nImage transforms: daily entries use {used_by_daily} of {FREE_TRANSFORMS_PER_MONTH}/month.")
    print(f"Visitors can open {left // SIZES_PER_DATE} other distinct dates per month before new transforms fail.")


if __name__ == "__main__":
    transform_budget()
