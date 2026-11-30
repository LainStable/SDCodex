"""OIDC SSO (OpenID Connect), porting Dockhand's ``auth.ts`` OIDC section.

Flow (Authorization Code + PKCE):

1. ``build_authorization_url(config)`` — fetch the provider discovery document
   (cached 1h), mint ``state`` + ``nonce`` + PKCE challenge, store the verifier
   server-side (10 min TTL), and return the IdP authorization URL.
2. User signs in at the IdP and is redirected back to ``/auth/oidc/callback``.
3. ``handle_callback(code, state)`` — validate+consume state, exchange the code
   at the token endpoint with ``code_verifier``, verify the ID-token signature
   and required claims using provider JWKS, enrich profile fields from userinfo,
   map claims to a local user (get-or-create,
   linked to the provider), apply the admin claim, and hand back the user so the
   route can create a session.

Uses PyJWT for signature verification and ``requests`` for provider calls.
"""

import base64
import hashlib
import logging
import re
import secrets
import threading
import time
from urllib.parse import urlparse

import jwt
import requests
from jwt import PyJWKClient

from .models import OidcConfig, User
from . import db

logger = logging.getLogger(__name__)

DISCOVERY_TTL = 3600  # seconds
CALLBACK_TTL = 600  # state expiry (10 min)
STATE_STORE = {}  # state -> {config_id, code_verifier, nonce, redirect_url, expires_at}

_discovery_cache = {}
_jwks_clients = {}
_jwks_clients_lock = threading.Lock()

_SUPPORTED_ID_TOKEN_ALGORITHMS = {
    "RS256", "RS384", "RS512", "PS256", "PS384", "PS512",
    "ES256", "ES384", "ES512", "EdDSA",
}


# --------------------------------------------------------------------------- #
# Discovery
# --------------------------------------------------------------------------- #

def _well_known_urls(issuer: str) -> list:
    """Return candidate discovery URLs (canonical, then trailing-slash variant
    some providers require)."""
    issuer = (issuer or "").strip().rstrip("/")
    if not issuer:
        return []
    base = f"{issuer}/.well-known/openid-configuration"
    return [base, f"{issuer}/.well-known/openid-configuration/", f"{issuer}/.well-known/openid-configuration"]


def fetch_discovery(issuer: str):
    """Return the discovery document (dict), with a 1h in-process cache."""
    key = (issuer or "").strip()
    if not key:
        raise ValueError("issuer URL is required")
    cached = _discovery_cache.get(key)
    if cached and cached["expires_at"] > time.time():
        return cached["doc"]
    if not key.startswith("https://") and not key.startswith("http://"):
        raise ValueError("issuer URL must be http(s)")
    if key.startswith("http://"):
        from urllib.parse import urlparse

        host = (urlparse(key).hostname or "").lower()
        if host not in ("localhost", "127.0.0.1", "::1"):
            raise ValueError("issuer URL must use HTTPS (HTTP is only allowed for localhost testing)")
    last_err = None
    for url in _well_known_urls(issuer):
        try:
            resp = requests.get(url, timeout=10)
            if resp.ok:
                doc = resp.json()
                _discovery_cache[key] = {"doc": doc, "expires_at": time.time() + DISCOVERY_TTL}
                return doc
            last_err = f"{resp.status_code}"
        except requests.RequestException as exc:
            last_err = str(exc)
    raise ValueError(f"Failed to fetch OIDC discovery document for {issuer}: {last_err}")


# --------------------------------------------------------------------------- #
# PKCE / helpers
# --------------------------------------------------------------------------- #

def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate_pkce():
    verifier = _b64url(secrets.token_bytes(32))
    challenge = _b64url(hashlib.sha256(verifier.encode("ascii")).digest())
    return verifier, challenge


def _jwks_client(jwks_uri: str) -> PyJWKClient:
    """Reuse a bounded-time JWKS client per configured provider endpoint."""
    with _jwks_clients_lock:
        client = _jwks_clients.get(jwks_uri)
        if client is None:
            # Some identity providers (including Pocket ID behind certain
            # proxies) reject Python's default urllib user agent while
            # allowing the Go user agent. Keep the JWKS request identifiable
            # and compatible with those providers.
            client = PyJWKClient(
                jwks_uri,
                cache_jwk_set=True,
                lifespan=3600,
                timeout=5,
                headers={"User-Agent": "Go-http-client/1.1"},
            )
            _jwks_clients[jwks_uri] = client
        return client


