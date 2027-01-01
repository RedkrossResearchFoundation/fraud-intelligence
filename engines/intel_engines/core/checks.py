"""Check digits and other sums with one right answer. Every engine that calls a number valid does it through here,
so the same code can work the answer out a second time when a fact is verified."""
import hashlib
import re

B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
B32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
VER_D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
         [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]]
VER_P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
         [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]]


def luhn(number):
    d = [int(c) for c in re.sub(r"\D", "", number)][::-1]
    return bool(d) and sum(x if i % 2 == 0 else (x * 2 - 9 if x > 4 else x * 2) for i, x in enumerate(d)) % 10 == 0


def verhoeff(number):
    c = 0
    for i, x in enumerate(reversed([int(c) for c in re.sub(r"\D", "", number)])):
        c = VER_D[c][VER_P[i % 8][x]]
    return c == 0


def gstin(v):
    """Luhn mod 36 over the first 14 characters."""
    v = v.upper()
    if not re.fullmatch(r"\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]", v):
        return False
    total = 0
    for i, ch in enumerate(v[:14]):
        p = B36.index(ch) * (2 if i % 2 else 1)
        total += p // 36 + p % 36
    return B36[(36 - total % 36) % 36] == v[14]


def _letters(v):
    return "".join(str(B36.index(c)) for c in v.upper())


def lei(v):
    """ISO 17442: letters as numbers, remainder 1 on division by 97."""
    return bool(re.fullmatch(r"[0-9A-Z]{18}\d{2}", v.upper())) and int(_letters(v)) % 97 == 1


def iban(v):
    v = re.sub(r"\s", "", v).upper()
    return bool(re.fullmatch(r"[A-Z]{2}\d{2}[0-9A-Z]{11,30}", v)) and int(_letters(v[4:] + v[:4])) % 97 == 1


def container(v):
    """ISO 6346: four letters, six digits, one check digit."""
    v = re.sub(r"[\s-]", "", v).upper()
    if not re.fullmatch(r"[A-Z]{3}[UJZ]\d{7}", v):
        return False
    val, n = {}, 10
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if n % 11 == 0:
            n += 1
        val[ch] = n
        n += 1
    s = sum((val[c] if c.isalpha() else int(c)) * 2 ** i for i, c in enumerate(v[:10]))
    return s % 11 % 10 == int(v[10])


def imo(v):
    d = re.sub(r"\D", "", v)
    return len(d) == 7 and sum(int(c) * w for c, w in zip(d, range(7, 1, -1))) % 10 == int(d[6])


def vin(v):
    """ISO 3779 with the North American check digit in place nine. Vehicles made for other markets often do not use it."""
    v = v.upper()
    if not re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", v):
        return False
    val = dict(zip("ABCDEFGHJKLMNPRSTUVWXYZ", [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9]))
    s = sum((val[c] if c.isalpha() else int(c)) * w for c, w in zip(v, [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2])) % 11
    return v[8] == ("X" if s == 10 else str(s))


def s10(v):
    """UPU S10 postal item number: two letters, eight digits, check digit, country."""
    v = v.upper()
    if not re.fullmatch(r"[A-Z]{2}\d{9}[A-Z]{2}", v):
        return False
    c = 11 - sum(int(d) * w for d, w in zip(v[2:10], [8, 6, 4, 2, 3, 5, 9, 7])) % 11
    return int(v[10]) == (0 if c == 10 else 5 if c == 11 else c)


def isbn(v):
    v = re.sub(r"[\s-]", "", v).upper()
    if re.fullmatch(r"\d{13}", v):
        return v[:3] in ("978", "979") and sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(v)) % 10 == 0
    return bool(re.fullmatch(r"\d{9}[\dX]", v)) and sum((10 if c == "X" else int(c)) * (10 - i) for i, c in enumerate(v)) % 11 == 0


def issn(v):
    v = re.sub(r"[\s-]", "", v).upper()
    return bool(re.fullmatch(r"\d{7}[\dX]", v)) and sum((10 if c == "X" else int(c)) * (8 - i) for i, c in enumerate(v)) % 11 == 0


def orcid(v):
    v = re.sub(r"[\s-]", "", v).upper()
    if not re.fullmatch(r"\d{15}[\dX]", v):
        return False
    t = 0
    for c in v[:15]:
        t = (t + int(c)) * 2
    r = (12 - t % 11) % 11
    return v[15] == ("X" if r == 10 else str(r))


def tle(line):
    """The last digit of an orbit line is the sum of its digits, with each minus sign as one."""
    return len(line) >= 69 and line[68].isdigit() and sum(int(c) if c.isdigit() else c == "-" for c in line[:68]) % 10 == int(line[68])


def nmea(sentence):
    m = re.match(r"[!$]([^*]+)\*([0-9A-Fa-f]{2})", sentence)
    if not m:
        return False
    x = 0
    for ch in m[1]:
        x ^= ord(ch)
    return x == int(m[2], 16)


def modes_crc(hexmsg):
    """Mode S parity: the remainder of a whole DF17 message is zero."""
    n, bits = int(hexmsg, 16), len(hexmsg) * 4
    for i in range(bits - 24):
        if n >> (bits - 1 - i) & 1:
            n ^= 0x1FFF409 << (bits - 25 - i)
    return n & 0xFFFFFF == 0


# ---- crypto addresses ----
def b58check(v):
    n = 0
    for c in v:
        if c not in B58:
            return None
        n = n * 58 + B58.index(c)
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
    raw = b"\0" * (len(v) - len(v.lstrip("1"))) + raw
    return raw[:-4] if len(raw) > 5 and hashlib.sha256(hashlib.sha256(raw[:-4]).digest()).digest()[:4] == raw[-4:] else None


