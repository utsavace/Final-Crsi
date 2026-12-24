"""Other websites: job-alert sites (freejobalert.com, govtjobsalert.in, linkingsky.com, sarkariresult.com).

The job-alert site is used only to LEARN that a vacancy exists and where its official
notification is. Every field in the report is then read from the official notification
itself by the normal pipeline; the job-alert site's own text is never used. A vacancy whose
official notification cannot be found or read is not shown (it is listed in the debug file).
"""
import datetime as dt
import re
import time
from urllib.parse import urlparse

from bs4 import BeautifulSoup

from . import config, dates, docs, fetch
from .discover import Candidate

LATEST = "https://www.freejobalert.com/latest-notifications/"
OFFICIAL_TLD = re.compile(r"\.(?:gov\.in|nic\.in|ac\.in|res\.in|edu\.in|org\.in|bank\.in|gov|mil\.in|co\.in|in)$", re.I)
NOT_OFFICIAL = re.compile(r"freejobalert|govtjobsalert|linkingsky|t\.me|telegram|whatsapp|facebook|twitter|instagram|youtube|google\.com/search|"
                          r"play\.google|apple\.com|bit\.ly|sarkari|jobalert|careerpower|testbook|adda247|rojgarresult|rojgarpulse|rojgarlive|naukri", re.I)
SKIP_TITLE = re.compile(r"admit\s*card|answer\s*key|result|syllabus|exam\s*date|counsell?ing|admission|"
                        r"cut\s*off|merit\s*list|mock\s*test|date\s*sheet", re.I)


def _host(u):
    return urlparse(u).netloc.lower().split(":")[0].replace("www.", "")


def read_table(log):
    """Rows of the 'Latest Notifications' page: list of dicts with section, board, post, ..."""
    d = fetch.get(LATEST, timeout=(10, 60))
    if not d.ok:
        log.append(f"  freejobalert not reachable ({d.error})")
        return []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    rows = []
    for table in soup.find_all("table"):
        head = table.find_previous(["h2", "h3", "h4"])
        section = docs.clean(head.get_text(" ")) if head else ""
        for tr in table.find_all("tr"):
            tds = [docs.clean(td.get_text(" ")) for td in tr.find_all("td")]
            a = tr.find("a", href=re.compile(r"/articles/"))
            if len(tds) < 6 or not a:
                continue
            post_date = next((x for _, x in dates.find_dates(tds[0])), None)
            last = next((x for _, x in dates.find_dates(tds[5])), None)
            rows.append({"source": "freejobalert", "section": "freejobalert: " + section, "posted": post_date, "board": tds[1], "post": tds[2],
                         "qual": tds[3], "advt": tds[4].strip(" –-"), "agg_last": last, "article": a["href"]})
    log.append(f"  freejobalert latest-notifications: {len(rows)} rows in {len(set(r['section'] for r in rows))} sections")
    return rows


MON = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}


def _day_month(text):
    """'Last date 21 Dec' / '12 Jan 2027' -> date (year guessed: the next such date from today)."""
    m = re.search(r"(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{4})?", text, re.I)
    if not m:
        return None
    d, mo, y = int(m.group(1)), MON[m.group(2).lower()[:3]], m.group(3)
    try:
        if y:
            return dt.date(int(y), mo, d)
        x = dt.date(config.TODAY.year, mo, d)
        return x if x >= config.TODAY - dt.timedelta(days=60) else dt.date(config.TODAY.year + 1, mo, d)
    except ValueError:
        return None


def read_govtjobsalert(log):
    d = fetch.get("https://govtjobsalert.in/govt-jobs/", timeout=(10, 60))
    if not d.ok:
        log.append(f"  govtjobsalert not reachable ({d.error})")
        return []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    rows, seen = [], set()
    for a in soup.find_all("a", href=True):
        t = docs.clean(a.get_text(" "))
        u = a["href"]
        if "govtjobsalert.in/" not in u or u in seen or "Last date" not in t:
            continue
        seen.add(u)
        name, _, rest = t.partition(" Last date")
        name = re.sub(r"\s*\bNew\b\s*", " ", name).strip()
        board = re.split(r"\s+(?:Recruitment|Non-Teaching|\d{4}|Walk|Teaching|Project)\b", name)[0][:60]
        posts = re.search(r"(\d[\d,]*)\s*Posts", name)
        rows.append({"source": "govtjobsalert", "section": "govtjobsalert", "posted": None, "board": board,
                     "post": name[:150], "qual": "", "advt": "", "agg_last": _day_month(rest), "article": u})
    log.append(f"  govtjobsalert: {len(rows)} rows")
    return rows


