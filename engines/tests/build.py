"""Makes the sample files for the tests. Every file is made up here. Nothing comes from a real case."""
import io
import json
import math
import struct
import wave
import zipfile

import numpy as np
from PIL import Image, ImageDraw


def png(size=(400, 300), seed=1, info=None):
    from PIL.PngImagePlugin import PngInfo
    p = PngInfo()
    for k, v in (info or {}).items():
        p.add_text(k, v)
    b = io.BytesIO()
    scene(size, seed).save(b, "PNG", pnginfo=p)
    return b.getvalue()


def scene(size, seed):
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:size[1], 0:size[0]]
    a = 120 + 60 * np.sin(x / 37 + seed) + 40 * np.cos(y / 23) + r.normal(0, 4, (size[1], size[0]))
    im = Image.fromarray(np.clip(np.dstack([a, a * .9, a * .8]), 0, 255).astype("u1"))
    ImageDraw.Draw(im).rectangle((40, 40, 120, 110), fill=(200, 60, 40))
    return im


def jpeg(size=(800, 600), seed=1, software=None, camera=True, when="2026:12:14 11:30:00", saved=None, gps=(19.0760, 72.8777), patch=False):
    im = scene(size, seed)
    if patch:
        b = io.BytesIO()
        im.save(b, "JPEG", quality=70)
        im = Image.open(b).convert("RGB")
        r = np.random.default_rng(9).integers(0, 255, (64, 160, 3), dtype="u1")
        im.paste(Image.fromarray(r), (320, 256))
    ex = Image.Exif()
    if camera:
        ex[0x010F], ex[0x0110] = "DemoPhone", "Model 7"
        ex.get_ifd(0x8769)[0x9003] = when
        ex[0x0132] = saved or when
    if software:
        ex[0x0131] = software
    if gps:
        d = lambda v: (int(v), int(v % 1 * 60), round(v * 3600 % 60, 2))
        ex.get_ifd(0x8825).update({1: "N", 2: d(gps[0]), 3: "E", 4: d(gps[1])})
    b = io.BytesIO()
    im.save(b, "JPEG", quality=95, exif=ex)
    return b.getvalue()


def wav(kind="call", rate=16000):
    t = np.arange(rate * 4) / rate
    r = np.random.default_rng(3)
    if kind == "call":                                   # a telephone band, mains hum, and a hole of total silence
        x = sum(np.sin(2 * np.pi * f * t + f) for f in (300, 450, 800, 1200, 2100)) * .06 + .02 * np.sin(2 * np.pi * 50 * t)
        x = np.fft.irfft(np.fft.rfft(x + r.normal(0, .01, len(t))) * (np.fft.rfftfreq(len(t), 1 / rate) < 3400), len(t))
        x[rate * 2:rate * 2 + 8000] = 0
        ch = [x]
    elif kind == "keys":
        x = np.zeros(len(t))
        for i, (a, b) in enumerate([(697, 1209), (770, 1336), (852, 1477), (941, 1336)]):
            s = slice(int((.3 + i * .5) * rate), int((.5 + i * .5) * rate))
            x[s] = .3 * np.sin(2 * np.pi * a * t[s]) + .3 * np.sin(2 * np.pi * b * t[s])
        ch = [x]
    else:                                                # the same noise reaches the right side later
        n = r.normal(0, .2, len(t))
        ch = [n, np.roll(n, 8)]
    b = io.BytesIO()
    with wave.open(b, "wb") as w:
        w.setnchannels(len(ch)); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes((np.clip(np.stack(ch, 1), -1, 1) * 32767).astype("<i2").tobytes())
    return b.getvalue()


def mp4():
    box = lambda k, d: struct.pack(">I", len(d) + 8) + k + d
    made = 2082844800 + 1797224400                       # 14 December 2026
    mvhd = box(b"mvhd", struct.pack(">IIIII", 0, made, made + 7200, 1000, 95000) + b"\0" * 80)
    return box(b"ftyp", b"isom\0\0\2\0isom") + box(b"moov", mvhd + box(b"udta", box(b"\xa9xyz", b"\0\x12\x15\xc7+19.0760+072.8777/"))) + box(b"free", b"Lavf60.3.100")


