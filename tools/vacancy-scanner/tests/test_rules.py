"""Checks for the date / classification / extraction rules: python tests/test_rules.py"""
import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from vacscan import classify, config, dates, extract  # noqa: E402
from vacscan.krutidev import convert  # noqa: E402

config.set_today(dt.date(2026, 12, 9))
D = dt.date
fails = 0


def check(name, got, want):
    global fails
    ok = got == want
    fails += not ok
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"   got {got!r} want {want!r}"))


LAST = [
    ("Last date for receipt of applications is 15.12.2026", D(2026, 12, 15)),
    ("ऑनलाइन आवेदन भरने की अंतिम तिथि 22.01.2027", D(2027, 1, 22)),
    ("Walk-in interview on 18th December 2026 at 10 AM", D(2026, 12, 18)),
    ("Candidates born between 01.08.1990 and 01.08.2008. Applications on or before December 20, 2026.", D(2026, 12, 20)),
    ("पत्रांक-242, दिनांक-23.10.2006 के आलोक में ... दिनांक 04.08.1979 से 04.08.2026 तक आयु", None),
    ("Online application from 20/11/2026 to 21/12/2026", D(2026, 12, 21)),
    ("आवेदन दिनांक १०.१२.२०२६ तक स्वीकार किये जायेंगे", D(2026, 12, 10)),
    ("Last date extended upto 04th December, 2026", D(2026, 12, 4)),
    ("Home | 01/12/2026 7:16 AM | news", None),
    ("2. | भुगतान की अंतिम तिथि 24.04.2027 |\n4. | ऑनलाइन आवेदन भरने की अंतिम तिथि 22.01.2027", D(2027, 1, 22)),
    ("Last date for fee payment 20.12.2026. Last date for online application 22.12.2026", D(2026, 12, 22)),
    ("(iv) | ऑनलाइन आवे मरने की अंतिम तिथि 34.42.,2026", D(2026, 12, 31)),
]
for t, want in LAST:
    check("last_date: " + t[:50].replace("\n", " "), dates.last_date(t)[0], want)

check("url date dmy", dates.from_url("x/Advt_Law_Officer_Exam_2026_Dated_04_11_2026.pdf")[0], D(2026, 11, 4))
check("url date ymd", dates.from_url("x/AEDO_BPSC-20261126-d39c5b.pdf")[0], D(2026, 11, 26))
check("publish hindi", dates.publish_from_text("विज्ञापन सं.-27/2026 दिनांक-07.12.2026 कला एवं संस्कृति"), D(2026, 12, 7))

TITLES = [
    ("Advertisement for Research Associate", "ad"), ("Result of Assistant Engineer", "not_ad"),
    ("List of Eligible and Not-Eligible candidates for the post of Professor", "not_ad"),
    ("Recruitments", "listing"), ("View Advertisement", "generic"),
    ("Advertisement (English & Hindi) ( 614.10 KB) View", "generic"),
    ("Walk-in Interview for JRF on 04-12-2026", "ad"),
    ("सहायक प्राध्यापक परीक्षा - 2024 के पद हेतु उम्मीदवारी निरस्त", "not_ad"),
    ("Applications are invited from eligible candidates for the post of Driver", "ad"),
    ("Last date extended for Advt 08/2026", "extension"), ("Why Recruit from IIFT?", "not_ad"),
    ("Notice regarding interview schedule", "not_ad"),
]
for t, want in TITLES:
    check("title: " + t[:50], classify.title_verdict(t), want)

check("kruti", convert("vkosnu dh vafre frfFk 10-12-2026"), "आवेदन की अंतिम तिथि 10.12.2026")
check("kruti 2", convert(">kj[k.M yksd lsok vk;ksx"), "झारखण्ड लोक सेवा आयोग")
check("post", extract.post_name("Walk-In-Interview for the post of Junior Consultant & Research Officer sanctioned under", ""),
      "Junior Consultant & Research Officer")
check("post body", extract.post_name("View PDF", "Name of the Post: Project Technical Support II\n"), "Project Technical Support II")
check("vacancies hindi", extract.vacancies("", "के कुल-02 (अनारक्षित-01 पद) रिक्त पदों पर"), 2)
check("type", extract.vtype("Walk-in for JRF on contract basis", ""), "Contract")

