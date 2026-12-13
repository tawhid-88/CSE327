"""Fetch a curriculum JSON document from an administrator-supplied URL.

northsouth.edu serves its curriculum as HTML and blocks automated clients
(HTTP 403), so a pasted *page* link cannot be imported directly. What this
module supports is the other useful case: a link that already serves the
curriculum JSON (a department API, a raw file on a CDN or repository). The
administrator pastes that link and the server retrieves it once, at import
time, on their behalf.

Because the URL comes from a user, every request is treated as hostile:

* only ``http``/``https`` are allowed;
* the host is resolved and rejected unless every address is public — this
  blocks ``localhost``, ``127.0.0.1``, ``169.254.169.254`` (cloud metadata),
  and internal networks;
* redirects are re-checked with the same rule;
* the response is capped at 2 MB and must be JSON.

No credentials or cookies are ever sent.
"""

import ipaddress
import json
import socket
import urllib.error
import urllib.parse
import urllib.request

MAX_BYTES = 2 * 1024 * 1024
TIMEOUT_SECONDS = 10
USER_AGENT = "CampusConnectCurriculumImport/1.0"


class CurriculumFetchError(ValueError):
    """The link could not be fetched, or did not return a curriculum JSON object."""


def _check_url(url):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("http", "https"):
        raise CurriculumFetchError("Only http and https links can be imported.")
    hostname = parsed.hostname
    if not hostname:
        raise CurriculumFetchError("The link is missing a host name.")

    try:
        addresses = socket.getaddrinfo(hostname, parsed.port or 80, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise CurriculumFetchError(f"Could not resolve {hostname}.") from exc

    for info in addresses:
        address = ipaddress.ip_address(info[4][0])
        if not address.is_global:
            raise CurriculumFetchError(
                "That link points to a private or local address, so it cannot be fetched."
            )
    return url


class _GuardedRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_curriculum_json(url):
    """Download ``url`` and return the parsed JSON object it serves."""
    url = (url or "").strip()
    if not url:
        raise CurriculumFetchError("Paste a link to the curriculum JSON.")

    _check_url(url)
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    opener = urllib.request.build_opener(_GuardedRedirectHandler)

    try:
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            body = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise CurriculumFetchError(
            f"The link returned HTTP {exc.code}. If the page is a normal web page, "
            "copy its curriculum table into the JSON box instead."
        ) from exc
    except urllib.error.URLError as exc:
        raise CurriculumFetchError(f"Could not reach that link: {exc.reason}.") from exc
    except (TimeoutError, socket.timeout) as exc:
        raise CurriculumFetchError("The link took too long to respond.") from exc

    if len(body) > MAX_BYTES:
        raise CurriculumFetchError("The file at that link is larger than 2 MB.")
    if not body.strip():
        raise CurriculumFetchError("The link returned an empty response.")

    try:
        payload = json.loads(body.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise CurriculumFetchError(
            "That link does not serve JSON. Paste the curriculum JSON in the box instead."
        ) from exc
    if not isinstance(payload, dict):
        raise CurriculumFetchError("The JSON at that link must be an object.")
    return payload