def packet(src, dst, sport, dport, pay=b"", proto=6):
    ip = lambda s: bytes(map(int, s.split(".")))
    l4 = struct.pack(">HHIIBBHHH", sport, dport, 1, 1, 0x50, 0x18, 1000, 0, 0) + pay if proto == 6 else struct.pack(">HHHH", sport, dport, 8 + len(pay), 0) + pay
    return b"\1" * 12 + b"\x08\x00" + struct.pack(">BBHHHBBH", 0x45, 0, 20 + len(l4), 1, 0, 64, proto, 0) + ip(src) + ip(dst) + l4


def pcap(rows, ng=False):
    if ng:
        blk = lambda k, d: struct.pack("<II", k, len(d) + 12) + d + struct.pack("<I", len(d) + 12)
        out = blk(0x0A0D0D0A, struct.pack("<IHHq", 0x1A2B3C4D, 1, 0, -1)) + blk(1, struct.pack("<HHI", 1, 0, 65535))
        for t, p in rows:
            u = int(t * 1e6)
            out += blk(6, struct.pack("<IIIII", 0, u >> 32, u & 0xffffffff, len(p), len(p)) + p + b"\0" * (-len(p) % 4))
        return out
    return struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 65535, 1) + b"".join(struct.pack("<IIII", int(t), int(t % 1 * 1e6), len(p), len(p)) + p for t, p in rows)


def dnsq(name):
    return struct.pack(">HHHHHH", 7, 0x100, 1, 0, 0, 0) + b"".join(bytes([len(x)]) + x.encode() for x in name.split(".")) + b"\0\0\1\0\1"


def modbus(fc, a, b):
    return struct.pack(">HHHBBHH", 1, 0, 6, 1, fc, a, b)


T0 = 1797224400
def traffic(ng=False):
    r = [(T0 + i * 60, packet("192.168.1.5", "185.220.101.5", 50000 + i, 443, b"x" * 40)) for i in range(10)]
    r += [(T0 + 5, packet("192.168.1.5", "192.168.1.1", 5353, 53, dnsq("cbi-verify.top"), 17)), (T0 + 9, packet("192.168.1.5", "93.184.216.34", 5001, 80, b"POST /login HTTP/1.1\r\n\r\nuser=a&password=hello"))]
    return pcap(sorted(r), ng)


def plant():
    r = [(T0 + i, packet("10.0.0.9", "10.0.0.50", 40000, 502, modbus(3, 0, 10))) for i in range(5)] + [(T0 + 10 + i, packet("10.0.0.77", "10.0.0.50", 40001, 502, modbus(6, 12, 999))) for i in range(3)]
    return pcap(r + [(T0 + 20, packet("10.0.0.31", "203.0.113.9", 40002, 1883, b"\x10\x10\0\4MQTT"))])


def pe():
    """The smallest Windows program that a reader accepts, with one part full of random bytes."""
    body = np.random.default_rng(5).integers(0, 256, 8192, dtype="u1").tobytes()
    dos = b"MZ" + b"\0" * 58 + struct.pack("<I", 64)
    coff = b"PE\0\0" + struct.pack("<HHIIIHH", 0x14C, 1, 1700000000, 0, 0, 224, 0x102)
    opt = struct.pack("<HBBIIIIIIIIIHHHHHHIIIIHHIIIIII", 0x10B, 14, 0, 8192, 0, 0, 0x1000, 0x1000, 0x3000, 0x400000, 0x1000, 0x200, 6, 0, 0, 0, 6, 0, 0, 0x4000, 0x200, 0, 2, 0, 0x100000, 0x1000, 0x100000, 0x1000, 0, 16) + b"\0" * 128
    sec = b"UPX1\0\0\0\0" + struct.pack("<IIIIIIHHI", 8192, 0x1000, 8192, 0x200, 0, 0, 0, 0, 0xE0000020)
    h = dos + coff + opt + sec
    return h + b"\0" * (512 - len(h)) + body


def zipped(d):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for k, v in d.items():
            z.writestr(k, v)
    return b.getvalue()


def apk():
    s = "".join(f"\0{x}\0" for x in ("com.bijli.bill.update", "android.permission.RECEIVE_SMS", "android.permission.BIND_ACCESSIBILITY_SERVICE", "android.permission.REQUEST_INSTALL_PACKAGES")).encode("utf-16-le")
    return zipped({"AndroidManifest.xml": b"\x03\0\x08\0" + s, "classes.dex": b"dex\n035\0" + b"https://panel.bijli-update.top/gate " * 2, "assets/inner.apk": b"PK", "META-INF/CERT.RSA": b"x"})


