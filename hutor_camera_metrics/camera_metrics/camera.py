"""Read-only ISAPI / frame client for the Hutor camera.

Lockout rule: the camera locks an account for 30 minutes after 5 failed logins. Every request builds a fresh opener
(a long-lived digest handler gets stale-nonce 401s, which count as failed logins) and sends credentials at most ONCE:
a 401 on the authenticated request is final, urllib's own retry loop (up to 5 more attempts) is switched off.
After the first 401 the client refuses every request for LOCKOUT_SECONDS and never retries.
"""
import time
import urllib.error
import urllib.request

LOCKOUT_SECONDS = 35 * 60
TIMEOUT = 15


class AuthError(Exception):
    """The camera answered 401 to the credentials (or the client is in its lockout pause)."""


class CameraError(Exception):
    """Any other failure to get an answer from the camera."""


class _OneShotDigest(urllib.request.HTTPDigestAuthHandler):
    def http_error_auth_reqed(self, auth_header, host, req, headers):
        if req.has_header(self.auth_header):     # credentials were already sent once: do not try again
            return None
        return super().http_error_auth_reqed(auth_header, host, req, headers)


class Camera:
    def __init__(self, host, user, password, clock=time.monotonic):
        self.base = "http://%s/ISAPI/" % host
        self._user = user
        self._password = password
        self._clock = clock
        self.locked_until = 0.0

    def is_locked(self):
        return self._clock() < self.locked_until

    def lock(self):
        """Pause all camera access for the lockout time (also used when another channel, SSH, was refused)."""
        self.locked_until = self._clock() + LOCKOUT_SECONDS

    def lock_remaining(self):
        return max(0.0, self.locked_until - self._clock())

    def get(self, path, timeout=TIMEOUT, max_bytes=None, deadline_s=None, forbidden_is_auth=False):
        """GET an ISAPI path, return the body bytes. Raises AuthError / CameraError.

        max_bytes / deadline_s bound a large download (read in chunks); forbidden_is_auth treats HTTP 403 like 401
        (pause and raise AuthError), for endpoints that need a higher user type.
        """
        if self.is_locked():
            raise AuthError("camera polling is paused after a failed login")
        url = self.base + path
        pm = urllib.request.HTTPPasswordMgrWithDefaultRealm()
        pm.add_password(None, self.base, self._user, self._password)
        opener = urllib.request.build_opener(_OneShotDigest(pm))
        try:
            with opener.open(urllib.request.Request(url), timeout=timeout) as r:
                if max_bytes is None and deadline_s is None:
                    return r.read()
                end = self._clock() + deadline_s if deadline_s else None
                chunks, total = [], 0
                while True:
                    c = r.read(65536)
                    if not c:
                        return b"".join(chunks)
                    chunks.append(c)
                    total += len(c)
                    if max_bytes is not None and total > max_bytes:
                        raise CameraError("answer larger than %d bytes for %s" % (max_bytes, path))
                    if end is not None and self._clock() > end:
                        raise CameraError("download took longer than %ds for %s" % (deadline_s, path))
        except urllib.error.HTTPError as e:
            if e.code == 401 or (e.code == 403 and forbidden_is_auth):
                self.locked_until = self._clock() + LOCKOUT_SECONDS
                raise AuthError("HTTP %s for %s" % (e.code, path)) from None
            raise CameraError("HTTP %s for %s" % (e.code, path)) from None
        except (urllib.error.URLError, OSError, ValueError) as e:
            # the reason can carry the URL; only the exception type and the path are reported
            raise CameraError("%s for %s" % (type(e).__name__, path)) from None


SNAPSHOT_PATH = "Streaming/channels/101/picture?videoResolutionWidth=1280&videoResolutionHeight=720"


def fetch_url(url):
    """Plain GET (Frigate latest.jpg). Returns bytes; raises CameraError without the URL in the message."""
    try:
        with urllib.request.urlopen(url, timeout=TIMEOUT) as r:
            return r.read()
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise CameraError("%s while fetching the frame" % type(e).__name__) from None
