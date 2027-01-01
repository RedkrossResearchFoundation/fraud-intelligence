"""Opens the files of a case. Nothing is run, no link is followed and no macro is started. A file that cannot be read says so."""
import csv
import hashlib
import io
import json
import re
import struct
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from email import policy
from email.parser import BytesParser
from email.utils import parsedate_to_datetime

from .text import dates, first_date, redact

MAX_TEXT = 400_000
MAX_UNZIP = 60 * 1024 * 1024
MAGIC = [(b"%PDF", "pdf"), (b"\x89PNG", "image"), (b"\xff\xd8\xff", "image"), (b"GIF8", "image"), (b"BM", "image"), (b"II*\0", "image"), (b"MM\0*", "image"), (b"PK\x03\x04", "zip"), (b"MZ", "exe"), (b"\x7fELF", "elf"), (b"\xd0\xcf\x11\xe0", "ole"), (b"\xd4\xc3\xb2\xa1", "pcap"), (b"\xa1\xb2\xc3\xd4", "pcap"), (b"\x4d\x3c\xb2\xa1", "pcap"), (b"\x0a\x0d\x0d\x0a", "pcapng"), (b"dex\n", "dex"), (b"GGUF", "gguf"), (b"Rar!", "archive"), (b"7z\xbc\xaf", "archive"), (b"\x1f\x8b", "archive"), (b"SQLite format 3\0", "sqlite"), (b"\x1aE\xdf\xa3", "video"), (b"ID3", "audio"), (b"fLaC", "audio"), (b"OggS", "audio")]


@dataclass
class Table:
    name: str
    header: list
    rows: list
    source: str = ""

    def col(self, pattern):
        """Index of the first column whose heading fits."""
        return next((i for i, h in enumerate(self.header) if re.search(pattern, h, re.I)), None)

    def cells(self, i):
        return [r[i] if i is not None and i < len(r) else "" for r in self.rows]

    def numbers(self, i):
        return [number(v) for v in self.cells(i)]

    def numeric(self):
        """Columns that are mostly numbers."""
        out = []
        for i in range(len(self.header)):
            v = [x for x in self.cells(i) if str(x).strip()]
            if len(v) >= 3 and sum(number(x) is not None for x in v) >= 0.8 * len(v):
                out.append(i)
        return out


@dataclass
class File:
    name: str
    data: bytes
    id: str = "E1"
    kind: str = "binary"
    text: str = ""
    note: str = ""
    meta: dict = field(default_factory=dict)
    tables: list = field(default_factory=list)
    sha256: str = ""


@dataclass
class Message:
    at: datetime | None
    who: str
    text: str
    source: str = ""


@dataclass
class Payment:
    at: datetime | None
    out: float
    into: float
    text: str
    balance: float | None = None
    source: str = ""
    row: int = 0


def number(v):
    s = re.sub(r"(?:₹|\brs\.?|\binr\b|[$€,\s])", "", str(v), flags=re.I)
    m = re.fullmatch(r"(\()?([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\)?(cr|dr|%)?\.?", s, re.I)
    return None if not m else (-1 if m[1] or (m[3] or "").lower() == "dr" else 1) * float(m[2])


def sniff(data, name=""):
    for sig, kind in MAGIC:
        if data.startswith(sig):
            if kind == "image" and sig == b"BM" and len(data) > 6 and struct.unpack("<I", data[2:6])[0] != len(data):
                continue
            return kind
    if data[4:8] == b"ftyp":
        return "image" if data[8:12] in (b"heic", b"mif1", b"avif") else "audio" if data[8:11] == b"M4A" else "video"
    if data[:4] == b"RIFF":
        return {b"WAVE": "wav", b"WEBP": "image", b"AVI ": "video"}.get(data[8:12], "binary")
    if len(data) > 12 and re.match(rb"\{\s*\"", data[8:40]) and struct.unpack("<Q", data[:8])[0] < len(data):
        return "safetensors"
    if data[:1] == b"\x80" and data[1:2] in (b"\2", b"\3", b"\4", b"\5") and data.rstrip()[-1:] == b".":
        return "pickle"
    head = data[:4096]
    if head and sum(b < 9 or 13 < b < 32 and b != 27 for b in head) > len(head) * .02 and not data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "binary"
    return "text"


def decode(data):
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", "replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", "replace")


def read_table(text, name):
    head = "\n".join(text.splitlines()[:30])
    sep = max(",;\t|", key=head.count)
    if head.count(sep) < 2:
        return None
    rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), delimiter=sep)][:50_000]
    return table_from(rows, name)


