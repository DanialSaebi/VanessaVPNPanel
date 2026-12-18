"""Issue private links without exposing tokens in the periodic user list."""

import hashlib
import secrets


def issue(encrypt):
    raw = secrets.token_urlsafe(32).encode()
    return hashlib.sha256(raw).hexdigest(), encrypt(raw)


def qr(url):
    import segno

    return (
        segno.make_qr(url, error="m")
        .svg_inline(omitsize=True, border=4, light="white")
        .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    )
