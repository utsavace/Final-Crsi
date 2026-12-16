"""The 9 State Public Service Commissions. UPPSC and BPSC have site-specific readers
because their pages have structured tables; the others use the generic discovery with
known start pages and the browser switched on."""
import re

from bs4 import BeautifulSoup

from . import dates, docs, fetch
from .discover import Candidate, discover, links_on, open_page

PSC_SITES = [
    # (name, site, extra start pages)
    ("Uttar Pradesh PSC (UPPSC)", "uppsc.up.nic.in", ["https://uppsc.up.nic.in/CandidatePages/Notifications.aspx"]),
    ("Bihar PSC (BPSC)", "bpsc.bihar.gov.in", ["https://bpsc.bihar.gov.in/advertisement/"]),
    ("Madhya Pradesh PSC (MPPSC)", "mppsc.mp.gov.in", ["https://mppsc.mp.gov.in/Advertisement"]),
    ("Rajasthan PSC (RPSC)", "rpsc.rajasthan.gov.in", ["https://rpsc.rajasthan.gov.in/viewcommon?Slice=RA",
                                                         "https://rpsc.rajasthan.gov.in/advertisements",
                                                         "https://rpsc.rajasthan.gov.in/news"]),
    ("Haryana PSC (HPSC)", "hpsc.gov.in", ["https://hpsc.gov.in/en-us/Advertisements", "https://hpsc.gov.in/en-us/"]),
    ("Himachal Pradesh PSC (HPPSC)", "hppsc.hp.gov.in", ["https://www.hppsc.hp.gov.in/hppsc/advertisements",
                                                          "https://www.hppsc.hp.gov.in/hppsc/"]),
    ("Uttarakhand PSC (UKPSC)", "psc.uk.gov.in", ["https://psc.uk.gov.in/", "https://ukpsc.gov.in/"]),
    ("Jharkhand PSC (JPSC)", "jpsc.gov.in", ["https://www.jpsc.gov.in/"]),
    ("Chhattisgarh PSC (CGPSC)", "psc.cg.gov.in", ["https://psc.cg.gov.in/htm/Advertisement.htm",
                                                    "https://psc.cg.gov.in/"]),
]


def _cells(tr):
    return [docs.clean(td.get_text(" ")) for td in tr.find_all(["td", "th"])]


def uppsc(log):
    """UPPSC 'Notifications' page lists every recruitment whose application window is open,
    with the advertisement number, dates and the official last date."""
    org, site = PSC_SITES[0][0], PSC_SITES[0][1]
    url = "https://uppsc.up.nic.in/CandidatePages/Notifications.aspx"
    d = fetch.get(url)
    if not d.ok:
        log.append(f"  UPPSC apply table not reachable ({d.error})")
        return []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    out = []
    head = None
    for tr in soup.find_all("tr"):
        c = _cells(tr)
        if not c:
            continue
        if head is None and any("Last Date" in x for x in c):
            head = c
            continue
        if head is None or len(c) < 5:
            continue
        row = dict(zip(head, c))
        name = row.get("Examination Name") or c[1]
        advt = row.get("Advt. Number Date") or c[2]
        advt_no = advt.split(",")[0].strip()
        pub = next((dd for _, dd in dates.find_dates(advt)), None)
        last = None
        for k, v in row.items():
            if "Application Filling Last Date" in k or ("Last Date" in k and "Fee" not in k and "Modification" not in k
                                                         and "Reconciliation" not in k and last is None):
                last = next((dd for _, dd in dates.find_dates(v)), None) or last
        link = None
        for a in tr.find_all("a", href=True):
            if "View_Advertisement" in a["href"]:
                link = requests_join(d.final_url, a["href"])
        out.append(Candidate(org=org, site=site, title=f"{name} (Advt. {advt_no})", url=link or url, ctx=" | ".join(c),
                             group="psc", pub=pub, last=last, trusted_listing=True,
                             known={"advt_no": advt_no, "post": name}))
    log.append(f"  UPPSC apply table: {len(out)} open advertisements")
    return out


def requests_join(base, href):
    from urllib.parse import urljoin
    return urljoin(base, href)


def bpsc(log):
    """BPSC advertisement table is filled by JavaScript; read it with the browser."""
    org, site = PSC_SITES[1][0], PSC_SITES[1][1]
    url = "https://bpsc.bihar.gov.in/advertisement/"
    d = fetch.render(url, wait_ms=15000)
    if not d.ok:
        log.append(f"  BPSC advertisement table needs the browser ({d.error})")
        return []
    soup = BeautifulSoup(d.text_html(), "html.parser")
    out = []
    for tr in soup.find_all("tr"):
        tds = tr.find_all("td")
        if len(tds) < 4:
            continue
        txt = docs.clean(tr.get_text(" "))
        pub = next((dd for _, dd in dates.find_dates(docs.clean(tds[1].get_text(" ")))), None) or \
            next((dd for _, dd in dates.find_dates(txt)), None)
        subject = docs.clean(tds[-2].get_text(" ")) if len(tds) >= 5 else txt
        advt = docs.clean(tds[-3].get_text(" ")) if len(tds) >= 5 else ""
        links = [(docs.clean(a.get_text(" ")), requests_join(d.final_url, a["href"])) for a in tr.find_all("a", href=True)]
        adv = [u for t, u in links if re.search(r"advertis|विज्ञापन", t + u, re.I)]
        notice = [u for t, u in links if re.search(r"important|notice|सूचना", t, re.I)]
        if not adv and not notice:
            continue
        main = (adv or notice)[0]
        extra = [u for u in notice + adv if u != main][:2]
        title = re.sub(r"^Important Notices?\s*", "", subject)
        title = re.sub(r"\s*(Important Notice|Advertisement|Syllabus).*$", "", title)
        post = re.sub(r"^(?:for\s*)?(?:the\s*)?(?:posts?\s*of\s*)?", "", title, flags=re.I).strip(" .")
        out.append(Candidate(org=org, site=site, title=title, url=main, ctx=txt, group="psc", pub=pub,
                             extra_urls=extra, known={"advt_no": re.sub(r"(?i)advt\.?\s*nos?\.?", "", advt).strip(" ()"),
                                    "post": post if len(post) > 5 else None},
                             source_page=url))
    log.append(f"  BPSC advertisement table: {len(out)} rows")
    return out


def collect(log_by_org, only=None):
    """All PSC candidates. log_by_org: dict org -> list of log lines."""
    jobs = []
    for name, site, starts in PSC_SITES:
        if only and only.lower() not in name.lower():
            continue
        jobs.append((name, site, starts))
    return jobs


def candidates_for(name, site, starts, log):
    if "UPPSC" in name:
        c = uppsc(log)
        # UPPSC also posts walk-in / special advertisements as notices; scan generically too
        more, _ = discover(name, site, "psc", start_urls=[], max_pages=4, force_browser=True, log=log)
        return c + more
    if "BPSC" in name:
        c = bpsc(log)
        if c:
            return c
    c, status = discover(name, site, "psc", start_urls=starts, max_pages=12, max_candidates=80,
                         force_browser=False, time_budget=420, log=log)
    return c
