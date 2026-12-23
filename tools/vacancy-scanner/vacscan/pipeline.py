"""One candidate notice -> a table row, or a reason why it was dropped.

Keep rule (asked by the user):
  * last date found  -> keep only if last date >= today
  * no last date     -> keep only if published within the last WINDOW_DAYS days
  * neither date     -> drop
"""
import datetime as dt
import re

from . import classify, config, dates, docs, extract, fetch
from .discover import same_org

PDF_LINK = re.compile(r"advertis|advt|notification|detail|download|view|pdf|विज्ञापन|अधिसूचना", re.I)


def _read(url, max_ocr):
    """(text, info) of a notice URL; HTML notice pages also read their main attached PDF."""
    d = fetch.get(url, cache_days=10, timeout=(10, 60))
    if not d.ok:
        return "", {"how": f"download failed ({d.error})", "final": url}
    info = {"final": d.final_url, "lm": d.last_modified}
    if d.kind == "pdf":
        text, pinfo = docs.pdf_text(d.content, max_ocr)
        info.update(pinfo)
        return text, info
    if d.kind != "html":
        info["how"] = d.kind
        return "", info
    text, soup = docs.html_main(d.text_html())
    info["how"] = "web page"
    # a notice web page that wraps the real advertisement PDF
    from urllib.parse import urljoin
    pdfs = []
    for a in soup.find_all("a", href=True):
        u = urljoin(d.final_url, a["href"])
        label = a.get_text(" ") + " " + u
        if not u.lower().split("?")[0].endswith(".pdf"):
            continue
        fname = u.rsplit("/", 1)[-1]
        if re.search(r"result|press|answer|admit|syllabus|corrigendum|calendar|schedule|परिणाम", fname + " " +
                     a.get_text(" ")[:40], re.I):
            continue
        if re.search(r"advertis|advt|विज्ञापन", fname, re.I):
            rank = 0
        elif re.search(r"advertis|advt|विज्ञापन|detailed|employment\s*notice|vacancy\s*notice", label, re.I):
            rank = 1
        elif re.search(r"notification|अधिसूचना|recruit|walk|post", label, re.I):
            rank = 1
        else:
            rank = 2
        pdfs.append((rank, len(pdfs), u))
    best = sorted(pdfs)
    pdfs = [u for r, _, u in best if r <= 1 or len(text) < 6000]
    if pdfs:
        fd, exact = dates.from_url(pdfs[0])
        if fd and exact and fd < config.TODAY - dt.timedelta(days=config.SKIP_OLDER_THAN_DAYS):
            info["old_pdf"] = fd
            info["pdf"] = pdfs[0]
            return text, info
        p = fetch.get(pdfs[0], cache_days=10, timeout=(10, 60))
        if p.ok and p.kind == "pdf":
            t2, pinfo = docs.pdf_text(p.content, max_ocr)
            text = t2 + "\n" + text
            info["how"] = "web page + " + pinfo.get("how", "pdf")
            info["pdf"] = pdfs[0]
            info.setdefault("created", pinfo.get("created"))
    return text, info


def _type(c, text):
    t = extract.vtype(c.title, text)
    if t == "Not clear" and c.known.get("type_default"):
        return c.known["type_default"] + " (PSC)"
    return t


import json
import os
import threading
import time as _time

_RC_LOCK = threading.Lock()
_RC = None
RESULT_CACHE_DAYS = 7
RESULT_CACHE_VERSION = 3          # 2: Status " | Deputation"; 3: Row type / Update type columns. Older rows are read again
DEPUTATION = re.compile(r"\bon\s*deputation|deputation\s*(?:basis|/|\(|or|including)|through\s*deputation|"
                        r"by\s*deputation|प्रतिनियुक्ति|absorption\s*basis", re.I)


def norm_text(t):
    return re.sub(r"\s+", " ", t or "")


def _rc_path():
    return os.path.join(config.CACHE, "notice_results.json")


def _rc():
    global _RC
    if _RC is None:
        try:
            _RC = json.load(open(_rc_path(), encoding="utf-8"))
        except Exception:
            _RC = {}
    return _RC


def save_result_cache():
    with _RC_LOCK:
        if _RC is not None:
            os.makedirs(config.CACHE, exist_ok=True)
            cutoff = _time.time() - RESULT_CACHE_DAYS * 86400
            keep = {k: v for k, v in _RC.items() if v["t"] > cutoff}
            json.dump(keep, open(_rc_path(), "w", encoding="utf-8"), ensure_ascii=False)