def bech32(v):
    """Returns the witness version of a Bitcoin address, or None."""
    if v != v.lower() and v != v.upper():
        return None
    v = v.lower()
    p = v.rfind("1")
    if p < 1 or len(v) > 90 or any(c not in B32 for c in v[p + 1:]) or v[:p] not in ("bc", "tb"):
        return None
    d = [B32.index(c) for c in v[p + 1:]]
    chk = 1
    for x in [ord(c) >> 5 for c in v[:p]] + [0] + [ord(c) & 31 for c in v[:p]] + d:
        top, chk = chk >> 25, (chk & 0x1FFFFFF) << 5 ^ x
        for i, g in enumerate([0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]):
            chk ^= g if top >> i & 1 else 0
    return d[0] if (chk == 1 and d[0] == 0) or (chk == 0x2BC830A3 and 0 < d[0] <= 16) else None


def keccak256(data):
    """The hash Ethereum uses. It is not the SHA3-256 of the standard library: the padding differs."""
    rc, r = [], 1
    for _ in range(24):
        c = 0
        for j in range(7):
            if r & 1:
                c ^= 1 << ((1 << j) - 1)
            r = r << 1 ^ (0x171 if r >> 7 & 1 else 0)
        rc.append(c)
    rot = [[0, 36, 3, 41, 18], [1, 44, 10, 45, 2], [62, 6, 43, 15, 61], [28, 55, 25, 21, 56], [27, 20, 39, 8, 14]]
    m, rate = (1 << 64) - 1, 136
    p = bytearray(data) + b"\x01" + b"\0" * (rate - len(data) % rate - 1)
    p[-1] |= 0x80
    a = [[0] * 5 for _ in range(5)]
    turn = lambda x, n: (x << n | x >> (64 - n)) & m if n else x
    for off in range(0, len(p), rate):
        for i in range(rate // 8):
            a[i % 5][i // 5] ^= int.from_bytes(p[off + i * 8:off + i * 8 + 8], "little")
        for k in rc:
            c = [a[x][0] ^ a[x][1] ^ a[x][2] ^ a[x][3] ^ a[x][4] for x in range(5)]
            d = [c[(x - 1) % 5] ^ turn(c[(x + 1) % 5], 1) for x in range(5)]
            a = [[a[x][y] ^ d[x] for y in range(5)] for x in range(5)]
            b = [[0] * 5 for _ in range(5)]
            for x in range(5):
                for y in range(5):
                    b[y][(2 * x + 3 * y) % 5] = turn(a[x][y], rot[x][y])
            a = [[b[x][y] ^ (~b[(x + 1) % 5][y] & b[(x + 2) % 5][y]) & m for y in range(5)] for x in range(5)]
            a[0][0] ^= k
    return b"".join(a[i % 5][i // 5].to_bytes(8, "little") for i in range(4))


def eip55(v):
    """True: mixed case and right. None: no mixed case, so nothing to check. False: mixed case and wrong."""
    h = v[2:]
    if h in (h.lower(), h.upper()):
        return None
    k = keccak256(h.lower().encode()).hex()
    return all(c == (c.upper() if int(k[i], 16) > 7 else c.lower()) for i, c in enumerate(h))


def crypto(v):
    """(name of the chain, is it well formed) or None."""
    if re.fullmatch(r"0x[0-9a-fA-F]{40}", v):
        return ("Ethereum or a chain like it", eip55(v) is not False)
    if re.fullmatch(r"(?:bc1|BC1)[0-9a-zA-Z]{11,87}", v):
        return ("Bitcoin", bech32(v) is not None)
    if re.fullmatch(r"T[1-9A-HJ-NP-Za-km-z]{33}", v):
        raw = b58check(v)
        return ("TRON", raw is not None and raw[0] == 0x41)
    if re.fullmatch(r"[13][1-9A-HJ-NP-Za-km-z]{25,34}", v):
        raw = b58check(v)
        return ("Bitcoin", raw is not None and len(raw) == 21 and raw[0] in (0, 5))
    return None


def onion_v3(host):
    """A version 3 onion name holds a public key, a checksum and the version."""
    import base64
    name = host.lower().removesuffix(".onion").split(".")[-1]
    if not re.fullmatch(r"[a-z2-7]{56}", name):
        return False
    raw = base64.b32decode(name.upper())
    return raw[34] == 3 and hashlib.sha3_256(b".onion checksum" + raw[:32] + b"\x03").digest()[:2] == raw[32:34]


def cvss31(vector):
    """Base score of a CVSS 3.0 or 3.1 vector, or None."""
    m = dict(p.split(":") for p in vector.upper().split("/")[1:] if p.count(":") == 1)
    try:
        av = {"N": .85, "A": .62, "L": .55, "P": .2}[m["AV"]]
        ac = {"L": .77, "H": .44}[m["AC"]]
        wide = m["S"] == "C"
        pr = {"N": .85, "L": .68 if wide else .62, "H": .5 if wide else .27}[m["PR"]]
        ui = {"N": .85, "R": .62}[m["UI"]]
        c, i, a = ({"H": .56, "L": .22, "N": 0}[m[k]] for k in "CIA")
    except KeyError:
        return None
    iss = 1 - (1 - c) * (1 - i) * (1 - a)
    imp = 7.52 * (iss - .029) - 3.25 * (iss - .02) ** 15 if wide else 6.42 * iss
    if imp <= 0:
        return 0.0
    n = round(min((1.08 if wide else 1) * (imp + 8.22 * av * ac * pr * ui), 10) * 100000)
    return n / 100000 if n % 10000 == 0 else (n // 10000 + 1) / 10