# superscript ordinal split onto its own line in PDF text (GB Pant NIHE project adverts)
check("last_date ordinal split", dates.last_date("only on or before 11:59 PM on 28\nth December, 2026."), (D(2026, 12, 28), "labelled"))

# listing tables: a date column's header labels the date (gbpihed.gov.in/vacancy.php)
from bs4 import BeautifulSoup  # noqa: E402
from vacscan import discover  # noqa: E402
_html = ("<table><tr><th>S.No.</th><th>Title</th><th>Advertisement No.</th><th>Last Date of Application Submission</th>"
         "<th>Walkin Date</th></tr><tr><td>1</td><td><a href='a.pdf'>Applications are invited for the posts of "
         "Scientist-C (1 No. - ST), Lower Division Clerk (1 No.-EWS)</a> (0.93 MB)</td><td>GBPI-1/2026</td>"
         "<td>30-Dec-2026</td><td>Not Applicable</td></tr></table>")
_ctx = discover._row_context(BeautifulSoup(_html, "html.parser").find("a"))
check("table header labels last date", dates.last_date(_ctx)[0], D(2026, 12, 30))
_html2 = ("<div class='news'><h5>RECRUITMENT</h5><div><img src='new.gif'><a href='b.pdf'>Applications are invited for the "
          "posts of Scientist-C</a><br><span>Last Date 30-Dec-2026</span></div>" + "<p>" + "x " * 400 + "</p></div>")
_ctx2 = discover._row_context(BeautifulSoup(_html2, "html.parser").find("a"))
check("news box: last date after the link", dates.last_date(_ctx2)[0], D(2026, 12, 30))

# junk "posts" from university websites (18 Dec): skip non-vacancy links, clean the advert title
for t, u in [("Executive Council", "https://www.mmumullana.org/executive-council"),
             ("B.Sc (MEDICAL)", "https://www.mmumullana.org/course/b-sc-medical/"),
             ("Civil Engineering", "https://www.mmumullana.org/department/civil-engineering/"),
             ("Application Form", "https://iiitranchi.ac.in/docs/updates/Application_form_271126.pdf"),
             ("Rescheduling of the Convocation to 5th January, 2027 - Extension of last date", ""),
             ("Ronak Jain and Arnav Jain secured the first runner-up position", ""),
             ("Advertisement for Empanelment of Firms/Suppliers for Photography", ""),
             ("UGC - Online Thirukkural Quiz on MyGov", "")]:
    check("not an advert: " + t[:40], classify.title_verdict(t, u) == "not_ad" or classify.url_not_ad(u), True)
for t, u in [("Assistant Professor in Civil Engineering", ""), ("Extension of last date for the post of Clerk", ""),
             ("Engineering", "https://x.ac.in/Faculty-Position_Nov-2026.pdf"),
             ("Junior Research Fellow", "https://iitbhu.ac.in/contents/institute/2026/project/jrf.pdf")]:
    check("still an advert: " + t[:40], classify.title_verdict(t, u) != "not_ad" and not classify.url_not_ad(u), True)
for t, text, ctx, want in [
        ("calendar_month December 16, 2026 RECRUITMENT NOTICE FOR CONTRACTUAL APPOINTMENT", "", "",
         "RECRUITMENT NOTICE FOR CONTRACTUAL APPOINTMENT"),
        ("ADVERTISEMENT NO.11 YEAR 2026 11 2026 DOWNLOAD", "", "", "Advertisement No. 11/2026"),
        ("APPLICATION FORM FOR PROFESSOR AND ASSISTANT PROFESSOR", "", "", "PROFESSOR AND ASSISTANT PROFESSOR"),
        ("Advertisement & Application Form (Hindi) ( 1.21 MB) View", "",
         "1 | Young Professional-I (Admin) | 12-12-2026 | Advertisement & Application Form (Hindi) ( 1.21 MB) View",
         "Young Professional-I (Admin)"),
        ("Download", "intro\nnumber if you need to contact support.\nvacancies earmarked\nProject Assistant\n", "",
         "Project Assistant")]:
    check("post name: " + t[:40], extract.post_name(t, text, ctx), want)
