"""Render social images offline from snapshots of /api/tools and /api/apps."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path, help='directory containing tools.json and apps.json')
parser.add_argument('--font', default='/System/Library/Fonts/Supplemental/Arial Unicode.ttf')
args = parser.parse_args()
images = {}
for endpoint, kind in [('tools', 'products'), ('apps', 'apps')]:
    rows = json.loads((args.directory / f'{endpoint}.json').read_text())[endpoint]
    for row in rows:
        slug = row['slug']
        if not re.fullmatch(r'[a-z0-9_-]+', slug) or row['status'] != 'approved':
            continue
        key = f'{kind}/{slug}'
        name = row['name_en'] or slug
        host = urlsplit(row['url']).hostname or ''
        image = Image.new('RGB', (1200, 630), '#faf6ef')
        draw = ImageDraw.Draw(image)
        def font(size):
            return ImageFont.truetype(args.font, size)
        def lines(text, face, width, limit):
            result = ['']
            for char in text.strip():
                if draw.textlength(result[-1] + char, font=face) > width:
                    if len(result) == limit:
                        result[-1] = result[-1].rstrip()[:-1] + '…'
                        break
                    result.append('')
                result[-1] += char
            return '\n'.join(line.strip() for line in result)
        draw.rectangle((0, 0, 17, 630), fill='#de6224')
        draw.text((64, 45), 'DirTool', font=font(42), fill='#973710')
        draw.text((64, 127), row['category'].replace('-', ' ').upper(), font=font(25), fill='#675a52')
        draw.multiline_text((64, 186), lines(name, font(66), 1060, 2), font=font(66), fill='#231a17')
        draw.multiline_text((64, 385), lines(row['short_en'], font(31), 1050, 2), font=font(31), fill='#51463f')
        draw.line((64, 530, 1136, 530), fill='#d3c7b9', width=2)
        draw.text((64, 550), host, font=font(28), fill='#352a24')
        from io import BytesIO
        buffer = BytesIO()
        image.save(buffer, 'WEBP', quality=80)
        data = buffer.getvalue()
        filename = f'{slug}-{hashlib.sha256(data).hexdigest()[:10]}.webp'
        output = root / 'public/share' / kind / filename
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(data)
        images[key] = f'/share/{kind}/{filename}'
(root / 'shared/content/share-images.json').write_text(json.dumps(images, indent=2, sort_keys=True) + '\n')
print(f'{len(images)} product images')
