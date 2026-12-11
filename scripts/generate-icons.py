"""Создание web/Android иконок из мастер-PNG без изменения оригинала."""

from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageOps, ImageFilter, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets/branding/bloop-icon.png"
WEB_ICONS = {
    "favicon-16x16.png": 16,
    "favicon-32x32.png": 32,
    "favicon-48x48.png": 48,
    "apple-touch-icon.png": 180,
    "icon-192.png": 192,
    "icon-512.png": 512,
}
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
ADAPTIVE_CANVAS_DP = 108
ADAPTIVE_ARTWORK_DP = 60


def contained_icon(source, canvas_size, artwork_size):
    # Весь прозрачный холст помещается без обрезки и растягивания.
    artwork = ImageOps.contain(source, (artwork_size, artwork_size), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((canvas_size - artwork.width) // 2,
                                   (canvas_size - artwork.height) // 2))
    return canvas


def adaptive_background(source, canvas_size, artwork_size):
    # Продолжаем края исходного фона, не увеличивая центральную рыбу.
    artwork = ImageOps.contain(source, (artwork_size, artwork_size), Image.Resampling.LANCZOS)
    left = (canvas_size - artwork.width) // 2
    top = (canvas_size - artwork.height) // 2
    right = left + artwork.width
    bottom = top + artwork.height
    background = Image.new("RGBA", (canvas_size, canvas_size))
    background.paste(artwork, (left, top))
    background.paste(artwork.crop((0, 0, 1, artwork.height)).resize((left, artwork.height)), (0, top))
    background.paste(artwork.crop((artwork.width - 1, 0, artwork.width, artwork.height))
                     .resize((canvas_size - right, artwork.height)), (right, top))
    background.paste(background.crop((0, top, canvas_size, top + 1))
                     .resize((canvas_size, top)), (0, 0))
    background.paste(background.crop((0, bottom - 1, canvas_size, bottom))
                     .resize((canvas_size, canvas_size - bottom)), (0, bottom))
    return background.filter(ImageFilter.GaussianBlur(canvas_size / ADAPTIVE_CANVAS_DP * 6))


def adaptive_foreground(source, canvas_size, artwork_size):
    # Мягко соединяем края центральной картинки с продолженным фоном.
    foreground = contained_icon(source, canvas_size, artwork_size)
    margin = (canvas_size - artwork_size) // 2
    feather = max(1, round(canvas_size / ADAPTIVE_CANVAS_DP * 3))
    mask = Image.new("L", (canvas_size, canvas_size))
    ImageDraw.Draw(mask).rectangle((margin + feather, margin + feather,
                                   margin + artwork_size - feather - 1,
                                   margin + artwork_size - feather - 1), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(feather / 2))
    from PIL import ImageChops
    foreground.putalpha(ImageChops.multiply(foreground.getchannel("A"), mask))
    return foreground


def save_android_preview(source):
    # Маски применяются к видимым 72dp, а не ко всему техническому холсту 108dp.
    size = 432
    foreground = adaptive_foreground(source, size, ADAPTIVE_ARTWORK_DP * 4)
    background = adaptive_background(source, size, ADAPTIVE_ARTWORK_DP * 4)
    background.alpha_composite(foreground)
    visible = background.crop((72, 72, 360, 360))
    preview = Image.new("RGBA", (600, 300), (235, 240, 245, 255))
    for index, shape in enumerate(("circle", "rounded")):
        mask = Image.new("L", visible.size)
        draw = ImageDraw.Draw(mask)
        if shape == "circle":
            draw.ellipse((0, 0, 287, 287), fill=255)
        else:
            draw.rounded_rectangle((0, 0, 287, 287), radius=65, fill=255)
        preview.paste(visible, (index * 300 + 6, 6), mask)
    path = ROOT / "android/build/icon-mask-preview.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    preview.save(path)


def main():
    original_hash = sha256(SOURCE.read_bytes()).hexdigest()
    with Image.open(SOURCE) as image:
        source = image.convert("RGBA")

    outputs = []
    for filename, size in WEB_ICONS.items():
        outputs.append((ROOT / "assets/branding/icons" / filename,
                        contained_icon(source, size, size)))

    for density, factor in DENSITIES.items():
        folder = ROOT / "android/app/src/main/res" / f"mipmap-{density}"
        size = round(48 * factor)
        for filename in ("ic_launcher.png", "ic_launcher_round.png"):
            outputs.append((folder / filename, contained_icon(source, size, size)))
        # Центральная картинка 60dp; отдельный фон закрывает весь холст 108dp.
        outputs.append((folder / "ic_launcher_foreground.png",
                        adaptive_foreground(source, round(ADAPTIVE_CANVAS_DP * factor),
                                       round(ADAPTIVE_ARTWORK_DP * factor))))
        outputs.append((folder / "ic_launcher_background.png",
                        adaptive_background(source, round(ADAPTIVE_CANVAS_DP * factor),
                                            round(ADAPTIVE_ARTWORK_DP * factor))))

    for path, icon in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
        icon.save(path, optimize=True)
        with Image.open(path) as saved:
            assert saved.size == icon.size and saved.mode == "RGBA"
        print(f"{path.relative_to(ROOT)}: {icon.width}x{icon.height} RGBA")

    assert sha256(SOURCE.read_bytes()).hexdigest() == original_hash
    save_android_preview(source)
    print(f"Master PNG unchanged: SHA256 {original_hash}")


if __name__ == "__main__":
    main()
