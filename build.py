"""Run python3 build.py after updating content.json. No external dependencies."""
from pathlib import Path
from html import escape as e
from hashlib import sha256
import json
import os

os.chdir(Path(__file__).parent)
data = json.loads(Path('content.json').read_text())
projects = data['projects']
featured = sorted((p for p in projects if 'order' in p), key=lambda p:p['order'])
groups = ['全部', '影像與影音', '資料分析', 'AI 應用', '平台與工具']
assert len(set(p['title'] for p in projects)) == len(projects)
assert [p['order'] for p in featured] == list(range(1,len(featured)+1))
assert all(1 <= p['group'] < len(groups) and p['text'] for p in projects)
def asset(name):
    return name+'?v='+sha256(Path(name).read_bytes()).hexdigest()[:10]

def card(p):
    img = p['image']
    assert Path(img).name == img and Path('images',img).is_file()
    assert not p['url'] or p['url'].startswith('https://')
    caption = e(p['caption'])
    return f"""<button class="card" data-url="{e(p['url'])}" data-index="{projects.index(p)}">
    <span class="frame"><img src="images/{e(img)}" alt="{caption}"></span>
    <span class="meta">{p['order']:02} / {e(p['title'])}</span>
    <strong>{e(p['headline'])} <span>↗</span></strong>
    <span class="credit">{caption.split('｜')[0]}</span></button>"""

def item(p):
    return f"""<article data-group="{p['group']}"><time>{e(p['date'])}</time>
    <div><h3>{e(p['title'])}</h3><p>{e(p['text'])}</p></div></article>"""

def rows(section):
    return ''.join(f'<div class="row"><b>{e(a)}</b><span>{e(b)}</span></div>' for a,b in data[section])

blocks = dict(css=asset('style.css'),js=asset('app.js'),cards='\n'.join(map(card,featured)),
    entries='\n'.join(map(item,projects)),skills=rows('skills'),history=rows('history'),
    filters=''.join(f'<button aria-pressed="{str(i==0).lower()}">{s}</button>' for i,s in enumerate(groups)),
    count=str(len(projects)),total=f'{len(featured):02}')
html = Path('page.html.in').read_text()
for name,value in blocks.items():
    html = html.replace('@'+name+'@',value)
assert html.count('<article ')==len(projects) and html.count('class="card"')==len(featured)
Path('index.html').write_text(html)
