"""Settings shared by all modules. Values here can be overridden from run.py flags."""
import datetime as dt
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, "sources")
CACHE = os.path.join(ROOT, "cache")
RESULTS = os.path.join(ROOT, "results")

TODAY = dt.date.today()          # run.py --today can change this (for testing)
WINDOW_DAYS = 20                 # "published in the last 20 days" rule
MAX_FUTURE_DAYS = 240            # a last date further ahead than this is treated as a misread
SKIP_OLDER_THAN_DAYS = 180       # notices whose listing/file date is older than this are not opened

INSECURE = False                 # retry sites with broken SSL certificates without verification
USE_BROWSER = True               # use Playwright for JavaScript-only pages (if installed)
USE_OCR = True                   # OCR scanned PDFs (if Tesseract installed)
OCR_MAX_PAGES = 8

USER_AGENT = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")


def set_today(d):
    global TODAY
    TODAY = d
