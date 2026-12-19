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


# Website noise around a link title: icon names, "Post Date: ... |", sizes, "View", "DOWNLOAD"
_ICONS = r"calendar_month|calendar_today|event_note|arrow_forward(?:_ios)?|arrow_right_alt|chevron_right|" \
         r"picture_as_pdf|file_download|open_in_new|visibility|description|campaign|new_releases"
_MON = r"jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec"
NOISE = [
    re.compile(r"\b(?:" + _ICONS + r")\b", re.I),
    re.compile(r"^\s*(?:post(?:ed)?\s*(?:date|on)|date|dated|upload(?:ed)?\s*(?:date|on))\s*[:\-]?\s*"
               r"\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*[|:\-–]?\s*", re.I),
    re.compile(r"^\s*\d{1,2}\s*(?:" + _MON + r")[a-z]*\.?,?\s*(?:\d{4})?\s*[|:\-–]?\s*(?=\D)", re.I),
    re.compile(r"^\s*(?:" + _MON + r")[a-z]*\.?\s*\d{1,2},?\s*\d{4}\s*[|:\-–]?\s*", re.I),
    re.compile(r"^\s*\d{1,3}\s*[|.)\-]?\s+(?=[A-Za-z\u0900-\u097F])"),
    re.compile(r"\(\s*[\d.]+\s*(?:kb|mb)\s*\)|\(\s*opens\s*in\s*(?:a\s*)?new\s*(?:window|tab)\s*\)|"
               r"\(\s*(?:hindi|english)\s*\)", re.I),
    re.compile(r"(?:\s*\b(?:view\s*details?|view|download|click\s*here|read\s*more|new)\b\s*)+$", re.I),
    re.compile(r"\s*posted\s*on\s*:?.*$", re.I),
]
APP_FORM_PREFIX = re.compile(r"^(?:download\s*)?(?:the\s*)?(?:prescribed\s*)?(?:advertisement\s*(?:&|and)\s*)?"
                             r"applica?tion\s*(?:format|form|proforma)s?\b\s*(?:for\s*(?:the\s*)?(?:direct\s*recruitment\s*"
                             r"(?:of|to)\s*)?(?:posts?\s*of\s*)?)?", re.I)
# Text that is never a post name (sentence pieces, help text, form labels)
BAD_POST = re.compile(r"contact\s*support|^applica?tion\s*(?:form|format)s?$|^user\s*manual|"
                      r"^(?:advertisement|advt\.?)\s*(?:&|and)?\s*(?:application\s*form)?$|"
                      r"^(?:recruitment|walk[\s-]*in)\s*(?:notice|notification|advertisement)?\s*$|portal$", re.I)
_LOWER_START = re.compile(r"[a-z]")       # a sentence piece ("vacancies earmarked", "number if you need ...")
_TAIL = re.compile(r"\s+(?:shall|will|is|are|was|were|has|have|may|on|for|in|at|with|under)(?:\s+be)?\s*$", re.I)


def clean_title(t):
    """Link text without website noise: 'calendar_month December 16, 2026 RECRUITMENT NOTICE ...' ->
    'RECRUITMENT NOTICE ...'; 'Post Date: 14/12/2026 | Walk-In ...' -> 'Walk-In ...'."""
    t = clean(t or "").lstrip("_*#•·▪►» ").strip()
    for _ in range(2):
        for rx in NOISE:
            t = rx.sub(" ", t).strip(" |:-–,")
        t = clean(t)
    m = re.match(r"^(?:advertisement|advt\.?)\s*no\.?\s*(\d{1,4})\s*(?:/|of|year)?\s*(20\d\d)\b", t, re.I)
    if m:
        return f"Advertisement No. {m.group(1)}/{m.group(2)}"
    return t


def bad_post(v):
    """True when a post name is junk (used again on remembered rows)."""
    v = clean(v or "")
    return not v or bool(BAD_POST.search(v)) or bool(_LOWER_START.match(v)) or bool(re.search(r"\b(?:" + _ICONS + r")\b", v))


def _ok_post(v):
    v = clean(v).strip(" :-–,\"'“”|")
    v = _TAIL.sub("", v).strip(" :-–,")
    if 3 <= len(v) <= 100 and not JUNK.search(v) and not GENERIC.match(v) and not ORGLIKE.search(v) \
            and not bad_post(v):
        return v
    return None


