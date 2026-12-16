"""Turning downloaded documents into text.

PDF: text layer via PyMuPDF; scanned pages via Tesseract OCR (Hindi+English).
OCR with the Hindi model often misreads digits in dates (1 -> 4), so every OCR line that
contains a date-like token is read again with the English-only model and its digits are taken
from there.
HTML: only the main content; menus, headers, footers and sidebars are removed so that their
dates and words do not leak into the notice.
"""
import hashlib
import io
import os
import re
import shutil
import threading

from bs4 import BeautifulSoup

from . import config, krutidev

_ocr_lock = threading.Semaphore(max(1, (os.cpu_count() or 2) // 2))
_tess = None


def _tesseract():
    """Find Tesseract; returns pytesseract module or None."""
    global _tess
    if _tess is not None:
        return _tess or None
    try:
        import pytesseract
        exe = shutil.which("tesseract")
        if not exe:
            for p in (r"C:\Program Files\Tesseract-OCR\tesseract.exe",
                      r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
                      os.path.expanduser(r"~\AppData\Local\Programs\Tesseract-OCR\tesseract.exe")):
                if os.path.exists(p):
                    exe = p
                    break
        if not exe:
            _tess = False
            return None
        pytesseract.pytesseract.tesseract_cmd = exe
        langs = pytesseract.get_languages(config="")
        pytesseract._vac_langs = "hin+eng" if "hin" in langs else "eng"
        _tess = pytesseract
    except Exception:
        _tess = False
    return _tess or None


def ocr_status():
    t = _tesseract()
    if not t:
        return "OCR off (Tesseract not installed) - scanned PDFs cannot be read"
    return f"OCR on ({t._vac_langs})"


DATE_TOKEN = re.compile(r"\d{1,2}\s?[./,-]{1,2}\s?\d{1,2}\s?[./,-]{1,2}\s?\d{2,4}")


def _lines(t, img, lang):
    data = t.image_to_data(img, lang=lang, output_type=t.Output.DICT)
    lines = {}
    for i, w in enumerate(data["text"]):
        if not w.strip():
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        x, y, wd, ht = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
        L = lines.setdefault(key, {"words": [], "box": [x, y, x + wd, y + ht]})
        L["words"].append(w)
        b = L["box"]
        L["box"] = [min(b[0], x), min(b[1], y), max(b[2], x + wd), max(b[3], y + ht)]
    out = [(" ".join(L["words"]), L["box"]) for L in lines.values()]
    out.sort(key=lambda z: (z[1][1], z[1][0]))
    return out


def _ocr_image(img):
    """OCR one page. With the Hindi model, digits in dates are often wrong (1 -> 4), so the
    page is also read with the English model and the dates of each line are taken from the
    English line at the same height."""
    t = _tesseract()
    lang = t._vac_langs
    hin = _lines(t, img, lang)
    if lang == "eng" or not any(DATE_TOKEN.search(x) for x, _ in hin):
        return "\n".join(x for x, _ in hin)
    eng = [(x, b) for x, b in _lines(t, img, "eng") if DATE_TOKEN.search(x)]
    out = []
    for text, (x0, y0, x1, y1) in hin:
        bad = DATE_TOKEN.findall(text)
        if bad:
            good = []
            for et, (ex0, ey0, ex1, ey1) in eng:
                cy = (ey0 + ey1) / 2
                if y0 - 6 <= cy <= y1 + 6 and ex1 > x0 - 20 and ex0 < x1 + 20:
                    good += DATE_TOKEN.findall(et)
            if good:
                it = iter(good)
                text = DATE_TOKEN.sub(lambda m: next(it, ""), text)
                rest = list(it)
                if rest:
                    text += " " + " ".join(rest)
        out.append(text)
    return "\n".join(out)


def _open_pdf(data):
    try:
        import pymupdf
    except ImportError:
        import fitz as pymupdf
    return pymupdf.open(stream=data, filetype="pdf")


_COMMON = re.compile(r"\b(?:the|of|and|to|for|in|be|will|post|posts|candidates?|applications?|date|is|are|with|by|on)\b|"
                     r"(?:^|\s)(?:के|की|में|और|है|से|का|पद|को|हेतु|तथा|द्वारा)(?=\s|$)", re.I)


def garbled(text, word_check=True):
    """True when a PDF text layer is unusable (broken font encoding): many control characters,
    or almost no ordinary English/Hindi words."""
    sample = text[:20000]
    if not sample.strip():
        return False
    ctrl = sum(1 for ch in sample if ord(ch) < 32 and ch not in "\n\r\t")
    if ctrl > 0.01 * len(sample):
        return True
    words = re.findall(r"\S+", sample)
    if not word_check:
        return False
    return len(words) > 300 and len(_COMMON.findall(sample)) < 0.01 * len(words) and not krutidev.looks_kruti(sample)


def _spans(page):
    try:
        d = page.get_text("dict")
    except Exception:
        return None
    out = []
    for b in d.get("blocks", []):
        for ln in b.get("lines", []):
            out.append([(sp.get("font", ""), sp.get("text", "")) for sp in ln.get("spans", [])])
    return out


def _doc_text(doc, max_pages=40):
    """Text of all pages. Fonts whose text is Kruti Dev / DevLys (named so, or recognised by
    content when the PDF hides font names) are converted to Unicode Hindi."""
    pages = [_spans(p) for i, p in enumerate(doc) if i < max_pages]
    by_font = {}
    for pg in pages:
        for ln in pg or []:
            for f, t in ln:
                by_font.setdefault(f, []).append(t)
    legacy = {f for f, ts in by_font.items()
              if not garbled(" ".join(ts)[:6000], word_check=False)
              and (krutidev.LEGACY_FONT.search(f) or krutidev.looks_kruti(" ".join(ts)[:6000]))}
    texts = []
    for i, pg in enumerate(pages):
        if pg is None:
            texts.append(doc[i].get_text() or "")
            continue
        texts.append("\n".join("".join(krutidev.convert(t) if f in legacy else t for f, t in ln) for ln in pg))
    return texts, bool(legacy)


def pdf_text(data, max_ocr_pages=None, start_page=0):
    """Return (text, info). Text layer if the PDF has one, otherwise OCR of pages
    [start_page, max_ocr_pages). OCR results are cached per page, so asking for more pages
    later costs only the new pages."""
    max_ocr_pages = max_ocr_pages or config.OCR_MAX_PAGES
    try:
        doc = _open_pdf(data)
    except Exception:
        return "", {"how": "unreadable pdf", "pages": 0}
    info = {"pages": doc.page_count, "how": "text", "created": (doc.metadata or {}).get("creationDate")}
    pages, legacy = _doc_text(doc)
    if legacy:
        info["legacy_font"] = True
    text = "\n".join(pages)
    chars = len(re.sub(r"\s", "", text))
    if chars >= 150 * min(len(pages), 3) and not garbled(text):
        return text, info
    if garbled(text):
        info["garbled_text_layer"] = True
    if not (config.USE_OCR and _tesseract()):
        info["how"] = "scanned (OCR off)"
        return text, info
    key = hashlib.sha1(data).hexdigest()
    from PIL import Image
    parts = []
    n = min(doc.page_count, max_ocr_pages)
    info["ocr_pages"] = n
    for i in range(n):
        cp = os.path.join(config.CACHE, "ocr", key[:2], f"{key}_{i}.txt")
        if os.path.exists(cp):
            parts.append(open(cp, encoding="utf-8").read())
            continue
        with _ocr_lock:
            img = Image.open(io.BytesIO(doc[i].get_pixmap(dpi=200).tobytes("png")))
            try:
                t = _ocr_image(img)
            except Exception:
                t = ""
        os.makedirs(os.path.dirname(cp), exist_ok=True)
        open(cp, "w", encoding="utf-8").write(t)
        parts.append(t)
    info["how"] = f"ocr {n}/{doc.page_count} pages"
    return "\n".join(parts), info


NOISE = re.compile(r"nav|menu|header|footer|sidebar|breadcrumb|topbar|top-bar|marquee|ticker|social|"
                   r"skip|accessib|language|copyright|quick-?link|useful-?link", re.I)


def html_main(html):
    """(main_text, soup) with page furniture removed."""
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "noscript", "nav", "header", "footer", "aside", "form", "svg", "iframe"]):
        t.decompose()
    for t in soup.find_all(True):
        if t.attrs is None:
            continue
        ident = " ".join(t.get("class", []) or []) + " " + (t.get("id") or "") + " " + (t.get("role") or "")
        if ident.strip() and NOISE.search(ident) and t.name not in ("body", "html", "main"):
            t.decompose()
    body = soup.body or soup
    main = body
    for cand in (soup.find("main"), soup.find("article")):
        if cand is not None and len(cand.get_text(" ", strip=True)) > 0.4 * len(body.get_text(" ", strip=True)):
            main = cand
            break
    text = main.get_text("\n", strip=True)
    text = re.sub(r"[ \t\xa0]+", " ", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text, soup


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\u200c", "").replace("\u200d", "")).strip()