def _d(s):
    return dt.date.fromisoformat(s) if s else None


def process(c, max_ocr=None):
    """process_uncached with a 7-day memory per notice URL: a notice read once is not downloaded
    or OCR'd again; only the keep rule (dates vs today) is applied again."""
    key = c.group + "|" + c.url + "|" + "|".join(c.extra_urls)
    with _RC_LOCK:
        hit = _rc().get(key)
    if hit and hit["row"] is not None and hit.get("v", 1) < RESULT_CACHE_VERSION:
        hit = None
    if hit and _time.time() - hit["t"] < RESULT_CACHE_DAYS * 86400:
        if hit["row"] is None:
            return None, hit["why"] + " (remembered)"
        if not c.trusted_listing and not c.known.get("update") and \
                (classify.title_verdict(c.title, c.url) == "not_ad" or classify.url_not_ad(c.url)):
            return None, "title/link is not a job advert (remembered row dropped by newer rules)"
        if (extract.bad_post(hit["row"].get("Post / Vacancy")) or extract.is_generic_post(hit["row"].get("Post / Vacancy"))) \
                and not c.known.get("post"):
            hit = None                       # remembered with a junk post name: read the notice again
    if hit and _time.time() - hit["t"] < RESULT_CACHE_DAYS * 86400:
        row = dict(hit["row"])
        row["_last"], row["_pub"] = _d(hit["last"]), _d(hit["pub"])
        today = config.TODAY
        if row.get("Type") == "Update":
            if not row["_pub"] or (today - row["_pub"]).days > config.WINDOW_DAYS:
                return None, "update notice now older than the window (remembered)"
            return row, "kept as update (remembered)"
        if row["_last"] and row["_last"] < today:
            return None, f"closed: last date {dates.fmt(row['_last'])} (remembered)"
        if not row["_last"] and (not row["_pub"] or (today - row["_pub"]).days > config.WINDOW_DAYS):
            return None, "no last date and now older than the window (remembered)"
        return row, "kept (remembered): " + row["Status"]
    row, why = process_uncached(c, max_ocr)
    if why.startswith(("error", "document unreadable")) or "download failed" in why:
        return row, why                      # do not remember failures; try again next run
    rec = {"t": _time.time(), "why": why, "row": None, "last": None, "pub": None, "v": RESULT_CACHE_VERSION}
    if row:
        rec["row"] = {k: v for k, v in row.items() if not k.startswith("_")}
        rec["last"] = row["_last"].isoformat() if row["_last"] else None
        rec["pub"] = row["_pub"].isoformat() if row["_pub"] else None
    elif why.startswith("closed"):
        rec["row"] = None                    # closed stays closed
    else:
        return row, why                      # "no date"/"not ad" may change if the notice changes
    with _RC_LOCK:
        _rc()[key] = rec
    return row, why