def read_linkingsky(log, max_pages=40):
    """linkingsky tables link straight to the official notification."""
    rows = []
    for page in range(1, max_pages + 1):
        d = fetch.get(f"https://linkingsky.com/jobs-page-{page}.html", timeout=(10, 40))
        if not d.ok:
            break
        soup = BeautifulSoup(d.text_html(), "html.parser")
        n_new, n = 0, 0
        for tr in soup.find_all("tr"):
            tds = [docs.clean(td.get_text(" ")) for td in tr.find_all("td")]
            a = tr.find("a", href=True)
            if len(tds) < 6 or not a or not a["href"].startswith("http"):
                continue
            n += 1
            posted = next((x for _, x in dates.find_dates(tds[0])), None)
            last = next((x for _, x in dates.find_dates(tds[-1])), None)
            if posted and (config.TODAY - posted).days <= 60:
                n_new += 1
            post = re.sub(r"^\d+\s*", "", tds[2])
            rows.append({"source": "linkingsky", "section": "linkingsky", "posted": posted, "board": tds[1][:80],
                         "post": post[:150], "qual": tds[3], "advt": "", "agg_last": last, "article": None,
                         "direct": a["href"]})
        if n == 0 or n_new == 0:        # pages are newest first: stop when a whole page is old
            break
    log.append(f"  linkingsky: {len(rows)} rows from {page} pages")
    return rows


SR_LATEST = "https://www.sarkariresult.com/latestjob/"
SR_ARTICLE = re.compile(r"^https?://(?:www\.)?sarkariresult\.com/[a-z0-9_-]+/[a-z0-9_.-]+/?$", re.I)
SR_NOT_VACANCY = re.compile(r"eligibility\s*test|\btet\b|\botr\b|one\s*time\s*registration|admission|entrance", re.I)


def read_sarkariresult(log, recent_without_date=60):
    """sarkariresult.com 'Latest Jobs' list. Only the post name and the link to its page are used;
    the official notification link is then taken from that page and everything else is read from
    the official notice. The list is newest first, so entries with no last date in their title are
    kept only among the newest ones."""
    d = fetch.get(SR_LATEST, timeout=(10, 60))
    if not d.ok:
        log.append(f"  sarkariresult not reachable ({d.error})")
        return []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    rows, seen = [], set()
    for a in soup.find_all("a", href=True):
        u = a["href"].strip()
        t = docs.clean(a.get_text(" "))
        if not SR_ARTICLE.match(u) or u in seen or not re.search(r"online\s*form|recruitment|vacancy|apply|offline\s*form|post", t, re.I):
            continue
        if re.search(r"sarkariresult\.com/(?:latestjob|admitcard|result|answerkey|syllabus|admission|important)/?$", u, re.I):
            continue
        seen.add(u)
        name, _, rest = t.partition("|")
        name = name.strip()
        if SKIP_TITLE.search(name) or SR_NOT_VACANCY.search(name):
            continue
        last = next((x for _, x in dates.find_dates(rest)), None) if rest else None
        board = re.split(r"\s+(?:Online|Offline|Recruitment|Various|Apprentice|Group|Junior|Senior|Assistant|Trainee|"
                         r"Constable|Executive|Officer|Teacher|Post|Vacancy|Generalist|Specialist|Manager|Engineer|Clerk|Technician|\d{4})\b", name)[0][:60] or name[:60]
        rows.append({"source": "sarkariresult", "section": "sarkariresult", "posted": None, "board": board,
                     "post": name[:150], "qual": "", "advt": "", "agg_last": last, "article": u,
                     "recent": last is None and len(rows) < recent_without_date})
    log.append(f"  sarkariresult latest jobs: {len(rows)} rows")
    return rows


def read_all(log):
    rows = []
    for fn in (read_table, read_govtjobsalert, read_linkingsky, read_sarkariresult):
        try:
            rows += fn(log)
        except Exception as e:
            log.append(f"  {fn.__name__} failed: {type(e).__name__}")
    return rows


