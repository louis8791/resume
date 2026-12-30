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
default_profile = {
    'page_title': '張謦安 Louis Chang ｜ AI 應用工程師作品集',
    'meta_description': '張謦安的作品與履歷。從法律辯論走進 AI 工程，開發影像檢測、影音編輯與資料分析工具。',
    'role': 'AI APPLICATION ENGINEER',
    'hero_headline': '從法律辯論走進 AI 開發。',
    'hero_summary': '我在台北從事 AI 應用開發。我用 Python 做影像檢測、影音剪輯和資料分析工具，讓人能回頭查證 AI 的每個判斷。',
    'story_heading_line1': '從辯論場到',
    'story_heading_line2': '開發現場',
    'story_p1': '在輔仁大學法律系讀書、帶演辯社時，我習慣先問「這個結論的依據在哪裡？」現在做 AI 工具，我把這個問題帶進了產品設計。',
    'story_p2': '例如，事件雷達會保留每則新聞的來源，影音工作台讓人從摘要找到原話。就算重新執行字幕模型，使用者校對過的文字也會保留下來。',
    'github_url': 'https://github.com/louis8791',
    'github_label': 'GitHub / louis8791 ↗',
}
profile = {**default_profile, **data.get('profile', {})}
assert all(isinstance(v, str) and v.strip() for v in profile.values())
assert profile['github_url'].startswith('https://')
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
    count=str(len(projects)),total=f'{len(featured):02}',
    **{k: e(v) for k, v in profile.items()})
html = Path('page.html.in').read_text()
for name,value in blocks.items():
    html = html.replace('@'+name+'@',value)
assert html.count('<article ')==len(projects) and html.count('class="card"')==len(featured)
Path('index.html').write_text(html)
