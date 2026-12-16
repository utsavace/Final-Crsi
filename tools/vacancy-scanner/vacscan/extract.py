"""Reading the fields of an advertisement: post name, number of vacancies, eligibility,
age limit, Regular/Contract and advertisement number."""
import re

from .dates import norm
from .docs import clean

CONTRACT = re.compile(
    r"contract(?:ual)?|ad[\s-]*hoc|on\s*project|project\s*(?:staff|position|assistant|associate|scientist|"
    r"technical|fellow|manager|engineer)|walk[\s-]*in|consultant|guest\s*(?:faculty|lecturer)|visiting|outsourc|"
    r"temporary|tenure\s*basis|fixed\s*(?:pay|term|tenure)|consolidated\s*(?:pay|salary|emoluments)|"
    r"young\s*professional|\bjrf\b|\bsrf\b|research\s*(?:fellow|associate|assistant)|\bintern\b|apprentice|"
    r"co-?terminus|empanel|retired|re-?employ|संविदा|अनुबंध|अस्थायी|मानदेय|अतिथि", re.I)
REGULAR = re.compile(
    r"regular\s*basis|on\s*regular|permanent|direct\s*recruitment|deputation|absorption|pay\s*matrix|"
    r"pay\s*level|level[\s-]*\d{1,2}\b|7th\s*cpc|pay\s*band|grade\s*pay|probation|"
    r"नियमित|स्थायी|सीधी\s*भर्ती|वेतन\s*स्तर|पे\s*मैट्रिक्स|वेतनमान|प्रतिनियुक्ति|परिवीक्षा", re.I)


def vtype(title, text):
    t, b = norm(title), norm(text)[:6000]
    ct, rt = CONTRACT.search(t), REGULAR.search(t)
    if ct and not rt:
        return "Contract"
    if rt and not ct:
        return "Regular"
    c, r = len(CONTRACT.findall(b)), len(REGULAR.findall(b))
    if c == 0 and r == 0:
        return "Not clear"
    if c >= 2 * r + 1:
        return "Contract"
    if r >= 2 * c + 1:
        return "Regular"
    return "Both / mixed"


_VAC = [
    r"total\s*(?:no\.?\s*of\s*)?(?:vacanc\w*|posts?)\s*[:\-–=]?\s*(\d{1,4})\b",
    r"(?:no\.?|number)\s*of\s*(?:posts?|vacanc\w*)\s*[:\-–=]?\s*(\d{1,4})\b",
    r"\b(\d{1,4})\s*\(\s*[a-z\s-]{3,20}\)\s*(?:posts?|vacanc)",
    r"\b(\d{1,4})\s*(?:nos?\.?\s*)?(?:posts|vacancies)\b",
    r"(?:one|single)\s*(?:post|vacancy|position)",
    r"कुल\s*[-–:]?\s*(\d{1,4})\s*(?:\(|पद|रिक्त)",
    r"(\d{1,4})\s*(?:\(\s*[^\)]{1,30}\)\s*)?(?:रिक्त\s*)?पदों",
]
_VACRE = [re.compile(p, re.I) for p in _VAC]
WORDNUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
           "nine": 9, "ten": 10}


def vacancies(title, text):
    for src in (norm(title), norm(text)[:12000]):
        for p in _VACRE:
            m = p.search(src)
            if not m:
                continue
            if not m.groups():
                return 1
            n = int(m.group(1))
            if 0 < n < 2000 and not 1990 <= n <= 2100:
                return n
        m = re.search(r"\b(one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:\(\d+\)\s*)?(?:posts?|positions?|vacanc)", src, re.I)
        if m:
            return WORDNUM[m.group(1).lower()]
    return None


ELIG = re.compile(
    r"(essential\s*qualifications?|educational\s*qualifications?|minimum\s*(?:educational\s*)?qualifications?|"
    r"qualifications?\s*(?:and|&)\s*experience|eligibility\s*(?:criteria|conditions)?|qualification\s*required|"
    r"शैक्षणिक\s*योग्यता|शैक्षिक\s*योग्यता|अनिवार्य\s*(?:शैक्षणिक\s*)?(?:अर्हता|योग्यता)|न्यूनतम\s*शैक्षणिक\s*योग्यता)"
    r"\s*[:\-–—)]*\s*", re.I)
QUAL = re.compile(r"degree|graduat|b\.?\s?tech|m\.?\s?tech|m\.?\s?sc|b\.?\s?sc|ph\.?\s?d|mbbs|\bmd\b|\bms\b|diploma|"
                  r"10th|12th|10\+2|matric|class\s*(?:x|xii|10|12)|\bpass|master|bachelor|\bb\.?\s?e\b|\bm\.?\s?e\b|"
                  r"\bca\b|llb|ll\.b|mba|b\.?\s?com|m\.?\s?com|\biti\b|b\.?\s?pharm|m\.?\s?pharm|nursing|net\b|gate\b|"
                  r"स्नातक|स्नातकोत्तर|डिग्री|उत्तीर्ण|डिप्लोमा|मैट्रिक|इंटर|उपाधि", re.I)
MENU = re.compile(r"admission|alumni|login|contact\s*us|home\b|menu|fee\s*structure|scholarship|programmes?\b|"
                  r"click\s*here|download", re.I)