def _from_ctx(ctx, title):
    """Post name from the text around the link (table row / list item), e.g.
    '1 | Young Professional-I | 12-12-2026 | Advertisement & Application Form (Hindi)'."""
    if not ctx:
        return None
    rest = clean(ctx).replace(clean(title or ""), " | ")
    for m in (p.search(rest) for p in _TP[:2]):
        if m and _ok_post(m.group(1)) and POST_WORD.search(m.group(1)):
            return _ok_post(m.group(1))
    for part in re.split(r"\s*\|\s*|\n", rest):
        v = _ok_post(clean_title(part))
        if v and POST_WORD.search(v) and len(v) <= 90 and not re.search(r"\d{4}|@|www|http", v):
            return v
    return None


def post_name(title, text, ctx=""):
    t = clean_title(norm(title))
    t = APP_FORM_PREFIX.sub("", t).strip(" :-–,.") or t
    for p in _TP:
        m = p.search(t)
        if m and _ok_post(m.group(1)):
            return _ok_post(m.group(1))
    if t and not GENERIC.match(t) and len(t) >= 8 and not re.search(r"\(\s*[\d.]+\s*(?:kb|mb)\s*\)", t, re.I):
        short = PREFIX.sub("", t).strip(" :-–,.")
        short = re.split(r"\s*/?\s*(?:advt\.?|advertisement)\s*no\b", short, flags=re.I)[0].strip(" /:-–,.")
        # "temporary position of Young Professional" -> "Young Professional"
        short = re.sub(r"^(?:[a-z]+\s+){0,3}(?:posts?|positions?)\s+of\s+", "", short).strip(" :-–,.")
        if (POST_WORD.search(short) or re.search(r"positions?|posts?|vacanc", short, re.I)) and len(short) <= 120 \
                and not bad_post(short):
            return short
    v = _from_ctx(ctx, title)
    if v:
        return v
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
    # nothing better: the advertisement's own title, cleaned
    if t and not bad_post(t):
        return t[:120]
    v = clean_title(ctx)[:120] if ctx else ""
    return v if v and not bad_post(v) else (t[:120] if t else clean(title or "")[:120] or None)


# ---------------------------------------------------------------- post list from the notice
# A link title that says only what kind of advertisement it is, not which posts:
# "Non-Faculty Advertisement", "_Faculty Recruitment", "Non-Teaching Positions", "Recruitment Notice 2026" ...
GENERIC_POST = re.compile(
    r"^(?:(?:advertisement|advt\.?|notification|notice|recruitment|employment|corrigendum)\s*(?:no\.?)?\s*[\d/.\-]*\s*)?"
    r"(?:(?:for|of|regarding)\s*)?(?:the\s*)?(?:recruitment\s*(?:of|for|to)\s*)?"
    r"(?:(?:regular|contractual|temporary|direct|various|ad[\s-]*hoc)\s*)?"
    r"(?:(?:non[\s-]*)?(?:faculty|teaching|academic|technical|administrative|ministerial)(?:\s*(?:&|and|/)\s*"
    r"(?:non[\s-]*)?(?:faculty|teaching|academic|technical|administrative))?\s*(?:staff\s*)?)?"
    r"(?:recruitment|advertisement|advt\.?|positions?|posts?|vacanc(?:y|ies)|notice|notification|openings?|jobs?|"
    r"rolling\s*advertisement)?"
    r"(?:\s*(?:notice|notification|advertisement|drive))?"
    r"(?:\s*(?:at|in)\s+[\w\s.&()-]{2,40})?"
    r"\s*[-–:]?\s*(?:(?:no\.?\s*)?[\d/.\-]+|20\d\d(?:\s*-\s*\d{2,4})?|\(.*?\))?\s*(?:new|pdf|download)?\s*$", re.I)

_TITLE_HEAD = (r"(?:(?:senior|junior|deputy|assistant|associate|principal|chief|additional|joint|technical|library|medical|"
               r"executive|section|superintending|sports|hindi|security|estate|system|systems|scientific|staff|lab|"
               r"laboratory|administrative|accounts|finance|personal|private|store|stores|hostel|office|public\s*relations|"
               r"training\s*(?:and|&)\s*placement|placement|internal\s*audit|audit|legal|research|project|nursing|"
               r"multi[\s-]*tasking|lower\s*division|upper\s*division|works|physical\s*education)\s+){0,3}")
