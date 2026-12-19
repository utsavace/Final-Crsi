"""Finding dates in English and Hindi text: last date, publish date, dates in URLs."""
import datetime as dt
import re

from . import config

DEV = str.maketrans("०१२३४५६७८९", "0123456789")
EN_MON = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
HI_MON = {"जनवरी": 1, "फरवरी": 2, "फ़रवरी": 2, "मार्च": 3, "अप्रैल": 4, "अप्रेल": 4, "मई": 5, "जून": 6,
          "जुलाई": 7, "अगस्त": 8, "सितंबर": 9, "सितम्बर": 9, "अक्टूबर": 10, "अक्तूबर": 10,
          "नवंबर": 11, "नवम्बर": 11, "दिसंबर": 12, "दिसम्बर": 12}

_N = re.compile(r"(?<![\d/])(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})(?![\d/])")
_ISO = re.compile(r"(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)")
_DMY = re.compile(r"\b(\d{1,2})(?:st|nd|rd|th)?[\s,.-]*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s,.-]*(\d{4})\b", re.I)
_MDY = re.compile(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b", re.I)
_HIN = re.compile(r"(\d{1,2})\s*(" + "|".join(HI_MON) + r")[,\s]*(\d{4})")


def norm(text):
    t = (text or "").translate(DEV).replace("‌", "").replace("‍", "")
    t = re.sub(r"(\d)\s?[.,]{2}\s?(\d)", r"\1.\2", t)      # OCR: "12.,2026" -> "12.2026"
    # superscript ordinals land on their own line / after a space in PDF text: "28\nth December" -> "28th December"
    t = re.sub(r"(?<!\d)(\d{1,2})[ \t]*\n?[ \t]*(st|nd|rd|th)\b(?=[\s,.-]*(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))",
               r"\1\2", t, flags=re.I)
    return _OCRDATE.sub(_fix_ocr_date, t)


# OCR text layers in some PDFs write dates as "O5.L2.2O26" (O for 0, L/l/I for 1)
_OCRDATE = re.compile(r"(?<![A-Za-z0-9])[0-9OoLlI]{1,2}[./-][0-9OoLlI]{1,2}[./-][0-9OoLlI]{4}(?![A-Za-z0-9])")
_OCRMAP = str.maketrans("OoLlI", "00111")


def _fix_ocr_date(m):
    s = m.group(0)
    if sum(ch.isdigit() for ch in s) < 4 or not re.search(r"[OoLlI]", s):
        return s
    return s.translate(_OCRMAP)


def _mk(y, m, d):
    y = int(y)
    if y < 100:
        y += 2000
    try:
        x = dt.date(y, int(m), int(d))
    except ValueError:
        return None
    return x if 2015 <= x.year <= 2035 else None


def find_dates(text):
    """List of (position, date) for every date found."""
    text = norm(text)
    out = []
    for m in _N.finditer(text):
        d = _mk(m.group(3), m.group(2), m.group(1))
        if d is None and "4" in m.group(1) + m.group(2):
            # OCR of Hindi fonts reads 1 as 4: try that only when the date is otherwise impossible
            d = _mk(m.group(3), m.group(2).replace("4", "1") if int(m.group(2)) > 12 else m.group(2),
                    m.group(1).replace("4", "1") if int(m.group(1)) > 31 else m.group(1))
        if d:
            out.append((m.start(), d))
    for m in _ISO.finditer(text):
        d = _mk(m.group(1), m.group(2), m.group(3))
        if d:
            out.append((m.start(), d))
    for m in _DMY.finditer(text):
        d = _mk(m.group(3), EN_MON[m.group(2).lower()[:3]], m.group(1))
        if d:
            out.append((m.start(), d))
    for m in _MDY.finditer(text):
        d = _mk(m.group(3), EN_MON[m.group(1).lower()[:3]], m.group(2))
        if d:
            out.append((m.start(), d))
    for m in _HIN.finditer(text):
        d = _mk(m.group(3), HI_MON[m.group(2)], m.group(1))
        if d:
            out.append((m.start(), d))
    out.sort()
    # drop duplicates at the same spot found by two patterns
    res, last = [], -10
    for p, d in out:
        if p - last > 3:
            res.append((p, d))
            last = p
    return res


LAST = re.compile(
    r"last\s*date|closing\s*date|close[sd]?\s*on|on\s*or\s*before|not\s*later\s*than|deadline|"
    r"apply\s*(?:by|before|till|upto|up\s*to)|last\s*day|due\s*date|end\s*date|"
    r"walk[\s-]*in(?:\s*interview)?(?:\s*(?:on|date|will\s*be\s*held))|date\s*of\s*(?:walk|interview)|"
    r"interview\s*(?:on|will\s*be\s*(?:held|conducted)\s*on)|extended\s*(?:up\s*to|upto|till|to)|"
    r"अंतिम\s*तिथि|अन्तिम\s*तिथि|अंतिम\s*दिनांक|अन्तिम\s*दिनांक|अंतिम\s*तारीख|तक\s*आवेदन|बंद\s*होने", re.I)
WEAK = re.compile(r"\btill\b|\bupto\b|\bup\s*to\b|तक", re.I)
APPLY = re.compile(r"appl|online|submi|receipt|form|registration|आवेदन|ऑनलाइन|पंजीकरण|फॉर्म", re.I)
REF = re.compile(r"\bage\b|born|birth|experience|letter\s*no|memo|resolution|notification\s*no|o\.?m\.?\s*no|"
                 r"gazette|dated|vide|आयु|उम्र|जन्म|पत्रांक|ज्ञापांक|संकल्प|अधिसूचना\s*संख्या|अनुभव", re.I)
PAYMENT = re.compile(r"fee|payment|भुगतान|शुल्क", re.I)


def last_date(text):
    """(date, how) for the application last date, or (None, None).
    Only dates sitting next to a deadline phrase count; dates in references
    (letters, age ranges, experience) are ignored."""
    text = norm(text)
    strong, weak = [], []
    for pos, d in find_dates(text):
        before = text[max(0, pos - 150): pos]
        after = text[pos: pos + 40]
        lab = None
        for m in LAST.finditer(before):
            lab = m
        if lab is not None:
            between = before[lab.end():]
            if REF.search(between) or len(between) > 110:
                lab = None
        if lab is None and re.search(r"\d{2,4}\s*(?:to|till|until|upto|-|–|से)\s*$", before[-25:], re.I) \
                and APPLY.search(before[-160:]) and not REF.search(before[-80:]):
            strong.append((2, d))          # "applications from 20/11/2026 to 21/12/2026"
            continue
        if lab is None:
            # "... 15.12.2026 तक" / "upto 15.12.2026" style
            if WEAK.search(after[:25]) or WEAK.search(before[-20:]):
                if APPLY.search(before[-120:]) and not REF.search(before[-60:]):
                    weak.append(d)
            continue
        pre = re.split(r"\n|\. |\||;", before[max(0, lab.start() - 45): lab.start()])[-1]
        immediate = pre + before[lab.start():]          # same line: words before the label + label -> date
        ctx = before[max(0, lab.start() - 60):] + after
        if APPLY.search(immediate) and not PAYMENT.search(immediate):
            score = 3
        elif PAYMENT.search(immediate):
            score = 1
        elif APPLY.search(ctx):
            score = 2
        else:
            score = 1
        strong.append((score, d))
    lo = config.TODAY - dt.timedelta(days=730)
    hi = config.TODAY + dt.timedelta(days=config.MAX_FUTURE_DAYS)
    strong = [(s, d) for s, d in strong if lo <= d <= hi]
    weak = [d for d in weak if lo <= d <= hi]
    if strong:
        best = max(s for s, _ in strong)
        return max(d for s, d in strong if s == best), "labelled"
    if weak:
        return max(weak), "till/तक phrase"
    return None, None


WITHIN = re.compile(r"within\s*(\d{1,2})\s*days|(\d{1,2})\s*दिनों?\s*(?:के\s*)?(?:अंदर|भीतर|अन्दर)", re.I)


# A period that is not "apply within N days of this notice": hard copy to reach after applying online,
# or counted from the (unknown) day the advertisement appears in Employment News / Rozgar Samachar.
WITHIN_NOT = re.compile(r"hard\s*cop|print\s*out|printout|physical\s*copy|should\s*reach|must\s*reach|"
                        r"after\s*(?:the\s*)?(?:last|closing)\s*date|employment\s*news|rozgar\s*samachar|"
                        r"employment\s*news\s*paper|employment\s*newspaper|रोजगार\s*समाचार|must\s*be\s*sent|"
                        r"(?:from|after)\s*(?:the\s*)?(?:date\s*of\s*)?(?:closing|close|final\s*submission|submission|"
                        r"last\s*date)|हार्ड\s*कॉपी|बंद\s*होने|जमा\s*करने\s*की\s*तारीख|अंतिम\s*तिथि\s*(?:के\s*)?(?:बाद|से)", re.I)


def within_days(text):
    t = norm(text)
    for m in WITHIN.finditer(t):
        around = t[max(0, m.start() - 160): m.end() + 120]
        if WITHIN_NOT.search(around):
            continue
        return int(m.group(1) or m.group(2))
    return None


PUB = re.compile(r"dated|date[d]?\s*[:\-]|\bdt\.?|दिनांक|दि\.|issued\s*on|published\s*on|uploaded\s*on|posted\s*on", re.I)
ADVT = re.compile(r"advt|advertisement|notification|employment\s*notice|vacancy|विज्ञापन|अधिसूचना|no\.|संख्या", re.I)


def publish_from_text(text, head_chars=900):
    """Date the notice was issued, read from its top part."""
    head = norm(text)[:head_chars]
    cands = []
    for pos, d in find_dates(head):
        if d > config.TODAY + dt.timedelta(days=2):
            continue
        before = head[max(0, pos - 60): pos]
        if PUB.search(before[-25:]) or ADVT.search(before):
            cands.append((0 if ADVT.search(before) else 1, pos, d))
    if not cands:
        return None
    cands.sort()
    return cands[0][2]


_URL_YMD = re.compile(r"(?<!\d)(20[12]\d)[-_]?(0[1-9]|1[0-2])[-_]?([0-3]\d)(?!\d)")
_URL_DMY = re.compile(r"(?<!\d)([0-3]?\d)[-_.]([01]?\d)[-_.](20[12]\d)(?!\d)")
_URL_YM = re.compile(r"/(20[12]\d)/(0[1-9]|1[0-2])/")


def from_url(url):
    """(date, exact?) taken from the file name / path, or (None, None)."""
    u = norm(url)
    for m in _URL_DMY.finditer(u):
        d = _mk(m.group(3), m.group(2), m.group(1))
        if d and d <= config.TODAY + dt.timedelta(days=2):
            return d, True
    for m in _URL_YMD.finditer(u):
        d = _mk(m.group(1), m.group(2), m.group(3))
        if d and d <= config.TODAY + dt.timedelta(days=2):
            return d, True
    m = _URL_YM.search(u)
    if m:
        d = _mk(m.group(1), m.group(2), 1)
        if d:
            return d, False
    return None, None


def from_pdf_meta(s):
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", s or "")
    return _mk(*m.groups()) if m else None


def from_http(lm):
    try:
        from email.utils import parsedate_to_datetime
        return parsedate_to_datetime(lm).date()
    except Exception:
        return None


def fmt(d):
    return d.strftime("%d-%m-%Y") if d else ""
