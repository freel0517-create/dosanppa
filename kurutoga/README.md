# 쿠루토가 개발 비화 쇼츠 (1080x1920, 약 43초)

- `web/` : three.js 3D 모션 씬 + 자막 (lines.js 에 자막/타이밍)
- `render.mjs` : Playwright로 프레임 렌더 → `main_1080.mp4` (나레이션 길이 = durations.json)
- `ovl_A/B/C.mov` : 실사 구간 위에 얹는 자막/헤더(투명)
- `events.json` : 줄 타이밍, 실사 구간, 효과음 큐
- `compose.py` : 공식 영상 + 3D + 나레이션 + 효과음 합성

## PC에서 최종 합성
1. `clips.json` 에 A/B/C 구간용 공식 영상 파일과 시작초 입력
2. `python compose.py --vo D:/shorts-pipeline/kurutoga_vo --sfx D:/shorts-pipeline/kurutoga_sfx --out D:/shorts-pipeline/kurutoga_out`
3. 결과: `kurutoga_final.mp4`(효과음 포함), `kurutoga_no_sfx.mp4`(나레이션만)

## 재렌더 (자막·모션 수정 시)
`npm i three @fontsource/noto-sans-kr playwright` 후
`node render.mjs main_1080.mp4 1080 1920 30 --dur=durations.json` /
`node render.mjs ovl 1080 1920 30 --dur=durations.json --ov=1` (PNG → ffmpeg로 mov)
