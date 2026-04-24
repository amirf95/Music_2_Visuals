"""Spotify Web API client — Authorization Code flow with token persistence."""

import base64
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Optional

TOKEN_FILE = Path.home() / ".easey-glyph-spotify.json"
SCOPES = "user-read-currently-playing user-read-playback-state"


def _load_dotenv():
    env_path = Path(__file__).resolve().parent.parent.parent.parent / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        os.environ.setdefault(key.strip(), val.strip())


_load_dotenv()

CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET", "")
REDIRECT_URI = os.getenv("SPOTIFY_REDIRECT_URI", "http://localhost:8420/api/spotify/callback")


class SpotifyClient:
    def __init__(self):
        self._access_token: Optional[str] = None
        self._refresh_token: Optional[str] = None
        self._token_expiry: float = 0.0
        self._load_tokens()

    # ── persistence ──────────────────────────────────────────────────

    def _load_tokens(self):
        if TOKEN_FILE.exists():
            try:
                data = json.loads(TOKEN_FILE.read_text())
                self._access_token = data.get("access_token")
                self._refresh_token = data.get("refresh_token")
                self._token_expiry = float(data.get("expiry", 0))
            except Exception:
                pass

    def _save_tokens(self):
        try:
            TOKEN_FILE.write_text(json.dumps({
                "access_token": self._access_token,
                "refresh_token": self._refresh_token,
                "expiry": self._token_expiry,
            }))
        except Exception:
            pass

    # ── OAuth ─────────────────────────────────────────────────────────

    def get_auth_url(self) -> str:
        params = {
            "client_id": CLIENT_ID,
            "response_type": "code",
            "redirect_uri": REDIRECT_URI,
            "scope": SCOPES,
            "show_dialog": "false",
        }
        return "https://accounts.spotify.com/authorize?" + urllib.parse.urlencode(params)

    def handle_callback(self, code: str) -> bool:
        data = urllib.parse.urlencode({
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": REDIRECT_URI,
        }).encode()
        return self._fetch_tokens(data)

    def _refresh_access_token(self) -> bool:
        if not self._refresh_token:
            return False
        data = urllib.parse.urlencode({
            "grant_type": "refresh_token",
            "refresh_token": self._refresh_token,
        }).encode()
        return self._fetch_tokens(data)

    def _fetch_tokens(self, body: bytes) -> bool:
        creds = base64.b64encode(f"{CLIENT_ID}:{CLIENT_SECRET}".encode()).decode()
        req = urllib.request.Request(
            "https://accounts.spotify.com/api/token",
            data=body,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Authorization": f"Basic {creds}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                payload = json.loads(resp.read())
            self._access_token = payload["access_token"]
            if "refresh_token" in payload:
                self._refresh_token = payload["refresh_token"]
            self._token_expiry = time.time() + payload.get("expires_in", 3600) - 60
            self._save_tokens()
            return True
        except Exception as e:
            print(f"Spotify token fetch error: {e}")
            return False

    # ── API ───────────────────────────────────────────────────────────

    @property
    def is_authenticated(self) -> bool:
        return bool(self._access_token or self._refresh_token)

    def _ensure_token(self) -> bool:
        if not self._access_token and not self._refresh_token:
            return False
        if time.time() >= self._token_expiry:
            return self._refresh_access_token()
        return bool(self._access_token)

    def get_current_track(self) -> Optional[dict]:
        """Return track info dict or None if nothing playing / not authed."""
        if not self._ensure_token():
            return None
        req = urllib.request.Request(
            "https://api.spotify.com/v1/me/player/currently-playing",
            headers={"Authorization": f"Bearer {self._access_token}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status == 204:
                    return None
                body = json.loads(resp.read())
        except urllib.error.HTTPError as e:
            if e.code == 401:
                if self._refresh_access_token():
                    return self.get_current_track()
            print(f"Spotify API error: {e.code}")
            return None
        except Exception as e:
            print(f"Spotify request error: {e}")
            return None

        if not body or body.get("currently_playing_type") != "track":
            return None

        item = body.get("item") or {}
        if not item:
            return None

        artists = ", ".join(a["name"] for a in item.get("artists", []))
        album = item.get("album") or {}
        images = album.get("images") or []
        art_url = images[0]["url"] if images else ""

        return {
            "track": item.get("name", ""),
            "artist": artists,
            "album": album.get("name", ""),
            "album_art": art_url,
            "is_playing": body.get("is_playing", False),
            "track_id": item.get("id", ""),
        }
