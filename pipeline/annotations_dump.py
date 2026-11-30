"""시대별 기출 텍스트·정답을 한 파일로 뽑기 (메모 작성용)
사용: python pipeline/annotations_dump.py . 04 출력.txt
"""
import json, glob, sys, re, os
root, era, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.chdir(root)
u = json.loads(open('data/bundle/units.js', encoding='utf-8').read().split('=', 1)[1].strip().rstrip(';'))
E = [e for e in u['eras'] if e['id'] == era][0]
qs = E['questions']
theme = {q: t['id'] + ' ' + t['name'] for t in E['themes'] for q in t['questions']}
atoms = {}
d = json.load(open('data/text/era_corpus.json', encoding='utf-8'))
for e in d['eras']:
    for t in e['themes']:
        for a in t['items']:
            atoms.setdefault(a['questionId'], []).append(a)
ans, shared = {}, {}
for f in glob.glob('data/exams/*.json'):
    ex = json.load(open(f, encoding='utf-8'))
    for q in ex['questions']:
        ans[q['id']] = q['answer']
    for sp in ex.get('sharedPassages') or []:
        for n in sp['questions']:
            shared[f"{ex['id'] if isinstance(ex['id'], int) else ex['id']}-{n:02d}"] = sp['id']
res = []
for q in qs:
    A = atoms.get(q, [])
    st = [a for a in A if a['kind'] == 'stimulus']
    ch = sorted([a for a in A if a['kind'] != 'stimulus'], key=lambda a: a['atomId'])
    s = st[0] if st else {}
    seen, chl = set(), []
    for a in ch:
        k = a['atomId'].split(':', 2)[-1]
        if k in seen:
            continue
        seen.add(k)
        chl.append(f"{k}: {re.sub(r'[ \t\n]+', ' ', a['text'])[:160]}")
    res.append(f"### {q} [{theme.get(q)}] 정답 {ans.get(q)}{' (공통지문)' if q in shared else ''}\nQ: {s.get('stem','')}\n"
               f"S: {re.sub(r'[ \t\n]+', ' ', s.get('text',''))[:650]}\n" + "\n".join(chl))
open(out, 'w', encoding='utf-8').write("\n\n".join(res))
print(len(res))
