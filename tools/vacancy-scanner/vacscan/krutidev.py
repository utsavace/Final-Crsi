"""Kruti Dev / DevLys (legacy Hindi font) text -> Unicode Hindi.

Many Hindi government PDFs are typed in Kruti Dev: the PDF stores Latin letters
(e.g. ">kj[k.M yksd lsok vk;ksx") that only look like Hindi with that font. This is the
usual substitution table plus the two re-ordering rules (choti-i matra 'f' and reph 'Z')."""
import re

_ONE = ["ñ", "Q+Z", "sas", "aa", ")Z", "ZZ", "‘", "’", "“", "”",
        "å", "ƒ", "„", "…", "†", "‡", "ˆ", "‰", "Š", "‹",
        "¶+", "d+", "[+k", "[+", "x+", "T+", "t+", "M+", "<+", "Q+", ";+", "j+", "u+",
        "Ùk", "Ù", "Dr", "–", "—", "é", "™", "=kk", "f=k",
        "à", "á", "â", "ã", "ºz", "º", "í", "{k", "{", "=", "«",
        "Nî", "Vî", "Bî", "Mî", "<î", "|", "K", "}",
        "J", "Vª", "Mª", "<ªª", "Nª", "Ø", "Ý", "nzZ", "æ", "ç", "Á", "xz", "#", ":",
        "v‚", "vks", "vkS", "vk", "v", "b±", "Ã", "bZ", "b", "m", "Å", ",s", ",", "_",
        "ô", "d", "Dk", "D", "[k", "[", "x", "Xk", "X", "Ä", "?k", "?", "³",
        "pkS", "p", "Pk", "P", "N", "t", "Tk", "T", ">", "÷", "¥",
        "ê", "ë", "V", "B", "ì", "ï", "M+", "<+", "M", "<", ".k", ".",
        "r", "Rk", "R", "Fk", "F", ")", "n", "/k", "èk", "/", "Ë", "è", "u", "Uk", "U",
        "i", "Ik", "I", "Q", "¶", "c", "Ck", "C", "Hk", "H", "e", "Ek", "E",
        ";", "¸", "j", "y", "Yk", "Y", "G", "o", "Ok", "O",
        "'k", "'", "\"k", "\"", "l", "Lk", "L", "g",
        "È", "z",
        "Ì", "Í", "Î", "Ï", "Ñ", "Ò", "Ó", "Ô", "Ö", "Ø", "Ù", "Ük", "Ü",
        "‚", "ks", "kS", "k", "h", "q", "w", "`", "s", "S",
        "a", "¡", "%", "W", "•", "·", "∙", "~j", "~", "\\", "+",
        "^", "*", "Þ", "ß", "(", "¼", "½", "¿", "À", "¾", "A", "-", "&", "Œ", "]", "@"]
