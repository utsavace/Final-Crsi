"""Is this a job advertisement? Two checks: the link title (cheap, before download) and
the document body (after reading it)."""
import re

from .dates import norm

# Titles that are certainly not a job advertisement (checked before downloading)
TITLE_NOT_AD = re.compile(
    r"\bresults?\b|marks|merit\s*list|score\s*card|admit\s*card|hall\s*ticket|call\s*letter|answer\s*key|"
    r"key\s*answer|syllabus|exam(?:ination)?\s*(?:schedule|date|calendar|city|centre|center|pattern|form)|"
    r"time\s*table|date\s*sheet|tender|quotation|e-?auction|\beoi\b|expression\s*of\s*interest|\brfp\b|\bnit\b\s*no|"
    r"admission|counsell?ing|scholarship|convocation|seminar|workshop|conference|webinar|symposium|"
    r"\bfdp\b|faculty\s*development|training\s*programme|internship|call\s*for\s*(?:papers|proposals|nominations)|"
    r"journal|holiday|cut[\s-]*off|short[\s-]*list|selected\s*candidates|selection\s*list|select\s*list|"
    r"wait[\s-]*list|list\s*of\s*(?:candidates|applicants|provisionally|eligible|ineligible|qualified|selected|"
    r"shortlisted|rejected)|(?:in)?eligib(?:le|ility)\s*(?:list|status)|(?:eligible|ineligible|not[\s-]*eligible)"
    r"\s*(?:and|&|/)\s*(?:in|not)|rejected|rejection|scrutiny|screening\s*(?:test|result|report)|"
    r"(?:written|skill|typing|computer\s*based)\s*test\s*(?:schedule|date|result|notice)|"
    r"interview\s*(?:schedule|letter|date|programme|result)|schedule\s*of\s*(?:interview|test|exam)|"
    r"document\s*verification|\bdv\b|joining|appointment\s*letter|offer\s*(?:of\s*appointment|letter)|"
    r"\bapi\s*score|provisional(?:ly)?\s*(?:list|selected|eligible|answer|result|short)|corrigendum|addendum|"
    r"cancel|withdraw|postpone|reschedul|inspection|answer\s*(?:book|sheet)|representation|objection|"
    r"candidature|status\s*of|recruitment\s*rules|archive|recruiters|placement|why\s*recruit|campus\s*(?:drive|"
    r"recruitment)|alumni|minutes|\brti\b|annual\s*report|fee\s*(?:payment|structure|notice)|"
    r"(?:mock|practice)\s*test|instructions\s*to\s*candidates|promotion|transfer\s*order|seniority|"
    r"परिणाम|परीक्षाफल|प्रवेश\s*पत्र|उत्तर\s*[-]?\s*कुंजी|निविदा|पाठ्यक्रम|परीक्षा\s*कार्यक्रम|"
    r"साक्षात्कार\s*(?:कार्यक्रम|तिथि|हेतु\s*सूचना|आयोजन)|आपत्ति|अभ्यावेदन|निरस्त|रद्द|उम्मीदवारी|"
    r"चयन\s*सूची|चयनित|अंतिम\s*चयन|मेधा\s*सूची|शुद्धि\s*पत्र|स्थगित|प्रवेश|अभिलेख\s*सत्यापन|"
    r"कट\s*ऑफ|पात्र\s*/?\s*अपात्र|अपात्र", re.I)

# Never a job, even when the title also says "last date extended" (checked before EXTENSION)
NON_JOB = re.compile(
    r"convocation|affiliation|exam(?:ination)?\s*forms?\b|\bquiz\b|course\s*selection|"
    r"assignments?\s*(?:and|&)\s*project\s*submission|submission\s*of\s*assignments?|answer\s*scripts?|"
    r"nomenclature|meeting\s*of\s*the|secured\s*(?:the\s*)?(?:[\w-]+\s*){0,3}(?:position|rank|place|prize)|"
    r"congratulat|empanelment\s*of\s*(?:firms|suppliers|vendors|agencies|hospitals|labs?|laborator)|"
    r"(?:free\s*)?coaching\s*(?:of|for|scheme|programme|program|classes)|free\s*coaching|user\s*manual|"
    r"admissions?\s*(?:open|notice|notification|20\d\d)|\w*fest\s*20\d\d|hackathon|olympiad", re.I)