def process_uncached(c, max_ocr=None):
    """Return (row_dict or None, reason)."""
    today = config.TODAY
    max_ocr = max_ocr or config.OCR_MAX_PAGES
    verdict = classify.title_verdict(c.title, c.url)
    if c.group == "other" and verdict in ("maybe", "generic", "listing"):
        verdict = "ad"            # listed as a recruitment by the job-alert site; the notice text still decides
    upd = c.known.get("update")
    if verdict == "not_ad" and upd and not c.trusted_listing:
        return process_update(c, upd)
    if verdict == "not_ad" and not c.trusted_listing:
        return None, "title is not a job advert"
    if classify.url_not_ad(c.url) and not c.trusted_listing:
        return None, "link is a website section (course/department/achievement page), not a job advert"
    if c.pub and c.pub < today - dt.timedelta(days=config.SKIP_OLDER_THAN_DAYS) and not c.last:
        return None, f"listing date {dates.fmt(c.pub)} is older than {config.SKIP_OLDER_THAN_DAYS} days"
    if c.last and c.last < today:
        return None, f"closed: last date {dates.fmt(c.last)} (listing)"
    yrs = [int(y) for y in re.findall(r"(?<!\d)(20[12]\d)(?!\d)", dates.norm(c.title))]
    if yrs and not c.last and max(yrs) < today.year - 1:
        return None, f"old advertisement (year {max(yrs)} in title)"

    # phase 1: cheap read (extra notices + first 2 OCR pages) - enough to see most deadlines
    extra = ""
    for u in c.extra_urls:
        t2, _ = _read(u, 2)
        extra += t2 + "\n"
    fd, exact = dates.from_url(c.url)
    if fd and exact and not c.last and fd < today - dt.timedelta(days=config.SKIP_OLDER_THAN_DAYS):
        return None, f"old file (date {dates.fmt(fd)} in file name)"
    text, info = _read(c.url, 2)
    if info.get("old_pdf"):
        return None, f"old advertisement (date {dates.fmt(info['old_pdf'])} in its file name)"
    text = extra + text
    if c.last is None:
        ld, _ = dates.last_date(text)
        if ld and ld < today:
            return None, f"closed: last date {dates.fmt(ld)} (notice text, first pages)"
    # phase 2: more pages for the fields / a deadline further down
    if info.get("ocr_pages") and info.get("pages", 0) > 2:
        need = max_ocr if (c.last is None and dates.last_date(text)[0] is None) else 4
        t3, info = _read(c.url, need)
        text = extra + t3
    readable = len(re.sub(r"\s", "", text)) >= 300

    # ---- is it an advertisement?
    if readable and not c.trusted_listing:
        ok, note = classify.body_verdict(text)
        if not ok and c.group == "other":
            # the job-alert site already says it is a recruitment; only reject if the official text disagrees
            n_ad, n_not = [int(x) for x in re.findall(r"\d+", note)[:2]]
            ok = (n_ad >= 2 and n_not * 2 <= n_ad) or (n_ad >= 1 and n_not == 0)
        if not ok and verdict != "extension":
            return None, f"document is not an advertisement ({note})"
    elif not readable and not c.trusted_listing:
        if verdict not in ("ad", "extension"):
            return None, f"document unreadable ({info.get('how')}) and title unclear"

    # ---- dates
    last, last_how = c.last, "listing" if c.last else None
    if last is None:
        last, last_how = dates.last_date(c.title + "\n" + c.ctx)
        if last:
            last_how = "listing text"
    if last is None and readable:
        last, last_how = dates.last_date(text)
        if last:
            last_how = "notice text"

    pub, pub_how = c.pub, ("listing" if c.pub else None)
    if pub is None:
        p = dates.publish_from_text(c.title + " " + c.ctx, 400)
        if p:
            pub, pub_how = p, "listing text"
    if pub is None:
        p, exact = dates.from_url(info.get("pdf") or c.url)
        if p and exact:
            pub, pub_how = p, "file name"
    if pub is None and readable:
        p = dates.publish_from_text(text)
        if p:
            pub, pub_how = p, "notice text"
    if pub is None and info.get("created"):
        p = dates.from_pdf_meta(info["created"])
        if p and p <= today:
            pub, pub_how = p, "pdf creation date"
    if pub is None:
        p, exact = dates.from_url(c.url)
        if p:
            pub, pub_how = p, "upload month"

    if c.group == "psc" and not c.known.get("type"):
        c.known["type_default"] = "Regular"
    if last is None and pub is not None:
        n = dates.within_days(text) if readable else None
        if n:
            last, last_how = pub + dt.timedelta(days=n), f"{n} days from publication"

    # ---- the keep rule
    if last is not None:
        if last < today:
            return None, f"closed: last date {dates.fmt(last)} ({last_how})"
        status = f"Open till {dates.fmt(last)}"
    elif pub is not None:
        age = (today - pub).days
        if pub_how == "upload month":
            age = (today - (pub.replace(day=28))).days
        if age > config.WINDOW_DAYS:
            return None, f"no last date; published {dates.fmt(pub)} ({pub_how}) - older than {config.WINDOW_DAYS} days"
        status = "Last date not found - check notice"
    else:
        return None, "no last date and no publish date found"

    # ---- fields
    k = c.known
    post = k.get("post") or extract.post_name(c.title, text, c.ctx)
    if not k.get("post") and extract.is_generic_post(post) and readable:
        better = extract.posts_from_text(text)     # "Non-Faculty Advertisement" -> the posts in its table
        if better:
            post = better
    row = {
        "Organisation": c.org,
        "Post / Vacancy": docs.clean(post)[:150],
        "Advt No": k.get("advt_no") or extract.advt_no(c.title, text) or "",
        "Published": dates.fmt(pub) if pub else "",
        "Last date": dates.fmt(last) if last else "Not found",
        "Type": k.get("type") or _type(c, text),
        "Total vacancies": k.get("vacancies") or extract.vacancies(c.title, text) or "Not found",
        "Eligibility": (extract.eligibility(text) or "See notice") if readable else "See notice",
        "Age limit": (extract.age_limit(text) or "") if readable else "",
        "Status": status,
        "Confidence": "",
        "Link": info.get("final") or c.url,
        "_why": f"title:{verdict}; text:{info.get('how')}; last:{last_how}; published:{pub_how}",
        "_last": last, "_pub": pub,
    }
    # confidence: how much of this came from the notice itself
    score = 0
    score += 2 if last_how in ("listing", "notice text", "listing text") else 0
    score += 1 if readable else 0
    score += 1 if row["Total vacancies"] != "Not found" else 0
    score += 1 if row["Eligibility"] != "See notice" else 0
    row["Confidence"] = "High" if score >= 4 else "Medium" if score >= 2 else "Low"
    if not readable:
        row["Status"] += " (notice not readable - scanned?)"
    agg = c.known.get("agg_last")
    if c.group == "other":
        src = c.known.get("source") or "job-alert site"
        row["Verified"] = f"Official notice (found via {src})"
        if agg and agg != last:
            row["Status"] += f" | {src} says {dates.fmt(agg)}"
    if DEPUTATION.search(norm_text(text)[:20000]) and "deputation" not in row["Status"].lower():
        row["Status"] += " | Deputation"     # notice says the posts are filled on deputation
    if verdict == "extension":
        row["Row type"], row["Update type"] = "Update", "Date Extension"
    if c.trusted_listing:
        row["Link"] = c.url
    if c.group != "other":
        row["Verified"] = "Official site" if same_org(row["Link"], c.site) else "Linked from official site"
    return row, f"kept: {status}"


