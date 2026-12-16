"""Finding notice links on a website: homepage -> recruitment pages -> notice links."""
import datetime as dt
import re
import time
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup

from . import classify, config, dates, docs, fetch


@dataclass
class Candidate:
    org: str
    site: str
    title: str
    url: str
    ctx: str = ""
    group: str = "central"
    pub: object = None          # publish date known from the listing
    last: object = None         # last date known from the listing
    extra_urls: list = field(default_factory=list)
    known: dict = field(default_factory=dict)   # fields an adapter already knows
    source_page: str = ""
    trusted_listing: bool = False  # listing is itself an "open recruitments" table (e.g. UPPSC apply page)


NAV_KW = re.compile(r"recruit|vacanc|career|\bjobs?\b|employment|opening|advertis|advt|positions|walk[\s-]*in|"
                    r"opportunit|work[\s-]*with[\s-]*us|join[\s-]*us|notification|notice|what'?s\s*new|latest|"
                    r"announcement|भर्ती|विज्ञापन|रिक्ति|सूचना|अधिसूचना", re.I)
NAV_STRONG = re.compile(r"recruit|vacanc|career|\bjobs?\b|employment|advertis|advt|opening|positions|भर्ती|विज्ञापन|रिक्ति", re.I)
NAV_BAD = re.compile(r"placement|recruiters|why\s*recruit|alumni|tender|admission|result|student|exam|"
                     r"login|facebook|twitter|youtube|linkedin|instagram|mailto|javascript|\.(?:jpg|png|zip|docx?|xlsx?)$", re.I)


def _abs(href, base):
    href = (href or "").strip()
    if not href or href.startswith(("#", "javascript", "mailto:", "tel:")):
        return None
    u = urljoin(base, href)
    return u.split("#")[0] if urlparse(u).scheme in ("http", "https") else None


def _host(u):
    return urlparse(u).netloc.lower().split(":")[0].replace("www.", "")


def _root(host):
    parts = host.split(".")
    if len(parts) >= 3 and ".".join(parts[-2:]) in ("ac.in", "gov.in", "nic.in", "res.in", "edu.in", "org.in", "co.in", "ernet.in"):
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def same_org(u, site):
    a, b = _host(u), _host(site if "://" in site else "http://" + site)
    return a.endswith(_root(b)) or b.endswith(_root(a))


def _needs_browser(doc):
    if not doc.ok or doc.kind != "html":
        return False
    html = doc.text_html()
    text, soup = docs.html_main(html)
    links = soup.find_all("a", href=True)
    return len(text) < 400 or len(links) < 8 or "{{" in text[:3000] or "ng-app" in html[:5000] \
        or "Please enable JavaScript" in html


def open_page(url, force_browser=False):
    """Fetch an HTML page, falling back to the browser for JavaScript pages."""
    if force_browser and fetch.browser_available():
        d = fetch.render(url)
        if d.ok:
            return d
    d = fetch.get(url)
    if (not d.ok or _needs_browser(d)) and fetch.browser_available():
        r = fetch.render(url)
        if r.ok:
            return r
    return d


def _row_context(a):
    """Text of the table row / list item holding this link (limited length)."""
    node = a
    for _ in range(5):
        node = node.parent
        if node is None:
            break
        if node.name in ("tr", "li", "p", "div", "td", "article", "section"):
            txt = docs.clean(node.get_text(" "))
            if len(txt) >= len(docs.clean(a.get_text(" "))) + 5 or node.name in ("tr", "li"):
                if len(txt) <= 700:
                    if node.name == "td" and node.parent is not None and node.parent.name == "tr":
                        t2 = docs.clean(node.parent.get_text(" "))
                        if len(t2) <= 700:
                            return t2
                    return txt
                return docs.clean(a.get_text(" "))
    return docs.clean(a.get_text(" "))


def links_on(doc):
    """[(title, url, ctx)] for links in the main content of a page."""
    html = doc.text_html()
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "noscript"]):
        t.decompose()
    out, seen = [], set()
    for a in soup.find_all("a", href=True):
        u = _abs(a["href"], doc.final_url)
        if not u or u in seen:
            continue
        seen.add(u)
        title = docs.clean(a.get_text(" ")) or docs.clean(a.get("title", ""))
        ctx = _row_context(a)
        out.append((title, u, ctx))
    return out