def table_from(rows, name):
    """Statements begin with the bank's address, so the heading is the first full row that holds no numbers."""
    rows = [r for r in rows if any(str(c).strip() for c in r)]
    width = max((len([c for c in r if str(c).strip()]) for r in rows[:60]), default=0)
    if width < 2 or len(rows) < 2:
        return None
    for i, r in enumerate(rows[:40]):
        full = [str(c) for c in r if str(c).strip()]
        if len(full) >= max(2, width * .6) and not any(number(c) is not None or first_date(c)[0] for c in full):
            return Table(name, [str(c).strip() for c in r], [[str(c).strip() for c in x] for x in rows[i + 1:]])
    return Table(name, [f"column {i + 1}" for i in range(len(rows[0]))], [[str(c).strip() for c in x] for x in rows])


CHAT = re.compile(r"^\u200e?\[?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?\s?m\.?)?)\]?\s*(?:[-–]\s*)?(?:([^:\n]{1,60}):\s)?(.*)$", re.I)


def read_chat(text):
    out = []
    clean = re.sub(r"[\u200e\u200f\u202a-\u202e]", "", text).replace("\u202f", " ").replace("\xa0", " ")
    for line in clean.splitlines()[:60_000]:
        m = CHAT.match(line)
        if m:
            d, _ = first_date(f"{m[1]} {m[2]}")
            out.append(Message(d, (m[3] or "").strip(), m[4]))
        elif out and line.strip():
            out[-1].text += "\n" + line
    return out if len([m for m in out if m.at and m.who]) >= 2 else []


def payments_of(t):
    """Reads a bank statement out of a table, or gives an empty list."""
    d = t.col(r"^(?:txn|tran\w*|value|posting|post)?\.?\s*date|^date|तारीख|दिनांक")
    o, i, a = t.col(r"debit|withdraw|\bdr\b|paid out|money out|sent"), t.col(r"credit(?!or)|deposit|\bcr\b|paid in|money in|received"), t.col(r"^(?:txn |transaction )?(?:amount|amt)\b")
    x, b, ty, rf = t.col(r"narration|description|particular|details|remark|payee|to\b"), t.col(r"balance"), t.col(r"dr\s*/\s*cr|^type|txn type"), t.col(r"ref|utr|txn id|transaction id")
    if d is None or (o is None and i is None and a is None) or (x is None and rf is None and b is None):
        return []
    out, get = [], lambda r, k: r[k] if k is not None and k < len(r) else ""
    for n, r in enumerate(t.rows):
        at, _ = first_date(get(r, d))
        if not at:
            continue
        w, dep = abs(number(get(r, o)) or 0), abs(number(get(r, i)) or 0)
        if a is not None and not w and not dep:
            v = number(get(r, a))
            if v:
                out_ = bool(re.search(r"dr|debit|out|sent", get(r, ty), re.I)) or v < 0 or bool(re.search(r"dr\.?$", get(r, a), re.I))
                w, dep = (abs(v), 0) if out_ or ty is None and v < 0 else (0, abs(v))
        if w or dep:
            ref = get(r, rf)
            out.append(Payment(at, w, dep, (get(r, x) + (f" {ref}" if ref and ref not in get(r, x) else "")).strip(), number(get(r, b)) if b is not None else None, t.source, n + 1))
    return out


def _zip(f):
    z = zipfile.ZipFile(io.BytesIO(f.data))
    names = z.namelist()
    f.meta["names"] = names[:5000]
    total = 0

    def get(n, limit=8 * 1024 * 1024):
        nonlocal total
        info = z.getinfo(n)
        total += min(info.file_size, limit)
        if total > MAX_UNZIP:
            raise ValueError("This archive unpacks to more than is safe to read.")
        with z.open(n) as h:
            return h.read(limit)
    f.meta["dates"] = sorted({i.date_time for i in z.infolist()})[:1] + sorted({i.date_time for i in z.infolist()})[-1:]
    f.meta["encrypted"] = any(i.flag_bits & 1 for i in z.infolist())
    if "AndroidManifest.xml" in names:
        f.kind = "apk"
        f.meta["manifest"] = get("AndroidManifest.xml")
        f.meta["dex"] = [get(n) for n in names if re.fullmatch(r"classes\d*\.dex", n)][:4]
        f.meta["certs"] = [n for n in names if re.match(r"META-INF/.*\.(RSA|DSA|EC)$", n)]
    elif "word/document.xml" in names or "xl/workbook.xml" in names or "ppt/presentation.xml" in names:
        f.kind = "docx" if "word/document.xml" in names else "xlsx" if "xl/workbook.xml" in names else "pptx"
        strip = lambda b: re.sub(r"\s+\n", "\n", re.sub(r"<[^>]+>", "", re.sub(r"</w:p>|</a:p>", "\n", b.decode("utf-8", "replace"))))
        if "docProps/core.xml" in names:
            f.meta["core"] = {k: v for k, v in re.findall(r"<(?:\w+:)?(creator|lastModifiedBy|created|modified|title|revision)[^>]*>([^<]*)<", get("docProps/core.xml").decode("utf-8", "replace"))}
        f.meta["macros"] = any(n.endswith("vbaProject.bin") for n in names)
        f.meta["remote"] = re.findall(r'Target="(https?://[^"]+)"[^>]*TargetMode="External"', " ".join(get(n).decode("utf-8", "replace") for n in names if n.endswith(".rels")))[:50]
        if f.kind == "docx":
            f.text = strip(get("word/document.xml"))
        elif f.kind == "pptx":
            f.text = "\n".join(strip(get(n)) for n in sorted(names) if re.fullmatch(r"ppt/slides/slide\d+\.xml", n))
        else:
            _xlsx(f)
    else:
        chat = next((n for n in names if re.search(r"chat.*\.txt$", n, re.I)), None)
        if chat:
            f.kind, f.text = "text", decode(get(chat))
            f.meta["chat_zip"] = len(names)
        else:
            f.note = f"An archive with {len(names)} files. Add the files one by one to have them read."


