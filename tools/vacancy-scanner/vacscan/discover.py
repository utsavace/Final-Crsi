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


DATE_HEAD = re.compile(r"date|last|closing|deadline|walk|तिथि|दिनांक|तारीख", re.I)


def _labelled_row(tr):
    """Row text where cells under a date-like column header carry that header,
    e.g. '... | Last Date of Application Submission: 30-Dec-2026 | ...'.
    Plain row text when the table has no matching header row."""
    table = tr.find_parent("table")
    cells = tr.find_all(["td", "th"], recursive=False)
    if table is None or len(cells) < 2:
        return None
    head = None
    for row in table.find_all("tr"):
        if row is tr:
            break
        hs = row.find_all(["th", "td"], recursive=False)
        if row.find("th") is not None and len(hs) == len(cells):
            head = [docs.clean(h.get_text(" ")) for h in hs]
    if not head or not any(DATE_HEAD.search(h) for h in head):
        return None
    parts = []
    for h, c in zip(head, cells):
        txt = docs.clean(c.get_text(" "))
        if txt and DATE_HEAD.search(h) and len(h) <= 80:
            txt = f"{h}: {txt}"
        parts.append(txt)
    return docs.clean(" | ".join(p for p in parts if p))


def _after_text(child, limit=200):
    """Text right after a node inside its parent (e.g. 'Last Date 30-Dec-2026' under a news link)."""
    out = ""
    for sib in child.next_siblings:
        t = sib.get_text(" ") if hasattr(sib, "get_text") else str(sib)
        t = docs.clean(t)
        if not t:
            continue
        if getattr(sib, "find", None) and sib.name != "a" and sib.find("a", href=True) is not None:
            break                        # the next notice starts here
        if sib.name == "a":
            break
        out += " " + t
        if len(out) >= limit:
            break
    return docs.clean(out)[:limit]


def _row_context(a):
    """Text of the table row / list item holding this link (limited length)."""
    node, child = a, a
    for _ in range(5):
        child, node = node, node.parent
        if node is None:
            break
        if node.name in ("tr", "li", "p", "div", "td", "article", "section"):
            txt = docs.clean(node.get_text(" "))
            if len(txt) >= len(docs.clean(a.get_text(" "))) + 5 or node.name in ("tr", "li"):
                if len(txt) <= 700:
                    tr = node if node.name == "tr" else (node.parent if node.name == "td" else None)
                    if tr is not None and tr.name == "tr":
                        lab = _labelled_row(tr)
                        if lab and len(lab) <= 900:
                            return lab
                    if node.name == "td" and node.parent is not None and node.parent.name == "tr":
                        t2 = docs.clean(node.parent.get_text(" "))
                        if len(t2) <= 700:
                            return t2
                    return txt
                # container too big (a whole news box): link text + the text right after it
                return docs.clean(docs.clean(a.get_text(" ")) + " " + _after_text(child))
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


def _effective_title(title, ctx, is_pdf=False, url=""):
    v = classify.title_verdict(title, url)
    if (v == "generic" or (is_pdf and v == "listing")) and ctx and len(ctx) > len(title) + 8:
        return docs.clean(ctx)[:300], classify.title_verdict(ctx, url)
    return title, v


def candidates_from_page(doc, org, site, group, seen, out, queue_pages, depth):
    cutoff = config.TODAY - dt.timedelta(days=config.SKIP_OLDER_THAN_DAYS)
    for title, u, ctx in links_on(doc):
        if u in seen:
            continue
        is_pdf = u.lower().split("?")[0].endswith(".pdf")
        if classify.url_not_ad(u):
            continue                     # a website section (course, department, achievement ...), not a notice
        t, verdict = _effective_title(title, ctx, is_pdf, u)
        upd = None
        if verdict in ("not_ad", "extension"):
            upd = classify.update_kind(t, recruitment_org(org, group))
            if verdict == "not_ad" and not upd:
                continue
            if verdict == "not_ad" and not is_pdf and not same_org(u, site):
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
        out.append(Candidate(org=org, site=site, title=t, url=u, ctx=ctx, group=group, source_page=doc.final_url,
                             known={"update": upd} if upd else {}))


MAX_UPDATES = 25
_RECRUIT_ORG = re.compile(r"commission|board|selection|recruitment|police|\bpsc\b|\bssc\b|\brrb\b|\brrc\b|\bibps\b|"
                          r"chayan|aayog|vyapam|आयोग|बोर्ड|upsc|dsssb|hssc|bssc|jssc|osssc|uksssc|upsssc|rssb|esb|tnusrb|"
                          r"slprb|tgprb|csbc|bpssc|kea|nta|army|navy|air\s*force|coast\s*guard|crpf|bsf|cisf|itbp|ssb", re.I)


def recruitment_org(org, group=""):
    return group == "psc" or bool(_RECRUIT_ORG.search(org or ""))


HOME_ALTS = ("index.php", "index.aspx", "Home.aspx", "index.jsp", "home.php", "index.htm")
_YEAR = re.compile(r"(?<!\d)(20[0-4]\d)(?!\d)")


def newest_year(doc):
    """Newest year mentioned on a page (text + link URLs); None if none."""
    html = doc.text_html()
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "noscript"]):
        t.decompose()
    blob = soup.get_text(" ") + " " + " ".join(a.get("href", "") for a in soup.find_all("a", href=True))
    ys = [int(y) for y in _YEAR.findall(dates.norm(blob)) if int(y) <= config.TODAY.year + 1]
    return max(ys) if ys else None


def _fresher_home(home, year):
    """Some sites serve an old static index.html at '/' while the live homepage is index.php
    (e.g. gbpihed.gov.in). Try the usual homepage names and return one that is clearly newer."""
    seen_html = home.text_html()[:20000]
    for name in HOME_ALTS:
        u = urljoin(home.final_url, "/" + name)
        if u.rstrip("/") == home.final_url.rstrip("/"):
            continue
        d = fetch.get(u, timeout=(10, 20))
        if not d.ok or d.kind != "html" or d.text_html()[:20000] == seen_html:
            continue
        head = docs.clean(BeautifulSoup(d.text_html()[:6000], "html.parser").get_text(" "))[:600]
        if re.search(r"not\s*found|\b404\b|\berror\b|does\s*not\s*exist", head, re.I):
            continue
        y = newest_year(d)
        if y is not None and y >= config.TODAY.year - 1 and y > year and len(links_on(d)) >= 8:
            return d
    return None


def discover(org, site, group="central", start_urls=None, max_pages=8, max_candidates=40,
             force_browser=False, time_budget=240, log=None):
    """Return (candidates, notes)."""
    log = log if log is not None else []
    t0 = time.time()
    base = site if site.startswith("http") else "https://" + site
    home = open_page(base, force_browser)
    if not home.ok and base.startswith("https://"):
        home = open_page("http://" + base[8:], force_browser)
    if home.ok and home.kind == "html":
        y = newest_year(home)
        if y is not None and y < config.TODAY.year - 1:
            alt = _fresher_home(home, y)
            if alt is not None:
                log.append(f"  homepage {home.final_url} looks old (newest year {y}); using {alt.final_url}")
                home = alt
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
    # update notices (admit card, result ...) have their own cap, so they never crowd out new advertisements
    ads = [c for c in cands if not c.known.get("update")]
    ups = [c for c in cands if c.known.get("update")]
    return ads[:max_candidates] + ups[:MAX_UPDATES], "ok"
