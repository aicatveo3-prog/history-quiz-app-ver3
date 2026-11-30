# 기출 해설(문제 사진 위 단서 표시) 작업 인수인계

## 무엇을 만드는 중인가
이론정리 화면의 출제 횟수 배지(`▮ 7회 ›`)를 누르면 관련 기출 문제가 미리보기로 뜬다.
문제를 크게 보면 **사진 위에 옅은 형광펜 + 빨간 번호 핀**, **오른쪽에 해설**이 나온다.
- 해설 맨 위: 초록 카드 `찾는 것 · (가) 시대 → 청동기 시대 → 정답 ① 반달 돌칼로 …`
- 그 아래: 지문 단서 목록, 선지 ①~⑤가 각각 어느 시대·나라·인물인지
- 정답 선지 줄은 사진 위에서 초록 굵은 테두리 + '정답' 꼬리표

## 진행 상황 (1,050문제 중)
| 시대 | 문제 | 상태 |
|---|---|---|
| 01 선사 · 고조선 · 여러 나라 | 46 | 완료 |
| 02 삼국 · 가야 | 80 | 완료 |
| 03 남북국 · 후삼국 | 81 | 완료 (69-48 공통지문 제외) |
| 04 고려 | 166 | 완료 |
| 05 조선 전기 | 88 | 완료 |
| 06 조선 후기 | 111 | 완료 |
| 07 개항기 · 대한제국 | 142 | 앞쪽 77문제 완료 (81-28 ~ 71-37) · **뒤쪽 65문제(70-28~) 다음 차례** |
| 08 일제 강점기 | 162 | 남음 (2번) |
| 09 현대사 | 122 | 남음 (2번) |
| 10 시대 통합 · 지역사 | 52 | 남음 |

## 파일
- `pipeline/annotations_src/era-XX.txt` — **사람(AI)이 쓰는 메모 원본** (가장 중요). 01~03을 꼭 먼저 읽고 형식·말투를 맞출 것.
- `pipeline/annotations_src/ocr-XX.json` — 문제 사진 글자 위치 (Windows OCR 결과)
- `pipeline/build_annotations.py` — 메모 + OCR → `data/annotations/ann-XX.js`, `index.js`
- `pipeline/check_annotations.py` — 자동 검사 (정답 일치 · 형식 · 같은 단어 다른 설명)
- `pipeline/annotations_dump.py` — 시대별 기출 텍스트·정답을 한 파일로 뽑기
- `pipeline/annotations_sheets.py` — 해설을 사진 위에 그린 검수용 PNG 만들기
- `tools/ann-review.html` — 브라우저 검수 화면 (시대 선택 `<option>`을 새 시대마다 추가)
- 화면 코드: `js/theory-ann.js`, `styles/theory-ann.css`, `js/theory-qpreview.js` (이번 작업에서는 건드릴 필요 없음)

## 메모 형식 (era-XX.txt)
```
## 62-01
a | (가) 시대 | 청동기 시대
s | 민무늬 토기 | 청동기 시대
c1 | 반달 돌칼 | 청동기 시대 · 벼 수확
c2 | 막집 | 구석기 시대
```
- `a | 찾는 것 | 답` — 문제마다 1줄 필수. 기출 텍스트의 선지 번호가 사진과 어긋난 문제만 4번째 칸에 정답 문장을 직접 적는다.
- `s | 핵심어 | 설명` — 지문 속 단서 2~3개
- `c1~c5 | 핵심어 | 설명` — 선지 5개 모두
- **핵심어는 문제 사진에 실제로 적힌 글자**여야 위치가 잡힌다. 설명은 짧게 `나라/왕/인물 · 근거` 형식.
- 순서·시기 문제: `642 (이전)`, `660 (이후)`, `(가) 554 · 성왕 전사`처럼 연도로.
- 옳지 않은 것 고르기: 선지마다 `· 옳음` / `✗`.

