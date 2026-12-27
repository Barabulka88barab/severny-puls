"""Режим проверки покупки (цена 0 ₽).
  python tools/test_mode.py on    платное уходит на сервер, появляются окна покупки
  python tools/test_mode.py off   всё возвращается, чтобы редактировать тексты
Бэкенд ищется рядом: ..\\Severny_Puls_backend (другой путь можно указать вторым словом)."""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
mode = sys.argv[1] if len(sys.argv) > 1 else ""
BACKEND = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT.parent / "Severny_Puls_backend"
if mode not in ("on", "off") or not (BACKEND / "main.py").is_file():
    sys.exit(f"Запуск: python tools/test_mode.py on|off [папка бэкенда]. Бэкенд: {BACKEND}")


def copy_newer(source: Path, target: Path) -> None:
    """Копирует файлы, не затирая более свежие."""
    for file in source.rglob("*"):
        if file.is_file():
            dest = target / file.relative_to(source)
            if not dest.exists() or file.stat().st_mtime > dest.stat().st_mtime:
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(file, dest)


def set_line(path: Path, pattern: str, line: str) -> None:
    raw = path.read_bytes() if path.exists() else b""
    text = raw.decode("utf-8-sig")
    if re.search(pattern, text, flags=re.M):
        text = re.sub(pattern, line, text, flags=re.M)
    else:
        text = text.rstrip("\r\n") + "\n" + line + "\n"
    path.write_bytes(text.encode("utf-8"))


flags = ROOT / "js" / "access-control.js"
if mode == "on":
    subprocess.run([sys.executable, str(ROOT / "tools" / "split_paid_content.py"), "--apply"], cwd=ROOT, check=True)
    copy_newer(ROOT / "paid_content", BACKEND / "paid")
    # дорожки, оставшиеся в открытой папке после прошлого переноса
    for place in (BACKEND / "paid").glob("*/data/places/*.json"):
        walk_dir = place.parents[2]
        for track in (json.loads(place.read_text(encoding="utf-8-sig")).get("audio") or {}).values():
            src = track.get("src")
            if src and not (walk_dir / src).exists():
                if (ROOT / src).is_file():
                    (walk_dir / src).parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(ROOT / src, walk_dir / src)
                else:
                    print("Нет дорожки:", src)
    missing = [slug for slug in ("murmansk-2h", "icebreaker-lenin")
               if not (BACKEND / "paid" / slug / "data" / "walks" / slug / "walk.json").is_file()]
    if not (BACKEND / "paid" / "gastro-walk" / "data" / "gastro" / "days.json").is_file():
        missing.append("gastro-walk")
    if missing:
        sys.exit("Не нашлись платные файлы для: " + ", ".join(missing) + ". Режим не включён.")
else:
    for slug in ("murmansk-2h", "icebreaker-lenin"):
        copy_newer(BACKEND / "paid" / slug, ROOT)

on = mode == "on"
set_line(flags, r"^export const PAYWALL_DISABLED = \w+;", f"export const PAYWALL_DISABLED = {'false' if on else 'true'};")
set_line(flags, r"^export const TEST_FREE = \w+;", f"export const TEST_FREE = {'true' if on else 'false'};")
set_line(BACKEND / ".env", r"^TEST_FREE=[^\r\n]*", f"TEST_FREE={'1' if on else '0'}")
print("Тестовый режим ВКЛЮЧЁН. Перезапустите сервер." if on else "Тестовый режим выключен. Перезапустите сервер.")