def eligibility(text):
    t = norm(text)
    for m in ELIG.finditer(t):
        seg = t[m.end(): m.end() + 600]
        seg = re.split(r"\n\s*(?:\d{1,2}|[ivx]{1,4}|[a-h])\s*[.)]\s+(?=[A-Zअ-ह])|desirable|वांछनीय|age\s*limit|आयु\s*सीमा|"
                       r"how\s*to\s*apply|pay\s*(?:scale|level)|selection", seg, flags=re.I)[0]
        seg = clean(seg)
        if len(seg) < 15 or MENU.search(seg[:120]):
            continue
        # prefer the English sentence if the notice is bilingual
        eng = re.search(r"[A-Z][A-Za-z.,/()&'\-\s]{30,}", seg)
        if eng and re.search(r"[ऀ-ॿ]", seg[:40]):
            seg = clean(eng.group(0))
        seg = seg.lstrip(" ,.;:-–—)ःः*|")
        if len(seg) < 15 or not QUAL.search(seg[:140]):
            continue
        return seg[:260]
    for line in t.split("\n"):
        line = clean(line)
        if 15 <= len(line) <= 260 and QUAL.search(line) and not MENU.search(line) and \
                re.search(r"degree|graduat|pass|passed|qualification|उत्तीर्ण|डिग्री|स्नातक", line, re.I):
            return line
    return None


AGE = re.compile(r"(?:upper\s*age\s*limit|age\s*limit|maximum\s*age|age|आयु\s*सीमा|अधिकतम\s*आयु|उम्र\s*सीमा)"
                 r"[^\d]{0,80}?(\d{2})\s*(?:years|yrs|वर्ष|साल)", re.I)


def age_limit(text):
    m = AGE.search(norm(text)[:15000])
    if m and 18 <= int(m.group(1)) <= 70:
        return f"max {m.group(1)} yrs"
    return None


ADVT_NO = re.compile(r"(?:advt\.?|advertisement|notification|employment\s*notice|विज्ञापन)\s*(?:no\.?|number|संख्या|सं\.?)"
                     r"\s*[:\-–.]*\s*([A-Za-z0-9][A-Za-z0-9./\-~() ]{1,40}?)(?=\s*/?\s*(?:,|dated|date|dt|दिनांक|\n|$|for|के))", re.I)


def advt_no(title, text):
    for src in (norm(title), norm(text)[:3000]):
        m = ADVT_NO.search(src)
        if m:
            v = m.group(1).strip(" .-/")
            if re.search(r"\d", v):
                return v[:40]
    return None


from .classify import GENERIC, POST_WORD

TITLE_POST = [
    r"(?:for\s*(?:the\s*)?|to\s*the\s*|of\s*)(?:posts?|positions?)\s*of\s*[\"“']?(.{3,90}?)[\"”']?(?=\s*(?:\(|\bon\s|\bin\s|\bat\s|\bunder\b|\bfor\s|\bpurely\b|\bagainst\b|\bsanctioned\b|\bfunded\b|\bwith\b|,|\.\s|;|-\s|$))",
    r"(?:recruitment|engagement|appointment|selection)\s*(?:of|to|for)\s*(?:the\s*)?(?:posts?\s*of\s*)?(.{3,90}?)(?=\s*(?:\(|\bon\s|\bin\s|\bat\s|\bunder\b|\bfor\s|\bpurely\b|\bagainst\b|,|\.\s|;|$))",
    r"name\s*of\s*(?:the\s*)?posts?\s*[:\-–]\s*(.{3,80}?)(?=\n|\s{2,}|$)",
    r"(.{3,80}?)\s*(?:के\s*)?(?:पद|पदों)\s*(?:पर|हेतु|के\s*लिए)",
]
_TP = [re.compile(p, re.I) for p in TITLE_POST]
JUNK = re.compile(r"^(?:the|a|an|following|various|different|one|two|this|these|such|initial|vacant)\b|"
                  r"\bno\.?\s*of\b|sr\.?\s*no|s\.?\s*no|\bposting\b|^\W|^\d", re.I)
PREFIX = re.compile(r"^(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*)?(?:advertisement|advt\.?|notification|notice|walk[\s-]*in"
                    r"(?:\s*interview)?|applications?\s*(?:are\s*)?invited|recruitment|vacancy|engagement|"
                    r"inviting\s*applications?)\s*(?:for|of|to|regarding)?\s*(?:the\s*)?(?:posts?\s*of\s*)?", re.I)


ORGLIKE = re.compile(r"institute|council|university|ministry|government|govt|department|deptt|india|hospital|"
                     r"college|centre|center|commission|limited|corporation|सरकार|संस्थान|विभाग|आयोग|परिषद|"
                     r"\b(?:kb|mb)\b|category|publication", re.I)


def _ok_post(v):
    v = clean(v).strip(" :-–,\"'“”|")
    if 3 <= len(v) <= 100 and not JUNK.search(v) and not GENERIC.match(v) and not ORGLIKE.search(v):
        return v
    return None


def post_name(title, text):
    t = clean(norm(title))
    for p in _TP:
        m = p.search(t)
        if m and _ok_post(m.group(1)):
            return _ok_post(m.group(1))
    if t and not GENERIC.match(t) and len(t) >= 8 and not re.search(r"\(\s*[\d.]+\s*(?:kb|mb)\s*\)", t, re.I):
        short = PREFIX.sub("", t).strip(" :-–,.")
        short = re.split(r"\s*/?\s*(?:advt\.?|advertisement)\s*no\b", short, flags=re.I)[0].strip(" /:-–,.")
        if (POST_WORD.search(short) or re.search(r"positions?|posts?|vacanc", short, re.I)) and len(short) <= 120:
            return short
    raw = norm(text)[:4000]
    body = clean(raw)
    for p, src in ((_TP[0], body), (_TP[1], body), (_TP[2], raw)):
        for m in p.finditer(src):
            v = _ok_post(m.group(1))
            if v and POST_WORD.search(v):
                return v
    for line in norm(text)[:3000].split("\n"):
        v = _ok_post(line)
        if v and POST_WORD.search(v) and len(v) <= 80 and not re.search(r"\d{4}|@|www|http", v):
            return v
    return t[:120] if t else None
