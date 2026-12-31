from urllib.parse import urlsplit


def permitted_origin(headers) -> bool:
    origin = headers.get("origin")
    if origin is None:
        return True
    parsed = urlsplit(origin)
    return parsed.scheme == "http" and parsed.netloc == headers.get("host")
