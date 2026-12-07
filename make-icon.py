import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent
with sync_playwright() as p:
    b = p.chromium.launch()
    for size, name in [(512, 'icon-512.png'), (180, 'apple-touch-icon.png'), (32, 'icon-32.png')]:
        pg = b.new_page(viewport={'width': 512, 'height': 512}, device_scale_factor=size / 512)
        pg.goto((ROOT / 'icon.html').as_uri())
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(ROOT / name), clip={'x': 0, 'y': 0, 'width': 512, 'height': 512})
        pg.close()
        print(name, (ROOT / name).stat().st_size)
    b.close()
