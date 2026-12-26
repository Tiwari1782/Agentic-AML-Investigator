"""Download the official PDFs listed in sources.json into ./external/."""
import hashlib, json, pathlib, urllib.request
root = pathlib.Path(__file__).parent
out = root / "external"; out.mkdir(exist_ok=True)
for s in json.loads((root / "sources.json").read_text()):
    try:
        req = urllib.request.Request(s["url"], headers={"User-Agent": "Mozilla/5.0"})
        data = urllib.request.urlopen(req, timeout=90).read()
        if not data.startswith(b"%PDF"):
            raise ValueError("response is not a PDF")
        (out / f"{s['id']}.pdf").write_bytes(data)
        print("OK    ", s["id"], hashlib.sha256(data).hexdigest()[:12])
    except Exception as e:
        print("FAILED", s["id"], "-", e, "\n       Download in your browser:", s["url"])