# Website labels that are not adverts unless the title also says recruitment/vacancy/advt
# (university menus: "Executive Council", "B.Sc (MEDICAL)", "Civil Engineering", "Registrar Profile")
NON_JOB_SOFT = re.compile(
    r"executive\s*council|academic\s*council|board\s*of\s*(?:management|governors?)|governing\s*(?:body|council)|"
    r"\bprofile\b|\bcitation|composition\s*of|deans?\s*(?:&|and)\s*directors|\blist\b|"
    r"^(?:b|m)\.?\s*(?:sc|tech|a|com|ed|pharm|phil|e|des|arch|ba|lib)\b\.?|^ph\.?\s*d\.?\s*in\b", re.I)
# a department name alone ("Civil Engineering"), unless it also names a post
DEPT_NAME = re.compile(r"^(?:department\s*of\s*)?[a-z&,\s]{0,45}(?:engineering|sciences|studies)\s*$", re.I)

# A bare application form/format link: the advert itself is a separate link
APP_FORM = re.compile(r"^(?:download\s*)?(?:the\s*)?(?:prescribed\s*)?applica?tion\s*(?:form|format|proforma)\b", re.I)
_AD_WORDS = re.compile(r"advertis|advt|notification|notice|विज्ञापन", re.I)

# Link targets that are website sections, never a single advertisement
NOT_AD_URL = re.compile(
    r"/(?:departments?|dept|institutes?|schools?|courses?|programmes?|phd|achievements?|gallery|alumni|"
    r"admissions?|events?|news-?events?)/|/(?:executive-council|warden-list|composition-of-trust)\b|"
    r"-profile/?$|/citation-of-|/chemfest|user%20manual|user_manual|user-manual", re.I)


def is_file(url):
    return bool(re.search(r"\.(?:pdf|docx?|jpe?g|png|xlsx?)$", (url or "").lower().split("?")[0].split("#")[0]))


def url_not_ad(url):
    from urllib.parse import urlparse
    try:
        p = urlparse(url)
    except ValueError:
        return False
    path = p.path + ("?" + p.query if p.query else "")
    if is_file(url):
        return False                 # a notice file (pdf/doc/image) can sit in any folder, even /events/
    if re.search(r"recruit|vacanc|career|\bjobs?\b|advt|advertis", path, re.I):
        return False
    return bool(NOT_AD_URL.search(path))


# corrigendum/extension notices are kept when they extend a last date
EXTENSION = re.compile(r"(?:last\s*date|date).{0,40}extend|extension\s*of\s*(?:the\s*)?last\s*date|"
                       r"अंतिम\s*तिथि.{0,30}(?:विस्तार|बढ़ा)|तिथि\s*विस्तार", re.I)

# Link texts that point to a list page, not to a single notice
LISTING = re.compile(
    r"^(?:recruitments?|careers?|vacanc(?:y|ies)|jobs?|job\s*openings?|current\s*openings?|openings?|"
    r"advertisements?|advts?|notices?|notifications?|employment|opportunities|work\s*with\s*us|join\s*us|"
    r"recruitment\s*(?:notices?|advertisements?|notifications?)|view\s*all.*|more.*|see\s*all.*|"
    r"(?:faculty|non[\s-]*teaching|teaching|staff|project|contractual|regular|temporary)\s*"
    r"(?:recruitment|positions?|vacanc(?:y|ies)|jobs?|posts?)|positions?\s*(?:open|available)|"
    r"भर्ती|विज्ञापन|रिक्तियां|रिक्तियाँ|सूचनाएं|अधिसूचनाएं|नवीनतम\s*सूचनाएं?)\s*[→»>]*$", re.I)