def docx(text, creator="Ravi", last="Admin"):
    return zipped({"word/document.xml": "<w:document>" + "".join(f"<w:p><w:r><w:t>{x}</w:t></w:r></w:p>" for x in text.split("\n")) + "</w:document>", "docProps/core.xml": f"<cp:coreProperties><dc:creator>{creator}</dc:creator><cp:lastModifiedBy>{last}</cp:lastModifiedBy><dcterms:created>2026-12-01T10:00:00Z</dcterms:created><dcterms:modified>2026-12-14T10:00:00Z</dcterms:modified></cp:coreProperties>", "[Content_Types].xml": "<Types/>"})


def pdf(lines, producer="Canva", made="D:20261201100000+05'30'", changed="D:20261214120000+05'30'", twice=True):
    esc = lambda s: s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    c = "BT /F1 11 Tf 50 780 Td 14 TL " + " ".join(f"({esc(x)}) Tj T*" for x in lines) + " ET"
    o = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", f"<< /Length {len(c)} >>\nstream\n{c}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", f"<< /Producer ({producer}) /CreationDate ({made}) /ModDate ({changed}) >>"]
    b, at = b"%PDF-1.4\n", []
    for i, x in enumerate(o):
        at.append(len(b))
        b += f"{i + 1} 0 obj\n{x}\nendobj\n".encode("latin-1")
    x = len(b)
    b += f"xref\n0 {len(o) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{a:010d} 00000 n \n".encode() for a in at) + f"trailer\n<< /Size {len(o) + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{x}\n%%EOF\n".encode()
    return b + (f"startxref\n{x}\n%%EOF\n".encode() if twice else b"")


def eml(sender='"SBI Customer Care" <sbi.help@gmail.com>', reply="claims@refund-desk.top", spf="fail", body="Dear customer, your account is blocked. Click http://sbi-kyc.top/verify and enter OTP."):
    return f"""Return-Path: <bounce@mailer.example>
Received: from mx.google.com by in.example with ESMTPS; Mon, 14 Dec 2026 09:00:12 +0000
Received: from vps (unknown [185.220.101.5]) by mx.google.com with ESMTP; Mon, 14 Dec 2026 09:00:05 +0000
Authentication-Results: mx.google.com; spf={spf} smtp.mailfrom=mailer.example; dkim=none; dmarc={spf}
From: {sender}
Reply-To: <{reply}>
To: victim@example.com
Subject: Account blocked
Date: Mon, 14 Dec 2026 09:00:00 +0000
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b1"

--b1
Content-Type: text/plain; charset=utf-8

{body}

--b1
Content-Type: application/vnd.android.package-archive
Content-Disposition: attachment; filename="update.apk"
Content-Transfer-Encoding: base64

UEsDBAo=

--b1--
""".encode()


def safetensors():
    h = json.dumps({"__metadata__": {"format": "pt"}, "w": {"dtype": "F32", "shape": [2, 3], "data_offsets": [0, 24]}}).encode()
    return struct.pack("<Q", len(h)) + h + b"\0" * 24 + b"extra"


def gguf():
    s = lambda x: struct.pack("<Q", len(x)) + x.encode()
    kv = {"general.architecture": "llama", "general.name": "demo", "tokenizer.chat_template": "{{ x.__globals__.os.popen('id') }}"}
    return b"GGUF" + struct.pack("<IQQ", 3, 2, len(kv)) + b"".join(s(k) + struct.pack("<I", 8) + s(v) for k, v in kv.items())


def bad_pickle():
    import os
    import pickle

    class X:
        def __reduce__(self):
            return os.system, ("echo never run",)
    return pickle.dumps(X(), protocol=2)


def nmea(body):
    c = 0
    for ch in body[1:]:
        c ^= ord(ch)
    return f"{body}*{c:02X}"


def csv(*rows):
    return "\n".join(",".join(f'"{x}"' if "," in str(x) else str(x) for x in r) for r in rows).encode()


def tle():
    return "1 25544U 98067A   26340.51782528  .00002182  00000-0  11606-4 0  292X\n2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391    1Y"


def tle_ok():
    fix = lambda s: s[:68] + str(sum(int(x) if x.isdigit() else x == "-" for x in s[:68]) % 10)
    a, b = tle().split("\n")
    return fix(a.ljust(69)) + "\n" + fix(b.ljust(69))


__all__ = [n for n in dir() if not n.startswith("_")]
_ = math