def _xlsx(f):
    try:
        import openpyxl
    except ImportError:
        f.note = "Install openpyxl to read Excel files."
        return
    wb = openpyxl.load_workbook(io.BytesIO(f.data), read_only=True, data_only=True)
    for ws in list(wb.worksheets)[:6]:
        rows = [["" if c is None else c.strftime("%Y-%m-%d %H:%M").replace(" 00:00", "") if isinstance(c, datetime) else str(c) for c in r] for r in ws.iter_rows(values_only=True, max_row=20_000)]
        t = table_from(rows, ws.title)
        if t:
            f.tables.append(t)
            f.text += "\n".join(" | ".join(x for x in r if x) for r in rows[:4000]) + "\n"


def _pdf(f):
    raw = f.data
    f.meta.update(eof=raw.count(b"%%EOF"), js=len(re.findall(rb"/(?:JavaScript|JS)\b", raw)), launch=len(re.findall(rb"/Launch\b", raw)), embedded=len(re.findall(rb"/EmbeddedFile\b", raw)), sig=len(re.findall(rb"/ByteRange\b", raw)), openaction=len(re.findall(rb"/OpenAction\b", raw)))
    try:
        from pypdf import PdfReader
        r = PdfReader(io.BytesIO(raw))
        if r.is_encrypted and not r.decrypt(""):
            f.note = "This PDF is locked. Save an unlocked copy and add that."
            return
        info = r.metadata or {}
        f.meta["info"] = {str(k).lstrip("/"): str(v)[:200] for k, v in info.items()}
        f.meta["pages"] = len(r.pages)
        fonts, images, uris = set(), 0, []
        for p in r.pages[:60]:
            f.text += (p.extract_text() or "") + "\n"
            res = p.get("/Resources") or {}
            res = res.get_object() if hasattr(res, "get_object") else res
            for k in (res.get("/Font") or {}):
                fonts.add(str(res["/Font"][k].get_object().get("/BaseFont", "")).split("+")[-1].lstrip("/"))
            xo = res.get("/XObject") or {}
            images += sum(1 for k in xo if xo[k].get_object().get("/Subtype") == "/Image")
            for an in p.get("/Annots") or []:
                u = (an.get_object().get("/A") or {}).get("/URI") if hasattr(an, "get_object") else None
                if u:
                    uris.append(str(u))
        f.meta.update(fonts=sorted(x for x in fonts if x), images=images, uris=uris[:100])
        try:
            x = r.xmp_metadata
            f.meta["xmp"] = {"created": str(x.xmp_create_date or ""), "modified": str(x.xmp_modify_date or ""), "tool": str(x.xmp_creator_tool or "")} if x else {}
        except Exception:
            f.meta["xmp"] = {}
        if len(f.text.strip()) < 30:
            f.note = "This PDF holds pictures, not text. Type what it says, or add the text."
    except ImportError:
        f.note = "Install pypdf to read PDF files."
    except Exception as e:
        f.note = f"This PDF could not be read ({type(e).__name__})."