## 시대 하나(또는 절반) 작업 순서
```powershell
# 1) 글자 위치 읽기 (몇 초)
python -c "import json,os; u=json.loads(open('data/bundle/units.js',encoding='utf-8').read().split('=',1)[1].strip().rstrip(';')); qs=[e for e in u['eras'] if e['id']=='04'][0]['questions']; json.dump([{'key':q,'path':os.path.abspath(f'data/assets/{q[:2]}/q{q[3:]}.webp')} for q in qs],open('ocr-list-04.json','w',encoding='utf-8'),ensure_ascii=False)"
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/winrt_ocr_batch.ps1 -ListFile ocr-list-04.json -OutJson pipeline/annotations_src/ocr-04.json
# 2) 기출 텍스트·정답 뽑기 → 읽고 era-04.txt 작성
python pipeline/annotations_dump.py . 04 era04-questions.txt
# 3) 빌드 + 자동 검사
python pipeline/build_annotations.py 04
python pipeline/check_annotations.py 04
# 4) 검수 그림 만들기 → PNG를 한 장씩 눈으로 확인
python pipeline/annotations_sheets.py 04 검수폴더
```
(ocr-list, 질문 덤프, 검수 PNG는 임시 파일이니 프로젝트 밖 임시 폴더에 둘 것)
- 메모를 셸 heredoc(`cat <<'EOF'`)으로 붙이면 따옴표(`'왕'`) 때문에 깨질 수 있다. 임시 파일에 써서 `cat 임시파일 >> era-XX.txt`로 붙인다.
- 검수 PNG는 `PIL thumbnail((1100,1700))`로 줄여서 보면 한 번에 더 많이 볼 수 있다.

## 검수 때 자주 나온 문제와 해결
- **엉뚱한 글자에 잡힘**: 짧은 핵심어가 다른 단어 안에 들어 있으면 그쪽에 잡힌다. 예) '국사'→'불국사'·'삼국사기', '마가'→'장마가'. → 더 고유한 단어로 바꾼다('거칠부', '가축의 이름으로 관직명').
- **시험지 오탈자**: OCR·기출 텍스트에 '국시', '미록사', '경에왕' 같은 오탈자가 있다. 핵심어는 사진 글자와 맞아야 하지만 해설에 오탈자가 그대로 보이면 안 되므로, 바른 표기로 써도 위치가 잡히는지 빌드 결과로 확인한다(대부분 비슷한 글자로도 잡힘).
- **위치 못 찾음(정상)**: 사진 선지(문화유산 사진 고르기), 순서형 선지 `(가)-(다)-(나)`, 연표형 `(나)`, 그림 속 글자. 오른쪽 해설은 그대로 나오므로 그냥 둬도 된다.
- **선지 번호 어긋남**: 기출 텍스트의 c1~c5가 사진과 하나씩 밀린 문제가 있다(예: 68-48). 빌드가 자동 처리하고 report에 적는다. 정답 문장이 틀리면 a 줄 4번째 칸으로 고친다.
- **선지 핀이 글자를 가림**: ①~⑤ 기호를 OCR이 못 읽은 줄은 핀이 글자 위에 놓일 수 있다. 빌드가 왼쪽 여백 기준(가운데 값)에서 130px 안쪽이면 여백으로 맞춘다(04 고려에서 수정).
- **사진 선지 이름표**: 사진 선지(기출 텍스트가 `[이미지]`)의 이름표 글자를 찾으면 핀을 그 글자 왼쪽 위에 둔다(한 줄에 선지가 여러 개라 왼쪽 여백 핀이 엉뚱한 곳을 가리키던 문제, 04에서 수정).
- **사진 선지 이름이 틀린 경우**: 기출 텍스트의 `[이미지]` 선지 이름이 실제 사진과 다를 수 있다(예: 74-19). 사진 문제는 원본 사진을 직접 열어 확인하고, 확신이 없으면 `종묘 아님`처럼 판단에 필요한 만큼만 쓴다.
- **공통 지문 문제**(sharedPassages)는 미리보기에서 해설을 안 띄우므로 메모에서 빼도 된다.

## 지켜야 할 것
- 사용자에게는 **항상 한국어**로, 쉬운 말로 보고한다.
- 해설은 **시험에 나오는 내용만**. 지문에 등장만 한 쓸데없는 세부 정보는 넣지 않는다.
- 다른 AI가 `js/theory.js`, `DESIGN_MANUAL.md`, `data/bundle/theory.js`, `data/text/theory/*` 를 고치고 있다. **절대 건드리거나 커밋하지 말 것.** 커밋할 때는 이번 작업 파일만 `git add` 한다.
- 시대(또는 절반)마다 따로 커밋·푸시해서 문제가 생기면 그 부분만 되돌릴 수 있게 한다. 커밋 메시지는 한국어로.
- 푸시 후 GitHub Pages(https://aicatveo3-prog.github.io/history-quiz-app-ver3/)에 `data/annotations/ann-XX.js`가 올라왔는지 확인한다.
- 확신이 없는 역사 내용은 지어내지 말고, 기출 텍스트·정답표·이론정리(data/text/theory) 내용을 근거로 쓴다.