GENERIC = re.compile(
    r"^(?:(?:view|download|open|see|read|click\s*here(?:\s*(?:to|for))?)\s*)?(?:(?:view|download|apply)\s*)?"
    r"(?:details?|more|advertisement|detailed\s*advertisement|advt\.?|notification|notice|pdf|file|here|link|"
    r"document|apply|apply\s*online|english|hindi|हिंदी|अंग्रेजी|देखें|डाउनलोड|विवरण|\d+(?:\.\d+)?\s*(?:kb|mb))?"
    r"(?:\s*\(.*\))?\s*[.:→»>]*\s*(?:new)?$", re.I)

TITLE_AD = re.compile(
    r"recruit|vacanc|applications?\s*(?:are\s*)?invited|invit\w*\s*applications|walk[\s-]*in|advertis|advt|"
    r"employment\s*notice|rolling|posts?\s*of|engagement\s*of|appointment\s*(?:of|to|for)|hiring|opening|"
    r"\bpositions?|विज्ञापन|भर्ती|रिक्त|आवेदन\s*आमंत्रित|नियुक्ति|पद", re.I)
POST_WORD = re.compile(
    r"professor|lecturer|teacher|faculty|officer|engineer|assistant|associate|fellow|\bjrf\b|\bsrf\b|"
    r"consultant|technician|clerk|\bldc\b|\budc\b|\bmts\b|steno|nurse|resident|scientist|director|registrar|"
    r"librarian|accountant|manager|driver|attendant|coordinator|analyst|programmer|operator|inspector|"
    r"pharmacist|physician|medical|counsell?or|trainee|apprentice|executive|superintendent|warden|"
    r"young\s*professional|project\s*staff|intern\b|support|staff|worker|technical|guard|cook|helper|peon|mts|data\s*entry", re.I)

BODY_AD = [
    r"applications?\s*(?:are\s*)?invited", r"invit\w*\s*(?:online\s*)?applications", r"eligible\s*candidates",
    r"how\s*to\s*apply", r"last\s*date", r"closing\s*date", r"age\s*limit|upper\s*age|maximum\s*age",
    r"essential\s*qualification|educational\s*qualification|minimum\s*qualification|qualification\s*&?\s*experience",
    r"desirable", r"pay\s*(?:level|scale|matrix|band)|level[\s-]*\d{1,2}\b|7th\s*cpc", r"consolidated|emolument|remuneration|salary|stipend",
    r"no\.?\s*of\s*posts?|number\s*of\s*(?:posts|vacancies)|vacanc", r"application\s*(?:form|fee)",
    r"walk[\s-]*in", r"selection\s*(?:process|procedure|will\s*be)", r"reservation|\bsc\b|\bobc\b|\bews\b",
    r"terms\s*and\s*conditions|general\s*conditions|instructions",
    r"आवेदन\s*आमंत्रित", r"ऑनलाइन\s*आवेदन", r"अंतिम\s*तिथि|अन्तिम\s*तिथि", r"आयु\s*सीमा|उम्र\s*सीमा",
    r"शैक्षणिक\s*योग्यता|शैक्षिक\s*योग्यता|अर्हता", r"वेतन", r"रिक्त", r"आरक्षण", r"चयन\s*(?:प्रक्रिया|का\s*आधार)",
    r"आवेदन\s*शुल्क|शुल्क", r"पदों|पद\s*नाम",
]
BODY_NOT = [
    r"roll\s*no|roll\s*number|registration\s*no.{0,20}name.{0,20}category", r"result", r"merit\s*list",
    r"answer\s*key", r"admit\s*card", r"\btender\b|\bbidder|\bbids?\b|earnest\s*money|\bemd\b", r"admission\s*(?:to|in|for)",
    r"course\s*fee|semester|syllabus", r"rejected|not\s*eligible|ineligible", r"shortlisted\s*candidates|selected\s*candidates",
    r"अनुक्रमांक", r"परीक्षाफल|परिणाम", r"निविदा", r"अपात्र|निरस्त", r"उत्तीर्ण\s*घोषित",
]
_BA = [re.compile(p, re.I) for p in BODY_AD]
_BN = [re.compile(p, re.I) for p in BODY_NOT]


