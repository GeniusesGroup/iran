"""Offline, one JPEG per page. No HTTP, no overwrites, no source deletion."""
from argparse import ArgumentParser
from pathlib import Path
from io import BytesIO
from math import sqrt
from PIL import Image, ImageOps

LIMIT = 500_000


def jpeg(image):
    src = image.convert('RGB')
    size = src.size
    for _ in range(24):
        im = src if size == src.size else src.resize(size, Image.Resampling.LANCZOS)
        def at(q):
            stream = BytesIO()
            im.save(stream, 'JPEG', quality=q, optimize=True, subsampling=0)
            return stream.getvalue()
        result = at(97)
        if len(result) <= LIMIT:
            return result
        result = at(80)
        if len(result) <= LIMIT:
            lo, hi = 81, 96
            while lo <= hi:
                q = (lo + hi) // 2
                candidate = at(q)
                if len(candidate) <= LIMIT:
                    result, lo = candidate, q + 1
                else:
                    hi = q - 1
            return result
        factor = min(.92, max(.6, sqrt(LIMIT / len(result)) * .98))
        size = tuple(max(1, int(n * factor)) for n in size)
    raise ValueError('Size limit could not be reached')


def pages(file):
    if file.suffix.lower() == '.pdf':
        import pypdfium2 as pdfium
        with pdfium.PdfDocument(file) as doc:
            doc.init_forms()
            for i in range(len(doc)):
                page = doc[i]
                try:
                    w, h = page.get_size()
                    scale = min(240/72, 4600/max(w,h), sqrt(14_000_000/(w*h)))
                    bmp = page.render(scale=scale, may_draw_forms=True)
                    try:
                        yield jpeg(bmp.to_pil())
                    finally:
                        bmp.close()
                finally:
                    page.close()
    else:
        with Image.open(file, formats=['JPEG', 'PNG', 'WEBP']) as source:
            if source.width * source.height > 45_000_000:
                raise ValueError('Image too large')
            if source.format == 'JPEG' and file.stat().st_size <= LIMIT:
                source.load()
                yield file.read_bytes()
                return
            image = ImageOps.exif_transpose(source).convert('RGBA')
            paper = Image.new('RGB', image.size, 'white')
            paper.paste(image, mask=image.getchannel('A'))
            yield jpeg(paper)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='+', type=Path)
    parser.add_argument('--out', required=True, type=Path, help='New output folder')
    opt = parser.parse_args()
    opt.out.mkdir(parents=True, exist_ok=False)
    for f, file in enumerate(opt.files, 1):
        for i, buf in enumerate(pages(file), 1):
            if not 0 < len(buf) <= LIMIT:
                raise ValueError('Invalid image size')
            dest = opt.out / f'file-{f:03}-page-{i:03}.jpg'
            with dest.open('xb') as stream:
                stream.write(buf)
            print(dest.name, len(buf), 'bytes')