def _verify_id_token(token: str, discovery: dict, config: OidcConfig, expected_nonce: str) -> dict:
    """Verify the provider signature and the required OIDC identity claims."""
    issuer = str(discovery.get("issuer") or "").rstrip("/")
    configured_issuer = str(config.issuer_url or "").rstrip("/")
    jwks_uri = str(discovery.get("jwks_uri") or "").strip()
    if not issuer or issuer != configured_issuer:
        raise ValueError("OIDC discovery issuer does not match the configured issuer")
    if not config.client_id:
        raise ValueError("OIDC client ID is not configured")
    jwks = urlparse(jwks_uri)
    loopback_http = jwks.scheme == "http" and (jwks.hostname or "").lower() in {
        "localhost", "127.0.0.1", "::1",
    }
    if (jwks.scheme != "https" and not loopback_http) or not jwks.hostname or jwks.username or jwks.password:
        raise ValueError("OIDC JWKS endpoint must use HTTPS")

    header = jwt.get_unverified_header(token)
    algorithm = header.get("alg")
    advertised = discovery.get("id_token_signing_alg_values_supported")
    allowed = _SUPPORTED_ID_TOKEN_ALGORITHMS
    if isinstance(advertised, list):
        allowed = allowed.intersection(str(value) for value in advertised)
    if not isinstance(algorithm, str) or algorithm not in allowed:
        raise ValueError("OIDC ID token uses an unsupported signing algorithm")

    signing_key = _jwks_client(jwks_uri).get_signing_key_from_jwt(token)
    claims = jwt.decode(
        token,
        signing_key.key,
        algorithms=[algorithm],
        audience=config.client_id,
        issuer=discovery["issuer"],
        leeway=60,
        options={"require": ["iss", "aud", "exp", "iat", "sub", "nonce"]},
    )
    if claims.get("nonce") != expected_nonce:
        raise ValueError("OIDC nonce does not match the login request")
    if float(claims["iat"]) > time.time() + 60:
        raise ValueError("OIDC ID token was issued in the future")
    if isinstance(claims.get("aud"), list) and len(claims["aud"]) > 1:
        if claims.get("azp") != config.client_id:
            raise ValueError("OIDC authorized party does not match the client")
    elif claims.get("azp") and claims["azp"] != config.client_id:
        raise ValueError("OIDC authorized party does not match the client")
    return claims


def test_oidc_config(config: OidcConfig) -> dict:
    try:
        doc = fetch_discovery(config.issuer_url)
        return {
            "success": True,
            "issuer": doc.get("issuer"),
            "endpoints": {
                "authorization": doc.get("authorization_endpoint"),
                "token": doc.get("token_endpoint"),
                "userinfo": doc.get("userinfo_endpoint"),
            },
        }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


# --------------------------------------------------------------------------- #
# State store
# --------------------------------------------------------------------------- #

def _prune_state():
    now = time.time()
    for k in [k for k, v in STATE_STORE.items() if v["expires_at"] < now]:
        STATE_STORE.pop(k, None)