def title_verdict(title, url=""):
    """'not_ad' | 'listing' | 'ad' | 'maybe' | 'generic' | 'extension' for a link title.
    url (optional): the website-label rules (NON_JOB_SOFT, DEPT_NAME) are skipped for notice files,
    whose link text is often just a department name."""
    t = norm(title).strip()
    if not t:
        return "generic"
    if NON_JOB.search(t):
        return "not_ad"
    if APP_FORM.search(t) and not _AD_WORDS.search(t):
        return "not_ad"
    soft = not (url and is_file(url))
    if soft and NON_JOB_SOFT.search(t) and not TITLE_AD.search(t):
        return "not_ad"
    if soft and DEPT_NAME.search(t) and not TITLE_AD.search(t) and not POST_WORD.search(re.sub(r"engineering", "", t, flags=re.I)):
        return "not_ad"
    if EXTENSION.search(t):
        return "extension"
    if TITLE_NOT_AD.search(t):
        return "not_ad"
    if LISTING.match(t):
        return "listing"
    bare = re.sub(r"\([^)]*\)|\b(?:view|download|english|hindi|&|and)\b", " ", t, flags=re.I).strip(" -|:")
    if GENERIC.match(t) or GENERIC.match(re.sub(r"\s+", " ", bare)):
        return "generic"
    if TITLE_AD.search(t) or POST_WORD.search(t):
        return "ad"
    return "maybe"


def body_verdict(text):
    """(is_ad, score_note). Needs a reasonable amount of text."""
    t = norm(text)[:20000]
    pos = [p.pattern for p in _BA if p.search(t)]
    neg = [p.pattern for p in _BN if p.search(t[:6000])]
    ok = len(pos) >= 4 and len(neg) * 2 <= len(pos)
    return ok, f"ad-signals {len(pos)}, non-ad signals {len(neg)}"


