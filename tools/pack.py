"""Repackage an aapt2-linked APK into a valid, installable APK.

Two jobs, both of which PowerShell's ZipArchive got wrong:
 1. aapt2 on Windows writes asset sub-directories with backslashes
    ("assets/css\\app.css"); the Android AssetManager cannot find those, so every
    entry name is normalised to forward slashes.
 2. Android 11+ (targetSdk >= 30) refuses to install an APK whose
    resources.arsc is deflated (INSTALL_PARSE_FAILED_RESOURCES_ARSC_COMPRESSED),
    and packed images/libraries must stay stored as well. .NET's
    CreateEntry(..., NoCompression) silently re-deflates small entries, so the
    compression method is set explicitly here.

usage: python pack.py <linked.apk> <classes.dex> <out.apk>
"""

import os
import sys
import zipfile

STORE_NAMES = {"resources.arsc"}
STORE_EXT = {
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp",
    ".so", ".mp3", ".mp4", ".m4a", ".ogg", ".wav", ".ttf", ".otf",
}


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__)
        return 2
    src, dex, dst = sys.argv[1], sys.argv[2], sys.argv[3]

    stored = []
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w") as zout:
        for info in zin.infolist():
            name = info.filename.replace("\\", "/")
            if name.endswith("/"):
                continue
            data = zin.read(info)
            ext = os.path.splitext(name)[1].lower()
            if (
                name in STORE_NAMES
                or ext in STORE_EXT
                or info.compress_type == zipfile.ZIP_STORED
            ):
                ctype = zipfile.ZIP_STORED
                stored.append(name)
            else:
                ctype = zipfile.ZIP_DEFLATED
            zi = zipfile.ZipInfo(name, date_time=info.date_time)
            zi.compress_type = ctype
            zi.external_attr = info.external_attr
            zi.internal_attr = info.internal_attr
            zi.create_system = 0
            zout.writestr(zi, data)

        with open(dex, "rb") as fh:
            dex_bytes = fh.read()
        zi = zipfile.ZipInfo("classes.dex", date_time=(2026, 1, 1, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = 0o644 << 16
        zi.create_system = 0
        zout.writestr(zi, dex_bytes)

    with zipfile.ZipFile(dst) as check:
        arsc = check.getinfo("resources.arsc")
        if arsc.compress_type != zipfile.ZIP_STORED:
            print("ERROR: resources.arsc is still compressed", file=sys.stderr)
            return 1
        bad = [i.filename for i in check.infolist() if "\\" in i.filename]
        if bad:
            print("ERROR: backslash entries remain: " + ", ".join(bad[:5]), file=sys.stderr)
            return 1

    print("    entries=%d  stored=%s" % (len(stored) + 1, ", ".join(stored)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
