"""Government vacancy scanner.

  python run.py                 both reports (central/institutes + State PSC)
  python run.py psc             only the 9 State PSCs
  python run.py central         only institutes, universities and central boards
  python run.py update-sources  download the UGC university list (once in a while)

  python run.py other           vacancies listed on freejobalert / govtjobsalert / linkingsky / sarkariresult,
                                each checked on its official notice ("Other websites" report)

Options: --only TEXT  --limit N  --insecure  --no-browser  --no-ocr  --workers N  --today DD-MM-YYYY
"""
import argparse
import re
import csv
import datetime as dt
import json
import os
import shutil
import sys
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

from vacscan import aggregator, config, docs, fetch, pipeline, psc, report
from vacscan.discover import discover, _host

PRINT = threading.Lock()


def say(*a):
    with PRINT:
        print(*a, flush=True)


# ---------------------------------------------------------------- sources
def update_sources(_a):
    import requests
    rows = []
    for t, label in ((1, "Central University"), (2, "State University"), (4, "Deemed University")):
        r = requests.get("https://www.ugc.gov.in/universitydetails/Getuniversity_details", params={"unitypeID": t},
                         timeout=120, headers={"User-Agent": config.USER_AGENT})
        for x in r.json()["List"]:
            url = (x.get("url") or "").strip().replace(" ", "")
            if url and url.lower() not in ("na", "null", "http://null", "-"):
                rows.append([label, (x.get("uni_name") or "").strip(), url])
    with open(os.path.join(config.SOURCES, "universities.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["category", "name", "website"])
        w.writerows(rows)
    say(f"saved {len(rows)} universities to sources/universities.csv")


def central_sources(only=None):
    psc_hosts = {_host("http://" + s) for _, s, _ in psc.PSC_SITES} | {"ukpsc.gov.in"}
    rows, seen = [], set()
    for fn in ("institutes.csv", "universities.csv"):
        p = os.path.join(config.SOURCES, fn)
        if not os.path.exists(p):
            continue
        for r in csv.DictReader(open(p, encoding="utf-8")):
            site = (r.get("website") or "").strip()
            if not site:
                continue
            h = _host(site if "://" in site else "http://" + site)
            if h in psc_hosts or h in seen:
                continue
            seen.add(h)
            rows.append(r)
    if only:
        rows = [r for r in rows if only.lower() in (r["category"] + " " + r["name"]).lower()]
    rows.sort(key=lambda r: 0 if r["category"] == "Recruitment Board" else 1)
    return rows


# ---------------------------------------------------------------- scanning
def scan_one(org, site, get_candidates, max_ocr, logs):
    log = [f"=== {org}  ({site})"]
    logs[org] = log
    t0 = time.time()
    try:
        cands = get_candidates(log)
    except Exception as e:
        log.append(f"  ERROR while finding notices: {type(e).__name__}: {e}")
        return [], False
    reached = any("NOT reachable" not in x for x in log[1:2]) or bool(cands)
    rows = []
    log.append(f"  notices to check: {len(cands)}")

    def one(c):
        try:
            return pipeline.process(c, max_ocr)
        except Exception as e:
            return None, f"error {type(e).__name__}: {e}"
    limit = SITE_LIMIT.get(group_of(cands), 480)

    def one_timed(c):
        if time.time() - t0 > limit:
            return None, f"skipped: site time limit {limit // 60} min reached"
        return one(c)
    with ThreadPoolExecutor(max_workers=4) as ex:      # 4 notices of one site at a time
        for c, (row, why) in zip(cands, ex.map(one_timed, cands)):
            log.append(f"    - {c.title[:100]} -> {why}")
            if row:
                rows.append(row)
    log.append(f"  kept {len(rows)}  ({int(time.time() - t0)} s)")
    return rows, reached


SITE_LIMIT = {"psc": 1200, "central": 480, "other": 2400}   # seconds per website


def group_of(cands):
    return cands[0].group if cands else "central"


def dedupe(rows):
    """Same advertisement found twice (web page + its PDF): keep the row that has the last date."""
    out, seen = [], set()
    rows = sorted(rows, key=lambda r: (r.get("_last") is None, r.get("Eligibility") == "See notice"))
    for r in rows:
        keys = [("u", r["Link"].lower().rstrip("/"))]
        if r.get("Row type") == "Update":   # an update notice shares the ad's advt no; dedupe it only by link/title
            keys = [("uu", r["Link"].lower().rstrip("/")), ("up", r["Organisation"], r["Post / Vacancy"].lower()[:80])]
            if any(k in seen for k in keys):
                continue
            seen.update(keys)
            out.append(r)
            continue
        if r.get("Advt No"):
            keys.append(("a", r["Organisation"], re.sub(r"[^a-z0-9]", "", r["Advt No"].lower())))
        keys.append(("p", r["Organisation"], r["Post / Vacancy"].lower()[:60], r["Last date"]))
        if any(k in seen for k in keys):
            continue
        seen.update(keys)
        out.append(r)
    return out


def mark_new(rows, group):
    path = os.path.join(config.CACHE, f"seen_{group}.json")
    seen = set(json.load(open(path))) if os.path.exists(path) else set()
    for r in rows:
        r["New?"] = "" if r["Link"] in seen else "NEW"
    os.makedirs(config.CACHE, exist_ok=True)
    json.dump(sorted(seen | {r["Link"] for r in rows}), open(path, "w"))


def sort_rows(rows):
    far = dt.date(2100, 1, 1)
    rows.sort(key=lambda r: (r["_last"] or far, r["Organisation"]))


DONE_ROWS = []          # rows of reports already made in this run (to mark extra rows found by the main scan too)


def _norm_advt(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def mark_known(rows):
    """For job-alert rows: say whether the main scan (this run, or the last saved one) found it too."""
    import csv as _csv
    known = list(DONE_ROWS)
    for g in ("psc", "central"):
        p = os.path.join(config.RESULTS, f"{g}_{config.TODAY.isoformat()}.csv")
        if not any(r.get("_group") == g for r in known) and os.path.exists(p):
            known += list(_csv.DictReader(open(p, encoding="utf-8-sig")))
    links = {k.get("Link", "").lower().rstrip("/") for k in known}
    advts = {_norm_advt(k.get("Advt No")) for k in known if len(_norm_advt(k.get("Advt No"))) >= 4}
    for r in rows:
        hit = r["Link"].lower().rstrip("/") in links or (len(_norm_advt(r.get("Advt No"))) >= 4 and
                                                         _norm_advt(r.get("Advt No")) in advts)
        r["Status"] += " | also in main report" if hit else " | NOT in main report"


def run_group(group, jobs, workers, max_ocr, title):
    """jobs: list of (org, site, get_candidates)."""
    logs, rows, reached = {}, [], 0
    done = 0
    say(f"\n{title}: {len(jobs)} sites")
    ex = ThreadPoolExecutor(max_workers=workers)
    futs = {ex.submit(scan_one, org, site, fn, max_ocr, logs): org for org, site, fn in jobs}
    pending = set(futs)
    stuck_after = 900          # if no website finishes for 15 minutes, stop waiting for the stuck ones
    while pending:
        finished, pending = wait(pending, timeout=stuck_after, return_when=FIRST_COMPLETED)
        if not finished:
            for f in pending:
                org = futs[f]
                logs.setdefault(org, [f"=== {org}"]).append("  STOPPED: no answer for 15 min, skipped")
                say(f"  skipped (stuck): {org}")
            break
        for f in finished:
            org = futs[f]
            try:
                r, ok = f.result()
            except Exception:
                r, ok = [], False
            rows += r
            reached += ok
            done += 1
            say(f"  [{done}/{len(jobs)}] {org}: {len(r)} open" + ("" if ok else "  (site not reachable)"))
            if done % 50 == 0:      # save what we have so far
                tmp = dedupe(list(rows))
                sort_rows(tmp)
                report.write(tmp, config.RESULTS, f"{group}_{config.TODAY.isoformat()}_partial", title + " (partial)",
                             f"partial: {done}/{len(jobs)} sites done")
    ex.shutdown(wait=False, cancel_futures=True)
    rows = dedupe(rows)
    sort_rows(rows)
    mark_new(rows, group)
    for x in rows:
        x["_group"] = group
    if group == "other":
        mark_known(rows)
    today = config.TODAY.isoformat()
    n_upd = sum(r.get("Row type") == "Update" for r in rows)
    stats = (f"Scan date {config.TODAY:%d-%m-%Y} | {len(rows) - n_upd} vacancies (open, or published in the last "
             f"{config.WINDOW_DAYS} days) | {n_upd} updates (admit card, result ...) | {sum(r['New?'] == 'NEW' for r in rows)} new | sites reached "
             f"{reached}/{len(jobs)} | {docs.ocr_status()} | browser {'on' if fetch.browser_available() else 'off'}")
    base = report.write(rows, config.RESULTS, f"{group}_{today}", title, stats)
    shutil.copy(base + ".html", os.path.join(config.RESULTS, f"latest_{group}.html"))
    with open(os.path.join(config.RESULTS, f"debug_{group}_{today}.txt"), "w", encoding="utf-8") as f:
        f.write(stats + "\n\n" + "\n".join("\n".join(logs[k]) for k in sorted(logs)))
    say(stats)
    say(f"saved {base}.html / .csv")
    DONE_ROWS.extend(rows)
    return base + ".html"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", nargs="?", default="all", choices=["all", "psc", "central", "other", "extra", "update-sources"])
    ap.add_argument("--only")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--insecure", action="store_true", help="also read sites whose SSL certificate is broken")
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--no-ocr", action="store_true")
    ap.add_argument("--today", help="pretend today is DD-MM-YYYY (testing)")
    ap.add_argument("--no-open", action="store_true", help="do not open the result in the browser")
    a = ap.parse_args()
    if a.what == "update-sources":
        return update_sources(a)
    if a.today:
        config.set_today(dt.datetime.strptime(a.today, "%d-%m-%Y").date())
    config.INSECURE = a.insecure
    config.USE_BROWSER = not a.no_browser
    config.USE_OCR = not a.no_ocr
    say(f"Vacancy scan for {config.TODAY:%d-%m-%Y}. Keeps: last date today or later, or (no last date) "
        f"published in the last {config.WINDOW_DAYS} days.")
    say(docs.ocr_status() + " | browser " + ("on" if fetch.browser_available() else
                                              "off (pip install playwright && python -m playwright install chromium)"))
    pages = []
    if a.what in ("all", "psc"):
        jobs = []
        for name, site, starts in psc.collect({}, a.only):
            jobs.append((name, site, lambda log, n=name, s=site, st=starts: psc.candidates_for(n, s, st, log)))
        if jobs:
            pages.append(run_group("psc", jobs, len(jobs), 10, "State PSC vacancies (9 PSCs)"))
    if a.what in ("all", "central"):
        srcs = central_sources(a.only if a.what == "central" else None)
        if a.limit:
            srcs = srcs[: a.limit]
        jobs = []
        for r in srcs:
            jobs.append((r["name"], r["website"], lambda log, n=r["name"], s=r["website"]:
                         discover(n, s, "central", max_pages=6, max_candidates=40, time_budget=180, log=log)[0]))
        if jobs:
            pages.append(run_group("central", jobs, a.workers, 6,
                                   "Govt vacancies - central bodies, institutes & universities"))
    if a.what == "extra":
        a.what = "other"
    if a.what in ("all", "other"):
        log0 = []
        table, seen_art = [], set()
        for x in aggregator.read_all(log0):
            key = x.get("direct") or x.get("article")
            if aggregator.wanted(x) and key not in seen_art:
                seen_art.add(key)
                table.append(x)
        if a.only and a.what == "other":
            table = [x for x in table if a.only.lower() in (x.get("source") or "").lower()]
        if a.limit and a.what == "other":
            table = table[: a.limit]
        say(" ".join(log0).strip() + f" | open/recent: {len(table)}")
        sections = {}
        for x in table:
            sections.setdefault(x["section"] or "Other", []).append(x)
        jobs = []
        for sec, rows in sections.items():
            for i in range(0, len(rows), 40):          # big lists in chunks of 40
                chunk = rows[i:i + 40]
                name = sec if len(rows) <= 40 else f"{sec} ({i // 40 + 1})"
                jobs.append((name, "job-alert", lambda log, rows=chunk: aggregator.candidates(rows, log)))
        if jobs:
            pages.append(run_group("other", jobs, 6, 6,
                                   "Other websites - freejobalert / govtjobsalert / linkingsky / sarkariresult (each checked on the official notice)"))
    pipeline.save_result_cache()
    if pages and not a.no_open:
        try:
            import webbrowser
            for p in pages:
                webbrowser.open("file:///" + os.path.abspath(p).replace("\\", "/"))
        except Exception:
            pass


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)          # do not wait for threads still stuck on a dead website