_TWO = ["॰", "QZ+", "sa", "a", "र्द्ध", "Z", "\"", "\"", "'", "'",
        "०", "१", "२", "३", "४", "५", "६", "७", "८", "९",
        "फ़्", "क़", "ख़", "ख़्", "ग़", "ज़्", "ज़", "ड़", "ढ़", "फ़", "य़", "ऱ", "ऩ",
        "त्त", "त्त्", "क्त", "दृ", "कृ", "न्न", "न्न्", "=k", "f=",
        "ह्न", "ह्य", "हृ", "ह्म", "ह्र", "ह्", "द्द", "क्ष", "क्ष्", "त्र", "त्र्",
        "छ्य", "ट्य", "ठ्य", "ड्य", "ढ्य", "द्य", "ज्ञ", "द्व",
        "श्र", "ट्र", "ड्र", "ढ्र", "छ्र", "क्र", "फ्र", "र्द्र", "द्र", "प्र", "प्र", "ग्र", "रु", "रू",
        "ऑ", "ओ", "औ", "आ", "अ", "ईं", "ई", "ई", "इ", "उ", "ऊ", "ऐ", "ए", "ऋ",
        "क्क", "क", "क", "क्", "ख", "ख्", "ग", "ग", "ग्", "घ", "घ", "घ्", "ङ",
        "चै", "च", "च", "च्", "छ", "ज", "ज", "ज्", "झ", "झ्", "ञ",
        "ट्ट", "ट्ठ", "ट", "ठ", "ड्ड", "ड्ढ", "ड़", "ढ़", "ड", "ढ", "ण", "ण्",
        "त", "त", "त्", "थ", "थ्", "द्ध", "द", "ध", "ध", "ध्", "ध्", "ध्", "न", "न", "न्",
        "प", "प", "प्", "फ", "फ्", "ब", "ब", "ब्", "भ", "भ्", "म", "म", "म्",
        "य", "य्", "र", "ल", "ल", "ल्", "ळ", "व", "व", "व्",
        "श", "श्", "ष", "ष्", "स", "स", "स्", "ह",
        "ीं", "्र",
        "द्द", "ट्ट", "ट्ठ", "ड्ड", "कृ", "भ", "्य", "ड्ढ", "झ्", "क्र", "त्त्", "श", "श्",
        "ॉ", "ो", "ौ", "ा", "ी", "ु", "ू", "ृ", "े", "ै",
        "ं", "ँ", "ः", "ॅ", "ऽ", "ऽ", "ऽ", "्र", "्", "?", "़",
        "‘", "’", "“", "”", ";", "(", ")", "{", "}", "=", "।", ".", "-", "॰", ",", "/"]
assert len(_ONE) == len(_TWO), (len(_ONE), len(_TWO))

_MATRA = "ािीुूृेैोौंँः़"
_CONS = re.compile(r"[क-हक़-य़]")


def convert(s):
    if not s:
        return s
    # choti-i: 'f' sits before the consonant (cluster) it belongs after
    for a, b in zip(_ONE, _TWO):
        if a in s:
            s = s.replace(a, b)
    out = list(s)
    i = 0
    while i < len(out):
        if out[i] == "f" and i + 1 < len(out):
            j = i + 1
            while j + 2 < len(out) and out[j + 1] == "्" and _CONS.match(out[j + 2]):
                j += 2
            out.pop(i)
            out.insert(j, "ि")
            i = j + 1
            continue
        i += 1
    s = "".join(out).replace("f", "ि")
    # reph: 'Z' is typed after the syllable; र् goes before its first consonant
    out = list(s)
    i = 0
    while i < len(out):
        if out[i] == "Z":
            j = i - 1
            while j > 0 and out[j] in _MATRA:
                j -= 1
            while j > 1 and out[j - 1] == "्":
                j -= 2
            out.pop(i)
            out[j:j] = ["र", "्"]
            i += 2
            continue
        i += 1
    return "".join(out)


LEGACY_FONT = re.compile(r"kruti|devlys|dev\s*lys|k\s*dev", re.I)


_KR_WORDS = set("ds dk dh esa gS gSa vkSj ,oa fd ls dks ij gsrq }kjk fy, rFkk vFkok ;k fnukad ugha fd;k tk;sxk "
                "dh tk;sxh vkosnu inksa in ;fn lHkh mDr fdlh".split())
_EN_WORDS = set("the of and to for in is with on by be are will post date as or from this that at an".split())


def looks_kruti(sample):
    """True if a chunk of extracted text is Kruti Dev (Latin letters standing for Hindi)."""
    if re.search(r"[\u0900-\u097F]", sample):
        return False
    words = re.findall(r"\S+", sample)
    kr = sum(w.strip(".,;:()") in _KR_WORDS for w in words) + len(re.findall(r"[¼½}\]>\[]\w", sample))
    en = sum(w.lower().strip(".,;:()") in _EN_WORDS for w in words)
    return kr >= 4 and kr > 2 * en