_TITLE_NOUN = (r"(?:registrar|professor|assistant|engineer|officer|librarian|superintendent|technician|accountant|"
               r"analyst|programmer|director|manager|secretary|nurse|pharmacist|attendant|clerk|stenographer|steno|"
               r"driver|scientist|executive|controller|warden|coordinator|instructor|lecturer|consultant|fellow|operator|"
               r"inspector|draughtsman|caretaker|physiotherapist|counsell?or|staff)")
_POST_IN_TABLE = re.compile(
    r"(?:^|\n|\|)\s*(\d{1,2}\s*[.)|-]?\s+|[ivx]{1,4}[.)]\s+)?"
    r"(" + _TITLE_HEAD + _TITLE_NOUN + r"(?:\s*(?:grade|gr\.?)\s*[-–]?\s*(?:i{1,3}|iv|[1-3])\b|\s*[-–]\s*(?:i{1,3}|iv|[1-3])\b)?"
    r"(?:\s*\((?:civil|electrical|mechanical|electronics|it|computer[\w\s]*|cse|ece|ee|me|ce|sg|ss|ug|pg|hindi|"
    r"library|lab|sports|estate)\))?)"
    r"(?=\s*(?:\||\n|\(|$|\d|level|pay|ur\b|gen\b|-|–|:|\*))", re.I)
_BARE_NOUN = re.compile(r"^(?:assistant|engineer|officer|director|manager|executive|secretary|staff|operator|fellow|"
                        r"consultant|controller|coordinator|registrar|instructor)$", re.I)
_TEXT_END = re.compile(r"general\s*(?:instructions|conditions)|terms\s*(?:and|&)\s*conditions|how\s*to\s*apply|"
                       r"important\s*instructions|instructions\s*(?:to|for)\s*(?:the\s*)?(?:candidates|applicants)", re.I)


def is_generic_post(v):
    v = clean(v or "").strip(" _-–:|")
    return not v or bool(GENERIC_POST.match(v)) or bool(BAD_POST.search(v))


def posts_from_text(text, max_len=140):
    """Names of the posts in a notice's table: 'Assistant Registrar, Junior Assistant and More'.
    Only the part before the general instructions is read, so the signing officer
    ('Deputy Registrar (Admn.)' at the end) is not taken for a post."""
    t = (text or "")[:40000]
    m = _TEXT_END.search(t, min(300, len(t) // 3))
    if m:
        t = t[:m.start()]
    else:
        t = t[:max(800, int(len(t) * 0.6))]
    names, seen = [], set()
    for m in _POST_IN_TABLE.finditer(t):
        serial, v = m.group(1), clean(m.group(2)).strip(" -–")
        v = re.sub(r"\s+", " ", v)
        v = re.sub(r"\s*\b(?:grade|gr\.?)\s*[-–]?\s*(?=(?:i{1,3}|iv|[1-3])\b)", " Grade-", v, flags=re.I)
        k = re.sub(r"[\s\-–]", "", v.lower())
        if (_BARE_NOUN.match(v) and not serial) or k in seen or len(v) > 60:
            continue
        # sentence words ("the post of assistant ...") are not table cells
        line_start = t.rfind("\n", 0, m.start(1)) + 1
        before = t[line_start:m.start(2)]
        if re.search(r"[a-z]{3,}\s*$", before, re.I) and not re.search(r"\b(?:post|name\s*of\s*(?:the\s*)?post)\s*[:\-]?\s*$", before, re.I):
            continue
        if re.match(r"\s*\(\s*(?:estt|establishment|admn|adm|admin|off|acad|rectt|recruitment|a\s*&\s*e|p\s*&\s*d|gad|hr|"
                    r"i/c|in[\s-]*charge)\b", t[m.end(2):], re.I) or re.search(r"/\s*$", before):
            continue                          # the officer signing the notice, not a post
        seen.add(k)
        names.append(v.title() if v.isupper() or v.islower() else v)
    if not names:
        return None
    if len(names) == 1:
        return names[0]
    if len(names) == 2:
        return f"{names[0]} and {names[1]}"
    full = ", ".join(names[:-1]) + " and " + names[-1]
    if len(full) <= max_len:
        return full
    out = names[0]
    for n in names[1:]:                   # as many names as fit, so site search still finds them
        if len(out) + len(n) + 11 > max_len:
            break
        out += ", " + n
    return out + " and More"