def build_authorization_url(config: OidcConfig, redirect_url: str = "/"):
    """Return ``{"url": ..., "error"?: str}``. Stores PKCE verifier + nonce."""
    try:
        discovery = fetch_discovery(config.issuer_url)
        state = _b64url(secrets.token_bytes(32))
        nonce = _b64url(secrets.token_bytes(16))
        verifier, challenge = generate_pkce()
        _prune_state()
        # Public endpoint: cap the store so repeated hits cannot grow memory
        # without bound. Drop the oldest entries, keeping in-flight logins.
        if len(STATE_STORE) > 2000:
            for stale in sorted(STATE_STORE, key=lambda k: STATE_STORE[k]["expires_at"])[:1000]:
                STATE_STORE.pop(stale, None)
        STATE_STORE[state] = {
            "config_id": config.id,
            "code_verifier": verifier,
            "nonce": nonce,
            "redirect_url": redirect_url,
            "expires_at": time.time() + CALLBACK_TTL,
        }
        params = {
            "response_type": "code",
            "client_id": config.client_id,
            "redirect_uri": config.redirect_uri,
            "scope": config.scopes or "openid profile email",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        query = "&".join(f"{k}={_urlencode(v)}" for k, v in params.items())
        auth_endpoint = discovery.get("authorization_endpoint")
        if not auth_endpoint:
            return {"error": "Provider discovery has no authorization_endpoint"}
        return {"url": f"{auth_endpoint}?{query}"}
    except Exception as exc:
        logger.exception("Failed to build OIDC authorization URL")
        return {"error": str(exc)}


def _urlencode(value: str) -> str:
    from urllib.parse import quote
    return quote(str(value), safe="")


# --------------------------------------------------------------------------- #
# Callback
# --------------------------------------------------------------------------- #

def handle_callback(code: str, state: str):
    """Exchange code for tokens, resolve a local user, return a result dict."""
    _prune_state()
    state_data = STATE_STORE.pop(state, None)
    if not state_data:
        return {"success": False, "error": "Invalid or expired state"}
    if state_data["expires_at"] < time.time():
        return {"success": False, "error": "SSO session expired"}

    config = db.session.get(OidcConfig, state_data["config_id"])
    if not config or not config.enabled:
        return {"success": False, "error": "OIDC configuration not found or disabled"}

    try:
        discovery = fetch_discovery(config.issuer_url)

        token_resp = requests.post(
            discovery["token_endpoint"],
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": config.redirect_uri,
                "client_id": config.client_id,
                "client_secret": config.client_secret,
                "code_verifier": state_data["code_verifier"],
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=15,
        )
        if not token_resp.ok:
            return {"success": False, "error": f"Token exchange failed: {token_resp.text[:200]}"}
        tokens = token_resp.json()

        if not tokens.get("id_token"):
            return {"success": False, "error": "Provider did not return an ID token"}
        try:
            claims = _verify_id_token(tokens["id_token"], discovery, config, state_data["nonce"])
        except (jwt.PyJWTError, requests.RequestException, ValueError, KeyError) as exc:
            logger.warning("OIDC ID token validation failed for provider %s: %s", config.name, exc)
            return {"success": False, "error": "ID token validation failed"}

        # Enrich with userinfo when available.
        profile_claims = dict(claims)
        userinfo_ep = discovery.get("userinfo_endpoint")
        if userinfo_ep and tokens.get("access_token"):
            try:
                ui = requests.get(
                    userinfo_ep,
                    headers={"Authorization": f"Bearer {tokens['access_token']}"},
                    timeout=10,
                )
                if ui.ok:
                    userinfo = ui.json()
                    if not isinstance(userinfo, dict):
                        return {"success": False, "error": "Provider returned invalid UserInfo"}
                    if userinfo.get("sub") != claims.get("sub"):
                        return {"success": False, "error": "UserInfo subject does not match the ID token"}
                    # UserInfo may supply profile fields absent from the signed
                    # token, but never replaces signed identity/security claims.
                    for name, value in userinfo.items():
                        if name not in claims:
                            profile_claims[name] = value
            except requests.RequestException:
                pass

        username = profile_claims.get(config.username_claim) or profile_claims.get("preferred_username") or claims.get("sub")
        email = profile_claims.get(config.email_claim) or profile_claims.get("email")
        display_name = profile_claims.get(config.display_name_claim) or profile_claims.get("name")
        username = str(username or "").strip()[:128]
        if not username:
            return {"success": False, "error": "Username claim not found in token"}
        if any(ch in username for ch in "\r\n\x00"):
            return {"success": False, "error": "Username claim contains invalid characters"}

        should_be_admin = _claim_matches(claims, config.admin_claim, config.admin_value)

        provider = f"oidc:{config.name}"
        user = User.query.filter_by(username=username).first()
        if user is not None and user.auth_provider != provider:
            # Never let an IdP claim a username that belongs to a local (or
            # different-provider) account: that would hand over the account.
            return {
                "success": False,
                "error": "That username is already used by a different sign-in method",
            }
        if not user:
            user = User(
                username=username,
                email=(email or None),
                display_name=(display_name or None),
                password_hash="",
                auth_provider=provider,
                is_active=True,
                is_admin=bool(should_be_admin),
            )
            db.session.add(user)
        else:
            if email:
                user.email = email
            if display_name:
                user.display_name = display_name
            user.auth_provider = provider
            if should_be_admin:
                user.is_admin = True  # never strip admin (prevents lockouts)
        db.session.commit()

        if not user.is_active:
            return {"success": False, "error": "Account is disabled"}

        return {"success": True, "user": user, "redirect_url": state_data["redirect_url"]}
    except Exception as exc:
        logger.exception("[OIDC] callback error")
        return {"success": False, "error": str(exc)}


def _claim_matches(claims: dict, claim_name: str, expected: str) -> bool:
    if not claim_name or not expected:
        return False
    value = claims.get(claim_name)
    expected_values = [v.strip() for v in expected.split(",")]
    if isinstance(value, list):
        return any(str(v) in expected_values for v in value)
    return str(value) in expected_values if value is not None else False


# --------------------------------------------------------------------------- #
# Config helpers
# --------------------------------------------------------------------------- #

def enabled_configs():
    return OidcConfig.query.filter_by(enabled=True).order_by(OidcConfig.name).all()


def all_configs():
    return OidcConfig.query.order_by(OidcConfig.name).all()