# ---------------------------------------------------------------- updates on a recruitment
# Later notices about a recruitment (admit card, result, shortlist, interview, answer key, corrigendum ...).
# They are not new vacancies, but the website shows them on the page of the advertisement they belong to.
# (kind, pattern), first match wins
UPDATE_KINDS = [
    ("Date Extension", r"(?:last\s*date|date).{0,40}extend|extension\s*of\s*(?:the\s*)?(?:last\s*)?date|"
                      r"अंतिम\s*तिथि.{0,30}(?:विस्तार|बढ़ा)|तिथि\s*विस्तार"),
    ("Cancelled", r"\bcancell?(?:ed|ation)\b|\bwithdrawn?\b|withdrawal|निरस्त|रद्द"),
    ("Exam Date", r"postpone|reschedul|स्थगित"),
    ("Corrigendum", r"corrigendum|addendum|शुद्धि\s*पत्र"),
    ("Admit Card", r"admit\s*card|hall\s*ticket|call\s*letter|e-?admit|प्रवेश\s*पत्र"),
    ("Answer Key", r"answer\s*key|key\s*answer|provisional\s*answer|उत्तर\s*[-]?\s*कुंजी"),
    ("Result", r"\bresults?\b|final\s*selection|selected\s*candidates|selection\s*list|select\s*list|merit\s*list|"
               r"wait[\s-]*list|score\s*card|marks|cut[\s-]*off|परिणाम|परीक्षाफल|चयन\s*सूची|चयनित|अंतिम\s*चयन|"
               r"मेधा\s*सूची|कट\s*ऑफ"),
    ("Shortlist", r"short[\s-]*list|list\s*of\s*(?:candidates|applicants|provisionally|eligible|ineligible|qualified|"
                  r"shortlisted|rejected)|(?:in)?eligib(?:le|ility)\s*(?:list|status)|(?:eligible|ineligible|"
                  r"not[\s-]*eligible)\s*(?:and|&|/)\s*(?:in|not)|provisional(?:ly)?\s*(?:list|eligible|short)|"
                  r"rejected|rejection|scrutiny|पात्र\s*/?\s*अपात्र|अपात्र"),
    ("Interview List", r"interview\s*(?:schedule|letter|date|programme|notice|list)|schedule\s*of\s*interview|"
                       r"date\s*of\s*interview|साक्षात्कार"),
    ("Exam Date", r"(?:written|skill|typing|computer\s*based|physical|trade)\s*test|exam(?:ination)?\s*(?:schedule|date|"
                  r"city|centre|center)|schedule\s*of\s*(?:test|exam)|date\s*of\s*(?:exam|test)|परीक्षा\s*(?:कार्यक्रम|तिथि)"),
    ("Document Verification", r"document\s*verification|\bdv\b|अभिलेख\s*सत्यापन"),
]
_UPD = [(k, re.compile(p, re.I)) for k, p in UPDATE_KINDS]
# student / campus notices with the same words (semester results, admission lists, scholarship ...)
UPDATE_STUDENT = re.compile(
    r"semester|\bsem\b|\bb\.?\s?(?:a|sc|com|tech|ed|pharm|e|arch|des|voc|lib)\b\.?|\bm\.?\s?(?:a|sc|com|tech|ed|pharm|phil|"
    r"e|arch|des|ba|ca|lib)\b\.?|\bph\.?\s?d\b.{0,20}(?:admission|entrance|course\s*work|viva|thesis)|\bug\b|\bpg\b|"
    r"admission|entrance|counsell?ing|scholarship|fellowship\s*award|student|course|class\s*\d|examination\s*form|"
    r"exam\s*form|supplementary|back\s*paper|revaluation|re-?evaluation|convocation|degree|diploma\s*exam|"
    r"sports\s*(?:meet|event)|olympiad|quiz|hackathon|tender|quotation|auction|internship|placement|"
    r"campus|school\s*exam|board\s*exam|\bclass\b|\bnet\b\s*(?:jrf)?\s*result|ugc\s*net|cuet|neet|jee|gate\b|"
    r"सेमेस्टर|प्रवेश\s*(?:परीक्षा|सूचना|प्रक्रिया)|छात्र|पाठ्यक्रम", re.I)
# the notice is about a recruitment (a post, an advertisement, a selection)
UPDATE_RECRUIT = re.compile(
    r"recruit|advt|advertis|vacanc|\bposts?\b|\bpost\s*of|bharti|भर्ती|\bपद|appointment|engagement|selection|"
    r"interview|walk[\s-]*in|written\s*test|skill\s*test|\bdv\b|document\s*verification|constable|"
    r"\b(?:cgl|chsl|mts|gd|ntpc|alp|je|si|asi|ldc|udc|tgt|pgt|prt|sse|ae|aee|apo|aso)\b", re.I)


def update_kind(title, recruitment_org=False):
    """'Admit Card' / 'Result' / ... when the title is a later notice about a recruitment, else None.
    recruitment_org: a PSC / recruitment board, whose admit cards and results are all about recruitments."""
    t = norm(title or "").strip()
    if not t or NON_JOB.search(t) or UPDATE_STUDENT.search(t):
        return None
    kind = next((k for k, rx in _UPD if rx.search(t)), None)
    if not kind:
        return None
    if not (recruitment_org or UPDATE_RECRUIT.search(t) or POST_WORD.search(t)):
        return None
    return kind
