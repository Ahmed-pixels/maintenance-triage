"""Build Maintenance-Triage-standalone.html: index.html with all CSS and JS inlined.

Run from this folder:  python3 build-standalone.py
"""
import pathlib
import re

root = pathlib.Path(__file__).parent
html = (root / "index.html").read_text(encoding="utf-8")

# Inline the stylesheet
css = (root / "css" / "styles.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="css/styles.css">', "<style>\n" + css + "\n</style>")

# Inline every local script, keeping the same order
def inline(match):
    src = match.group(1)
    code = (root / src).read_text(encoding="utf-8")
    assert "</script" not in code, f"{src} contains </script>"
    return f"<script>/* ---- {src} ---- */\n{code}\n</script>"

html = re.sub(r'<script src="(js/[^"]+)"></script>', inline, html)

out = root / "Maintenance-Triage-standalone.html"
out.write_text(html, encoding="utf-8")
print(f"Wrote {out.name} ({out.stat().st_size // 1024} KB)")
