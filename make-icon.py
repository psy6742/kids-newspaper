"""오늘의 신문 — 홈 화면 아이콘 만들기 (v1.1)

icon-source.png(1024×1024, 크림 배경에 접힌 신문 그림)에서
apple-touch-icon.png(180), icon-512.png(512), icon-32.png(32)를 만든다.
    python3 make-icon.py
"""
from PIL import Image

src = Image.open('icon-source.png').convert('RGB')
for size, name in [(512, 'icon-512.png'), (180, 'apple-touch-icon.png'), (32, 'icon-32.png')]:
    src.resize((size, size), Image.LANCZOS).save(name, optimize=True)
    print(name, size)