def process_update(c, kind):
    """A later notice about a recruitment (admit card, result, shortlist ...): one row with Update = kind.
    Kept when it is recent (published within the window); the website hangs it on the advertisement's page,
    matched by organisation + advertisement number or post words."""
    today = config.TODAY
    if c.pub and (today - c.pub).days > config.WINDOW_DAYS:
        return None, f"update notice ({kind}) from {dates.fmt(c.pub)}: older than {config.WINDOW_DAYS} days"
    fd, exact = dates.from_url(c.url)
    if fd and exact and (today - fd).days > config.WINDOW_DAYS:
        return None, f"update notice ({kind}): old file (date {dates.fmt(fd)} in file name)"
    pub, pub_how = c.pub, ("listing" if c.pub else None)
    if pub is None:
        p = dates.publish_from_text(c.title + " " + c.ctx, 400)
        if p:
            pub, pub_how = p, "listing text"
    if pub is None and fd and exact:
        pub, pub_how = fd, "file name"
    text, info = ("", {})
    if pub is None or kind in ("Date Extension", "Corrigendum"):
        text, info = _read(c.url, 1)               # one page is enough for the date / the advt no
        if pub is None and text:
            p = dates.publish_from_text(text)
            if p:
                pub, pub_how = p, "notice text"
        if pub is None and info.get("created"):
            p = dates.from_pdf_meta(info["created"])
            if p and p <= today:
                pub, pub_how = p, "pdf creation date"
    if pub is None:
        return None, f"update notice ({kind}) with no date: not shown"
    if (today - pub).days > config.WINDOW_DAYS or pub > today + dt.timedelta(days=2):
        return None, f"update notice ({kind}) published {dates.fmt(pub)} ({pub_how}): outside the window"
    new_last = None
    if kind == "Date Extension" and text:
        new_last, _ = dates.last_date(text)
    elif kind in ("Admit Card", "Interview List", "Exam Date", "Document Verification"):
        # the exam / interview date, when the title or its table row gives one
        fut = [d for _, d in dates.find_dates(c.title + " " + c.ctx) if d >= pub and d != pub]
        new_last = min(fut) if fut else None
    title = extract.clean_title(c.title) or c.title
    row = {
        "Organisation": c.org,
        "Post / Vacancy": docs.clean(title)[:150],
        "Advt No": extract.advt_no(c.title + " " + c.ctx, text) or "",
        "Published": dates.fmt(pub),
        "Last date": dates.fmt(new_last) if new_last else "",
        "Type": "Update",
        "Total vacancies": "",
        "Eligibility": "",
        "Age limit": "",
        "Status": f"Update: {kind}",
        "Confidence": "",
        "Row type": "Update",
        "Update type": kind,
        "Parent link": c.known.get("parent_link") or "",
        "Link": info.get("final") or c.url,
        "Verified": "Official site" if same_org(c.url, c.site) else "Linked from official site",
        "_why": f"update:{kind}; published:{pub_how}",
        "_last": new_last, "_pub": pub,
    }
    return row, f"kept as update ({kind}, {dates.fmt(pub)})"