def wanted(r):
    """Same rule as the main scan, applied to the job-alert listing before any download."""
    today = config.TODAY
    if SKIP_TITLE.search(r["post"]):
        return False
    if r["agg_last"]:
        return r["agg_last"] >= today
    if r.get("recent"):          # newest entries of a list without a date; the official notice decides
        return True
    return bool(r["posted"] and (today - r["posted"]).days <= config.WINDOW_DAYS)


def official_links(article_url):
    """(notification_url, official_website) from a job-alert article, or (None, None)."""
    d = fetch.get(article_url, timeout=(10, 40))
    if not d.ok:
        return None, None, []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    notif, site = [], None
    for a in soup.find_all("a", href=True):
        u = a["href"].strip()
        if not u.startswith("http") or NOT_OFFICIAL.search(u):
            continue
        row = a.find_parent(["tr", "li", "p"])
        label = docs.clean((row.get_text(" ") if row else "") + " " + a.get_text(" "))
        if re.search(r"official\s*website|visit\s*.*official", label, re.I) and \
                not re.search(r"notification|advertis", label, re.I) and site is None:
            site = u
            continue
        if re.search(r"apply|registration|login", label, re.I) and not re.search(r"notification|advertis|pdf", label, re.I):
            continue
        rank = 0 if re.search(r"(?:detailed|official|short)?\s*notification|advertis|advt", label, re.I) else \
            1 if re.search(r"extension|addendum|corrigendum|notice", label, re.I) else 2
        if u.lower().split("?")[0].endswith(".pdf"):
            rank -= 0.5
        notif.append((rank, len(notif), u, label))
    notif.sort()
    main = next((u for r, _, u, _ in notif if r < 1), None)
    extra = [u for r, _, u, lab in notif if 1 <= r < 2 and u != main][:1]   # e.g. last-date extension notice
    return main, site, extra


GENERIC_HOST = re.compile(r"drive\.google|docs\.google|dropbox|wetransfer|onedrive|sharepoint|blogspot|wordpress\.com|"
                          r"^\d+\.\d+\.\d+\.\d+$|^d[0-9a-z]{10,}\.cloudfront|usercontent", re.I)


def is_official(url, site, org=""):
    """Official = government TLD, the org's own website, or the org's own .com/.org/.edu domain (PSUs, institutes,
    universities). File-sharing hosts and bare IPs never; a cloud bucket only if it is named after the organisation."""
    h, hs = _host(url), _host(site) if site else ""
    if hs and h and (h.endswith(hs) or hs.endswith(h)):
        return True
    if NOT_OFFICIAL.search(h) or GENERIC_HOST.search(h):
        return False
    if OFFICIAL_TLD.search(h):
        return True
    if "s3." in h or "amazonaws" in h:
        o = re.sub(r"[^a-z]", "", (org or "").lower())
        return len(o) >= 3 and o[:4] in h.split(".")[0].replace("-", "")
    return bool(re.search(r"\.(?:com|org|edu|net|co|ac|res)(?:\.[a-z]{2})?$|^xn--", h, re.I))


def candidates(rows, log, limit_seconds=2400):
    """Turn listing rows into Candidates pointing at the OFFICIAL notification."""
    t0 = time.time()
    out = []
    for r in rows:
        if time.time() - t0 > limit_seconds:
            log.append("    (time limit reached, remaining rows skipped)")
            break
        if r.get("direct"):
            main, site, extra = r["direct"], None, []
        else:
            main, site, extra = official_links(r["article"])
        title = f"{r['board']} - {r['post']}"
        if not main and site:
            log.append(f"    - {title[:90]} -> article gives only the official website ({_host(site)}), no notice link")
            continue
        if not main:
            log.append(f"    - {title[:90]} -> no official notification link in the job-alert article")
            continue
        if not is_official(main, site, r.get("board")):
            why = "copy hosted on the job-alert site, official link not given" if NOT_OFFICIAL.search(_host(main)) \
                else "notification link is not on an official site"
            log.append(f"    - {title[:90]} -> {why} ({_host(main)})")
            continue
        c = Candidate(org=r["board"], site=site or main, title=r["post"], url=main, group="other",
                      pub=r["posted"], extra_urls=[u for u in (extra or []) if is_official(u, site)],
                      known={"advt_no": r["advt"] if r["advt"] not in ("", "–", "-") else None,
                             "agg_last": r["agg_last"], "section": r["section"], "source": r.get("source")})
        out.append(c)
        time.sleep(0.3)                      # be gentle with the job-alert site
    return out
