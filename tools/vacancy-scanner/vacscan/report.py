"""CSV + a single self-contained HTML page for each report."""
import csv
import html
import json
import os

COLS = ["Organisation", "Post / Vacancy", "Last date", "Type", "Total vacancies", "Eligibility", "Age limit",
        "Published", "Advt No", "Status", "Confidence", "Verified", "New?", "Link", "Row type", "Update type", "Parent link"]


def write(rows, outdir, name, title, stats):
    os.makedirs(outdir, exist_ok=True)
    base = os.path.join(outdir, name)
    with open(base + ".csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        for r in rows:
            w.writerow([r.get(c, "") or ("Ad" if c == "Row type" else "") for c in COLS])
    data = json.dumps([[str(r.get(c, "")) for c in COLS] for r in rows], ensure_ascii=False)
    page = f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>{html.escape(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{{font:14px system-ui,'Segoe UI',sans-serif;margin:16px;color:#1f2328}}h1{{font-size:19px;margin:0 0 4px}}
.s{{color:#57606a;margin-bottom:10px}}input,select{{padding:6px 8px;margin:0 6px 10px 0;border:1px solid #d0d7de;border-radius:6px}}
table{{border-collapse:collapse;width:100%}}th,td{{border:1px solid #d8dee4;padding:6px 8px;vertical-align:top;text-align:left}}
th{{background:#f6f8fa;position:sticky;top:0;cursor:pointer}}tr:nth-child(even) td{{background:#fbfcfd}}
.new{{background:#dafbe1;color:#116329;padding:1px 6px;border-radius:9px;font-size:12px}}
.High{{color:#116329}}.Medium{{color:#9a6700}}.Low{{color:#cf222e}}td.el{{max-width:360px}}</style>
<h1>{html.escape(title)}</h1><div class="s">{html.escape(stats)}</div>
<input id="q" placeholder="Search post / organisation / eligibility" size="40">
<select id="t"><option value="">All types</option><option>Regular</option><option>Contract</option><option>Both / mixed</option><option>Not clear</option></select>
<select id="c"><option value="">All confidence</option><option>High</option><option>Medium</option><option>Low</option></select>
<label><input type="checkbox" id="n"> only NEW</label>
<table><thead><tr>{''.join(f'<th data-i="{i}">{html.escape(c)}</th>' for i, c in enumerate(COLS))}</tr></thead><tbody id="b"></tbody></table>
<script>
const C={json.dumps(COLS)},D={data};let sortI=2,asc=true;
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}}[c]));
const key=(r,i)=>{{const v=r[i];const m=/^(\\d\\d)-(\\d\\d)-(\\d{{4}})$/.exec(v);return m?m[3]+m[2]+m[1]:(i==2?'9':'')+v.toLowerCase()}};
function draw(){{const q=document.getElementById('q').value.toLowerCase(),t=document.getElementById('t').value,
c=document.getElementById('c').value,n=document.getElementById('n').checked;
const rows=D.filter(r=>(!t||r[3]==t)&&(!c||r[10]==c)&&(!n||r[12]=='NEW')&&(!q||r.join(' ').toLowerCase().includes(q)))
.sort((a,b)=>(key(a,sortI)<key(b,sortI)?-1:1)*(asc?1:-1));
document.getElementById('b').innerHTML=rows.map(r=>'<tr>'+r.map((v,i)=>i==13?'<td><a href="'+esc(v)+'" target="_blank" rel="noopener">open</a></td>':
i==12?'<td>'+(v=='NEW'?'<span class="new">NEW</span>':'')+'</td>':i==10?'<td class="'+esc(v)+'">'+esc(v)+'</td>':
'<td'+(i==5?' class="el"':'')+'>'+esc(v)+'</td>').join('')+'</tr>').join('');}}
document.querySelectorAll('th').forEach(h=>h.onclick=()=>{{const i=+h.dataset.i;asc=sortI==i?!asc:true;sortI=i;draw()}});
['q','t','c','n'].forEach(i=>document.getElementById(i).addEventListener('input',draw));draw();
</script></html>"""
    with open(base + ".html", "w", encoding="utf-8") as f:
        f.write(page)
    return base
