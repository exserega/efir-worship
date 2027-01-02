from urllib.parse import urlsplit


def permitted_origin(headers) -> bool:
    origin = headers.get("origin")
    if origin is None:
        # Браузер не присылает Origin для картинок и ссылок, но отмечает запрос с другого сайта.
        return headers.get("sec-fetch-site") != "cross-site"
    parsed = urlsplit(origin)
    return parsed.scheme == "http" and parsed.netloc == headers.get("host")
