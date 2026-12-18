# Vacancy Scanner v2

Sarkari websites aur unki PDFs **andar se padh ke** sirf asli job advertisements nikalta hai.
Do alag report banti hain:

| Report | File |
|---|---|
| 9 State PSC (UPPSC, BPSC, MPPSC, RPSC, HPSC, HPPSC, UKPSC, JPSC, CGPSC) | `results/latest_psc.html` |
| Central bodies, institutes, universities (baaki PSC bhi isi me) | `results/latest_central.html` |
| **Other websites**: freejobalert.com, govtjobsalert.in, linkingsky.com pe listed vacancies – har ek ka official notice padh ke check | `results/latest_other.html` |

Saath me har report ki `.csv` (Excel me khulti hai) aur `debug_...txt` (har notice kyun rakha / hataya).

## Kaunsi job dikhti hai
* Last date mili aur **aaj ya aage** ki hai -> dikhegi
* Last date mili aur nikal chuki -> **nahi** dikhegi (chahe nayi chhapi ho)
* Last date nahi mili -> tabhi dikhegi jab **pichhle 20 din me publish** hui ho (Status me "check notice" likha aata hai)

## Ek baar setup (Windows)
1. Python 3.10+ install ho ("Add Python to PATH" tick).
2. `setup_windows.bat` double-click.
3. Scanned (photo) PDFs padhne ke liye **Tesseract OCR** install karo, Hindi language tick karke
   (setup file link batati hai). Iske bina scanned PDF wali jobs "notice not readable" ke saath aati hain.

## Chalana
* `run_psc.bat` – sirf 9 State PSC (10–30 min)
* `run_other.bat` – Other websites (freejobalert / govtjobsalert / linkingsky / sarkariresult). Status me 'NOT in main report' = hamare main scan me nahi mili thi.
  In sites se sirf vacancy ka pata aur official link liya jata hai; last date, posts, eligibility official notice se aate hain.
  Jiska official notice na mile (ya sirf job-alert site pe copy ho) woh nahi dikhti.
* `run_all.bat` – sab (pehli baar 1–3 ghante; baad me cache se jaldi)
* `schedule_5am.bat` – roz subah 5 baje apne aap

Command line: `python run.py psc`, `python run.py central --only "IIT"`, `python run.py all --insecure`

## Columns
Organisation, Post, Last date, Type (Regular / Contract / Both / Not clear), Total vacancies, Eligibility,
Age limit, Published, Advt No, Status, Confidence, Verified, New?, Link.

**Confidence**: High = last date notice/listing me mili aur notice padha gaya; Medium = kuch fields nahi mile;
Low = notice padha nahi gaya (scanned PDF / OCR band). Important job ka link khol ke ek baar zaroor dekho.

## Kaise kaam karta hai
1. Site ke recruitment pages dhundhta hai (JavaScript sites ke liye browser chalata hai).
2. UPPSC: apply table se official last date; BPSC: advertisement table + Important Notice PDF.
3. Har notice ki PDF/page padhta hai – text PDF, Kruti Dev Hindi PDF (Unicode me badal ke), scanned PDF (OCR).
4. Result, admit card, eligibility list, interview schedule, tender, admission jaise notices hata deta hai.
5. Last date sirf "last date / अंतिम तिथि / closing date" jaise label ke paas wali tareekh se leta hai;
   publish date listing, file ke naam, notice ke "dated/दिनांक" se.

## Limits
* Jo site aapke network se nahi khulti woh report ke upar "sites reached" me dikhegi.
* 180 din se purani file-date wale advertisement khole nahi jaate (speed ke liye).
* Rules-based hai: kuch post names / eligibility adhure aa sakte hain – Confidence column dekho.
