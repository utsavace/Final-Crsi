"""Downloading: plain HTTP with retries, a disk cache for documents, and an optional
headless browser (Playwright) for pages that are built by JavaScript."""
import hashlib
import re
import json
import os
import queue
import threading
import time
import warnings

import requests

from . import config

warnings.filterwarnings("ignore")
try:
    import urllib3
    urllib3.disable_warnings()
except Exception:
    pass

_local = threading.local()


def _session():
    s = getattr(_local, "s", None)
    if s is None:
        s = requests.Session()
        s.headers.update({"User-Agent": config.USER_AGENT,
                          "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8"})
        adapter = requests.adapters.HTTPAdapter(max_retries=1, pool_maxsize=8)
        s.mount("http://", adapter)
        s.mount("https://", adapter)
        _local.s = s
    return s


class Doc:
    """A downloaded thing: kind is 'html', 'pdf', 'other' or None (failed)."""
    def __init__(self, kind, content, url, final_url, last_modified=None, error=None, rendered=False):
        self.kind, self.content, self.url, self.final_url = kind, content, url, final_url
        self.last_modified, self.error, self.rendered = last_modified, error, rendered

    @property
    def ok(self):
        return self.kind is not None

    def text_html(self):
        if isinstance(self.content, bytes):
            return self.content.decode("utf-8", "replace")
        return self.content or ""


def _kind(ctype, url, head):
    ctype = (ctype or "").lower()
    if "pdf" in ctype or head[:5] == b"%PDF-":
        return "pdf"
    if "html" in ctype or "xml" in ctype or head.lstrip()[:1] == b"<":
        return "html"
    if url.lower().split("?")[0].endswith(".pdf"):
        return "pdf"
    return "other"


def _cache_paths(url):
    h = hashlib.sha1(url.encode()).hexdigest()
    d = os.path.join(config.CACHE, "docs", h[:2])
    return os.path.join(d, h + ".bin"), os.path.join(d, h + ".json")


def get(url, cache_days=0, timeout=(10, 30), max_bytes=25_000_000):
    """Download url. cache_days>0 keeps the file on disk and reuses it for that many days."""
    if cache_days:
        bp, jp = _cache_paths(url)
        if os.path.exists(jp):
            try:
                meta = json.load(open(jp, encoding="utf-8"))
                if time.time() - meta["t"] < cache_days * 86400:
                    return Doc(meta["kind"], open(bp, "rb").read(), url, meta["final"], meta.get("lm"))
            except Exception:
                pass
    tries = [True, False] if config.INSECURE else [True]
    err = None
    for verify in tries:
        try:
            r = _session().get(url, timeout=timeout, allow_redirects=True, verify=verify, stream=True)
            if r.status_code >= 400:
                return Doc(None, None, url, r.url, error=f"HTTP {r.status_code}")
            # read in chunks with a total time limit, so a server that trickles data cannot hang us
            deadline = time.time() + (120 if cache_days else 60)
            chunks, size = [], 0
            for chunk in r.iter_content(65536):
                chunks.append(chunk)
                size += len(chunk)
                if size >= max_bytes or time.time() > deadline:
                    break
            r.close()
            data = b"".join(chunks)
            kind = _kind(r.headers.get("content-type"), r.url, data[:64])
            doc = Doc(kind, data, url, r.url, r.headers.get("last-modified"))
            if cache_days and kind in ("pdf", "html"):
                bp, jp = _cache_paths(url)
                os.makedirs(os.path.dirname(bp), exist_ok=True)
                open(bp, "wb").write(data)
                json.dump({"t": time.time(), "kind": kind, "final": r.url, "lm": doc.last_modified},
                          open(jp, "w", encoding="utf-8"))
            return doc
        except requests.exceptions.SSLError as e:
            err = "SSL error" + ("" if config.INSECURE else " (try --insecure)")
            continue
        except requests.exceptions.Timeout:
            return Doc(None, None, url, url, error="timeout")
        except requests.exceptions.ConnectionError as e:
            return Doc(None, None, url, url, error="connection failed")
        except Exception as e:
            return Doc(None, None, url, url, error=type(e).__name__)
    return Doc(None, None, url, url, error=err)


# ---------------- headless browser (one browser, used from one worker thread) -------------
class _Browser:
    def __init__(self):
        self.q = queue.Queue()
        self.ok = None
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        try:
            from playwright.sync_api import sync_playwright
            pw = sync_playwright().start()
            browser = pw.chromium.launch(args=["--ignore-certificate-errors"])
            ctx = browser.new_context(user_agent=config.USER_AGENT, ignore_https_errors=True)
            self.ok = True
        except Exception as e:
            self.ok = False
            self.err = str(e)[:200]
        while True:
            url, wait_ms, box = self.q.get()
            if not self.ok:
                box.append(None)
                box.append("browser not available")
                continue
            page = None
            try:
                page = ctx.new_page()
                page.goto(url, timeout=30000, wait_until="domcontentloaded")
                try:
                    page.wait_for_load_state("networkidle", timeout=min(wait_ms, 10000))
                except Exception:
                    pass
                page.wait_for_timeout(1500)
                box.append(page.content())
                box.append(page.url)
            except Exception as e:
                box.append(None)
                box.append(type(e).__name__)
            finally:
                if page:
                    try:
                        page.close()
                    except Exception:
                        pass

    def render(self, url, wait_ms=12000):
        box = []
        ev_deadline = time.time() + 150
        self.q.put((url, wait_ms, box))
        while len(box) < 2 and time.time() < ev_deadline:
            time.sleep(0.2)
        if len(box) < 2:
            return None, "browser timeout"
        return box[0], box[1]


_browser = None
_blk = threading.Lock()


def browser_available():
    try:
        import playwright  # noqa
        return config.USE_BROWSER
    except ImportError:
        return False


def render(url, wait_ms=12000):
    """Return a Doc with the JavaScript-rendered HTML of url, or a failed Doc."""
    global _browser
    if not browser_available():
        return Doc(None, None, url, url, error="browser not installed")
    with _blk:
        if _browser is None:
            _browser = _Browser()
    html, final = _browser.render(url, wait_ms)
    if html is None:
        return Doc(None, None, url, url, error=final)
    if len(html) < 800 or re.search(r"upstream request failed|ERR_[A-Z_]+|This site can.t be reached", html[:3000]):
        return Doc(None, None, url, final, error="page empty / blocked")
    return Doc("html", html, url, final, rendered=True)