check("bad post", [extract.bad_post(v) for v in ("vacancies earmarked", "Application Form", "Project Assistant")],
      [True, True, False])

# generic link titles -> post names from the notice's table (IIIT Kota / IIIT Lucknow, Dec 2026)
check("generic titles", [extract.is_generic_post(v) for v in (
    "Non-Faculty Advertisement", "Faculty Recruitment", "Non-Teaching Positions", "FACULTY POSITIONS",
    "Faculty Advertisement 2026", "Recruitment Notice", "FACULTY POSITIONS AT NIT MEGHALAYA",
    "Assistant Registrar", "Recruitment of Library Trainee", "Employment Assistant – 40 Posts")],
    [True, True, True, True, True, True, True, False, False, False])
check("underscore title", extract.clean_title("_Non Faculty Recruitment"), "Non Faculty Recruitment")
_LKO = ("Indian Institute of Information Technology Lucknow\nAdvertisement No. IIITL/Rectt/NT/2026/01\n"
        "Applications are invited for the following non-teaching posts:\nS.No. Name of the Post Pay Level UR OBC Total\n"
        "1 Registrar Level-14 01 01\n2 Deputy Registrar Level-12 01 01 02\n3 Assistant Registrar Level-10 02 01 03\n"
        "4 Junior Superintendent Level-6 01 01 02\n5 Junior Engineer (Civil) Level-6 01 01\n"
        "6 Junior Engineer (Electrical) Level-6 01 01\n7 Junior Assistant Level-3 02 01 01 04\n8 Junior Technician Level-3 01 01\n"
        "Total 15\nGeneral Instructions\n1. The Assistant Registrar shall report to the Registrar.\n"
        "उप कुलसचिव (का) / Deputy Registrar(Off.)\nIIIT Lucknow")
check("posts from notice", "Assistant Registrar" in (extract.posts_from_text(_LKO) or ""), True)
check("posts from notice 2", extract.posts_from_text(
    "Recruitment Notice\nThe institute invites applications for the following posts.\nSl. No.\tPost\tNo. of Posts\n"
    "1.\tAssistant Registrar\t1\n2.\tJunior Assistant\t2\nHow to apply\nDeputy Registrar (Estt.)"),
    "Assistant Registrar and Junior Assistant")
check("posts from notice 3", extract.posts_from_text(
    "Advertisement for Faculty Positions\nPost | Pay Level | Number\nProfessor | Level 14A | 2\n"
    "Associate Professor | Level 13A2 | 3\nAssistant Professor (Grade-I) | Level 12 | 5\nTerms and Conditions\nRegistrar"),
    "Professor, Associate Professor and Assistant Professor")
check("within days", dates.within_days("apply within 30 days of this advertisement"), 30)
check("within days: hard copy / employment news", dates.within_days(
    "Last date for online submission is 21 days from the date of publication of advertisement employment newspaper. "
    "The hard copy of the applications should reach the Institute within 07 days from the date of last date."), None)
# later notices about a recruitment become update rows (22 Dec)
check("update kinds", [classify.update_kind(t, ro) for t, ro in [
    ("Admit Card for the post of Junior Assistant (Advt No. 05/2026)", False),
    ("Result of Written Test for Assistant Registrar", False),
    ("B.Sc Semester III Result 2026", False),
    ("List of shortlisted candidates for the post of Project Associate-I", False),
    ("Interview schedule for Assistant Professor posts", False),
    ("Corrigendum to Advertisement No. 12/2026", False),
    ("Extension of last date for recruitment of Technical Officer", False),
    ("SSC CGL 2026 Admit Card", True), ("Result", True), ("Result", False),
    ("Admission list for M.A. Hindi", False), ("Tender for supply of chairs", False),
    ("Exam date for the post of LDC", False), ("Merit list for admission", False)]],
    ["Admit Card", "Result", None, "Shortlist", "Interview List", "Corrigendum", "Date Extension",
     "Admit Card", "Result", None, None, None, "Exam Date", None])
print("\nall passed" if not fails else f"\n{fails} failed")
sys.exit(1 if fails else 0)