def recruitment_pages(home_doc, site, limit=6):
    found = []
    for title, u, ctx in links_on(home_doc):
        if not same_org(u, site) or NAV_BAD.search(u) or NAV_BAD.search(title or ""):
            continue
        blob = (title or "") + " " + u
        if not NAV_KW.search(blob) or len(title) > 60:
            continue
        if u.lower().endswith(".pdf"):
            continue
        score = 0 if NAV_STRONG.search(title or "") else (1 if NAV_STRONG.search(u) else 2)
        found.append((score, len(title), u))
    found.sort()
    out = []
    for _, _, u in found:
        if u not in out and u.rstrip("/") != home_doc.final_url.rstrip("/"):
            out.append(u)
    return out[:limit]


def _effective_title(title, ctx, is_pdf=False):
    v = classify.title_verdict(title)
    if (v == "generic" or (is_pdf and v == "listing")) and ctx and len(ctx) > len(title) + 8:
        return docs.clean(ctx)[:300], classify.title_verdict(ctx)
    return title, v


def candidates_from_page(doc, org, site, group, seen, out, queue_pages, depth):
    cutoff = config.TODAY - dt.timedelta(days=config.SKIP_OLDER_THAN_DAYS)
    for title, u, ctx in links_on(doc):
        if u in seen:
            continue
        is_pdf = u.lower().split("?")[0].endswith(".pdf")
        t, verdict = _effective_title(title, ctx, is_pdf)
        if verdict in ("not_ad",):
            continue
        if verdict == "listing" and not is_pdf:
            if depth > 0 and same_org(u, site) and not NAV_BAD.search(u):
                queue_pages.append((u, depth - 1))
            continue
        if verdict in ("generic", "maybe") and not (is_pdf and classify.title_verdict(ctx) in ("ad", "extension")):
            continue
        if verdict == "maybe" and not is_pdf:
            continue
        if not is_pdf and not same_org(u, site) and "drive.google" not in u:
            continue
        # dates shown next to the link
        row_dates = [d for _, d in dates.find_dates(ctx)]
        url_date, exact = dates.from_url(u)
        newest = max([d for d in row_dates + ([url_date] if url_date else [])], default=None)
        if newest and newest < cutoff:
            continue
        seen.add(u)
        out.append(Candidate(org=org, site=site, title=t, url=u, ctx=ctx, group=group, source_page=doc.final_url))


def discover(org, site, group="central", start_urls=None, max_pages=8, max_candidates=40,
             force_browser=False, time_budget=240, log=None):
    """Return (candidates, notes)."""
    log = log if log is not None else []
    t0 = time.time()
    base = site if site.startswith("http") else "https://" + site
    home = open_page(base, force_browser)
    if not home.ok and base.startswith("https://"):
        home = open_page("http://" + base[8:], force_browser)
    pages_done, seen, cands = set(), set(), []
    queue_pages = []
    if home.ok and home.kind == "html":
        log.append(f"  homepage ok{' (browser)' if home.rendered else ''}: {home.final_url}")
        pages_done.add(home.final_url)
        for u in recruitment_pages(home, site):
            queue_pages.append((u, 1))
        candidates_from_page(home, org, site, group, seen, cands, queue_pages, 1)
    else:
        log.append(f"  homepage NOT reachable ({home.error})")
    for u in (start_urls or []):
        queue_pages.insert(0, (u, 1))
    while queue_pages and len(pages_done) < max_pages and time.time() - t0 < time_budget:
        u, depth = queue_pages.pop(0)
        if u in pages_done:
            continue
        pages_done.add(u)
        d = open_page(u, force_browser)
        if not d.ok or d.kind != "html":
            if d.ok and d.kind == "pdf":
                cands.append(Candidate(org=org, site=site, title=u.rsplit("/", 1)[-1], url=u, group=group))
            log.append(f"    page failed: {u} ({d.error or d.kind})")
            continue
        n0 = len(cands)
        candidates_from_page(d, org, site, group, seen, cands, queue_pages, depth)
        log.append(f"    page{' (browser)' if d.rendered else ''}: {u} -> {len(cands) - n0} notice links")
    if not home.ok and not cands:
        return [], "unreachable"
    return cands[:max_candidates], "ok"
