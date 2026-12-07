"""Turn legal/*.md into public/<name>.html. Run after filling in the [blanks]:  python3 scripts/build-legal.py"""
import pathlib, markdown, re
root = pathlib.Path(__file__).resolve().parent.parent
tpl = """<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · Tutor Desk</title><link href="https://fonts.googleapis.com/css2?family=Bitter:wght@800&family=Atkinson+Hyperlegible:wght@400;700&display=swap" rel="stylesheet">
<style>:root{{color-scheme:light dark;--bg:light-dark(#f4f1ea,#15171a);--paper:light-dark(#fffefb,#1f2226);--ink:light-dark(#1d1f24,#ecebe6);--soft:light-dark(#5b5f68,#a7abb3);--line:light-dark(#dcd8cf,#343840);--red:#c4161c}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 "Atkinson Hyperlegible",system-ui,sans-serif}}
header{{background:var(--red);padding:16px max(5vw,16px)}}header a{{display:inline-block;background:#fff;color:#1d1f24;border-radius:6px;padding:6px 14px;font:800 22px Bitter,serif;text-decoration:none}}
main{{max-width:800px;margin:32px auto 64px;padding:28px max(4vw,16px);background:var(--paper);border:1px solid var(--line);border-radius:14px}}
h1,h2{{font-family:Bitter,Georgia,serif;line-height:1.15}}h1{{font-size:clamp(30px,5vw,42px);margin-top:0}}h2{{font-size:22px;margin-top:32px}}
table{{border-collapse:collapse;width:100%;font-size:15px;display:block;overflow-x:auto}}th,td{{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}}th{{background:light-dark(#f3f0e8,#272a30)}}
a{{color:inherit}}footer{{text-align:center;color:var(--soft);font-size:14px;margin-bottom:40px}}footer a{{margin:0 8px}}</style></head>
<body><header><a href="/">Tutor Desk</a></header><main>{body}</main>
<footer><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/dpa.html">Data processing agreement</a></footer></body></html>"""
for md in sorted((root / "legal").glob("*.md")):
    text = md.read_text()
    title = re.search(r"^# (.+)$", text, re.M).group(1)
    html = markdown.markdown(text, extensions=["tables"])
    (root / "public" / f"{md.stem}.html").write_text(tpl.format(title=title, body=html))
    print("wrote public/%s.html" % md.stem)
