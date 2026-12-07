"""오늘의 신문 — 홈 화면 아이콘 만들기 (v1.2)

원본 그림 downloads/kids-newspaper/icon-preview-v2/icon-4-globe.png (1254×1254)에는
네 모서리에 검은 라운드 여백이 있다. 안쪽을 6% 크롭하고, 크롭 뒤에도 남는 검은 모서리
조각은 바로 안쪽의 피치 색으로 덮어 **검은색이 한 픽셀도 없는 꽉 찬 정사각형**으로 만든 뒤
icon-source.png(1104×1104)로 저장하고, 그것에서 512·180·32 크기를 뽑는다.

    python3 make-icon.py
"""
from PIL import Image, ImageChops

SRC = '/workspace/downloads/kids-newspaper/icon-preview-v2/icon-4-globe.png'
CROP_RATIO = 0.06          # 네 변에서 6%씩 크롭

src = Image.open(SRC).convert('RGB')
w, h = src.size
s = round(w * CROP_RATIO)
icon = src.crop((s, s, w - s, h - s)).copy()
px = icon.load()
cw, ch = icon.size


def dark(x, y):
    r, g, b = px[x, y]
    return r < 45 and g < 45 and b < 45


# 크롭 뒤 남은 검은 모서리 픽셀을 대각선 안쪽의 밝은 색으로 덮는다
fixed = 0
for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
    for y in range(ch):
        for x in range(cw):
            near_corner = (x < cw * 0.14 or x > cw * 0.86) and (y < ch * 0.14 or y > ch * 0.86)
            if not near_corner or not dark(x, y):
                continue
            for d in range(4, 220):
                nx, ny = x + dx * d, y + dy * d
                if not (0 <= nx < cw and 0 <= ny < ch):
                    break
                if sum(px[nx, ny]) > 430:
                    px[x, y] = px[nx, ny]
                    fixed += 1
                    break

left = [(x, y) for y in range(ch) for x in range(cw)
        if ((x < cw * 0.1 or x > cw * 0.9) and (y < ch * 0.1 or y > ch * 0.9)) and sum(px[x, y]) < 150]
# 한 번에 다 못 덮은 픽셀은 이웃한 밝은 픽셀 색으로 몇 번 더 덮는다
rounds = 0
while left and rounds < 12:
    for x, y in left:
        around = [px[nx, ny] for nx in (x - 1, x, x + 1) for ny in (y - 1, y, y + 1)
                  if 0 <= nx < cw and 0 <= ny < ch and sum(px[nx, ny]) >= 150]
        if around:
            px[x, y] = max(around, key=sum)
    rounds += 1
    left = [(x, y) for x, y in left if sum(px[x, y]) < 150]
assert not left, f'모서리에 검은 픽셀이 남아 있다: {left[:5]}'

icon.save('icon-source.png', optimize=True)
for size, name in ((512, 'icon-512.png'), (180, 'apple-touch-icon.png'), (32, 'icon-32.png')):
    icon.resize((size, size), Image.LANCZOS).save(name, optimize=True)
    print(name, size)
print('icon-source.png', icon.size, '· 모서리 보정', fixed, 'px')
