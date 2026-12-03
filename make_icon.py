
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "images" / "icons" / "icon-512.png"

SIZE = 512

# Создаём квадратный фон
image = Image.new("RGB", (SIZE, SIZE))
pixels = image.load()

# Градиент фона
for y in range(SIZE):
    for x in range(SIZE):
        t = (x + y) / (SIZE * 2)

        start = (16, 43, 70)
        end = (7, 24, 43)

        color = tuple(
            int(start[i] * (1 - t) + end[i] * t)
            for i in range(3)
        )

        pixels[x, y] = color

draw = ImageDraw.Draw(image)

# Скруглённая форма
mask = Image.new("L", (SIZE, SIZE), 0)
mask_draw = ImageDraw.Draw(mask)
mask_draw.rounded_rectangle(
    (0, 0, SIZE - 1, SIZE - 1),
    radius=112,
    fill=255
)

# Северное сияние
points = []

for x in range(75, 438, 4):
    y = 175 - 110 * math.sin((x - 75) / 363 * math.pi) + 35 * (
        (x - 75) / 363
    )
    points.append((x, int(y)))

draw.line(
    points,
    fill="#54e5d5",
    width=13,
    joint="curve"
)

# Шрифты
try:
    font_main = ImageFont.truetype("arialbd.ttf", 150)
    font_sub = ImageFont.truetype("arial.ttf", 27)
except OSError:
    font_main = ImageFont.load_default()
    font_sub = ImageFont.load_default()

# Главные буквы
draw.text(
    (256, 220),
    "СП",
    font=font_main,
    fill="white",
    anchor="mm"
)

# Название
draw.text(
    (256, 365),
    "СЕВЕРНЫЙ ПУЛЬС",
    font=font_sub,
    fill="#54e5d5",
    anchor="mm"
)

# Применяем скругления
image.putalpha(mask)

# Сохраняем PNG
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
image.save(OUTPUT, format="PNG")

print("Иконка успешно создана!")
print(f"Файл: {OUTPUT}")
print(f"Размер: {image.size[0]}x{image.size[1]}")