def _eml(f):
    m = BytesParser(policy=policy.default).parsebytes(f.data)
    if not m["from"]:
        return False
    body, html, files = "", "", []
    for p in m.walk():
        if p.is_multipart():
            continue
        try:
            if p.get_filename():
                files.append((p.get_filename(), p.get_payload(decode=True) or b""))
            elif p.get_content_type() == "text/plain":
                body += p.get_content()
            elif p.get_content_type() == "text/html":
                html += p.get_content()
        except Exception:
            continue
    try:
        at = parsedate_to_datetime(m["date"]) if m["date"] else None
        at = (at.astimezone(tz=None).replace(tzinfo=None) if False else (at.replace(tzinfo=None) - (at.utcoffset() or timedelta())) + timedelta(hours=5, minutes=30)) if at else None
    except Exception:
        at = None
    f.kind = "email"
    f.meta.update(headers=[(k, str(v)) for k, v in m.items()], at=at, html=html[:300_000], files=[(n, len(d), hashlib.sha256(d).hexdigest(), d[:4]) for n, d in files])
    f.text = f"From: {m['from']}\nSubject: {m['subject'] or ''}\n\n" + (body or re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(style|script).*?</\1>", " ", html)))
    return True


def _image(f):
    try:
        from PIL import ExifTags, Image
        Image.MAX_IMAGE_PIXELS = 80_000_000
        im = Image.open(io.BytesIO(f.data))
        f.meta.update(format=im.format, size=im.size, mode=im.mode)
        ex = im.getexif()
        tags = {ExifTags.TAGS.get(k, str(k)): v for k, v in ex.items()}
        tags.update({ExifTags.TAGS.get(k, str(k)): v for k, v in ex.get_ifd(0x8769).items()})
        gps = {ExifTags.GPSTAGS.get(k, str(k)): v for k, v in ex.get_ifd(0x8825).items()}
        f.meta["exif"] = {k: str(v)[:120] for k, v in tags.items() if not isinstance(v, bytes) and k not in ("ExifOffset", "GPSInfo")}
        if "GPSLatitude" in gps and "GPSLongitude" in gps:
            deg = lambda v: float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600
            f.meta["gps"] = (round(deg(gps["GPSLatitude"]) * (-1 if gps.get("GPSLatitudeRef") == "S" else 1), 6), round(deg(gps["GPSLongitude"]) * (-1 if gps.get("GPSLongitudeRef") == "W" else 1), 6))
        f.meta["info"] = {str(k): str(v)[:300] for k, v in im.info.items() if isinstance(v, (str, int, float)) and k not in ("exif",)}
        f.meta["geotiff"] = {k: str(im.tag_v2[k])[:200] for k in (33550, 33922, 34735, 34737) if im.format == "TIFF" and k in im.tag_v2}
    except ImportError:
        f.note = "Install Pillow to read pictures."
    except Exception as e:
        f.note = f"This picture could not be opened ({type(e).__name__})."


def read(name, data, id="E1"):
    f = File(re.sub(r"[\x00-\x1f<>]", "", name).replace("\\", "/").split("/")[-1][:160] or "file", bytes(data), id, sniff(data, name), sha256=hashlib.sha256(data).hexdigest())
    ext = f.name.rsplit(".", 1)[-1].lower() if "." in f.name else ""
    f.meta["ext"] = ext
    try:
        if f.kind == "zip":
            _zip(f)
        elif f.kind == "pdf":
            _pdf(f)
        elif f.kind == "image":
            _image(f)
        elif f.kind == "text":
            t = decode(data)[:MAX_TEXT * 2]
            if (ext == "eml" or re.match(r"(?:[A-Za-z-]+: .*\r?\n(?:[ \t].*\r?\n)*){3,}", t)) and re.search(r"(?mi)^from:", t[:6000]) and _eml(f):
                pass
            else:
                f.text = t
                s = t.lstrip()
                if s[:1] in "{[":
                    try:
                        f.meta["json"], f.kind = json.loads(t), "json"
                    except ValueError:
                        pass
                elif re.match(r"(?is)(?:<!doctype html|<html|<head|<body)", s) or ext in ("html", "htm"):
                    f.kind = "html"
                elif s.startswith("<?xml") or ext in ("xml", "kml", "gpx"):
                    f.kind = "xml"
        if f.kind == "text" and f.text and not f.meta.get("chat"):
            msgs = read_chat(f.text)
            if msgs:
                f.meta["chat"] = msgs
            elif ext in ("csv", "tsv") or f.text.count(",") + f.text.count("\t") + f.text.count(";") > 2 * max(3, f.text.count("\n")):
                t = read_table(f.text, f.name)
                if t and len(t.header) >= 2 and len(t.rows) >= 1 and (ext in ("csv", "tsv") or sum(len(r) == len(t.header) for r in t.rows) >= .8 * len(t.rows)):
                    f.tables.append(t)
    except Exception as e:
        f.note = f"This file could not be read ({type(e).__name__}: {str(e)[:100]})."
    f.text = redact(f.text[:MAX_TEXT])
    for t in f.tables:
        t.source = f.id
        t.header, t.rows = [redact(h) for h in t.header], [[redact(c) for c in r] for r in t.rows]
    for m in f.meta.get("chat", []):
        m.text, m.source = redact(m.text), f.id
    if f.kind == "binary" and not f.note:
        f.note = "This kind of file is not read. Its fingerprint is kept."
    return f
