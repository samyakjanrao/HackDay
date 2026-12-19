"""Supabase JWT authentication dependency for FOR06 ForensicQuery."""

import logging
import os
from functools import lru_cache
from typing import Dict, Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient, PyJWKClientError

logger = logging.getLogger(__name__)

_bearer_scheme = HTTPBearer(auto_error=False)
_ASYMMETRIC_ALGORITHMS = ["ES256", "RS256"]


def _get_supabase_url() -> str:
    """Read and validate SUPABASE_URL lazily at request time."""
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    if not url or "YOUR_PROJECT_REF" in url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_URL is not configured on the server.",
        )
    return url


@lru_cache(maxsize=1)
def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    """Return a cached PyJWKClient bound to Supabase's JWKS endpoint."""
    jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=300)


def _use_legacy_hs256() -> bool:
    return os.getenv("SUPABASE_USE_LEGACY_HS256", "false").strip().lower() == "true"


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> Dict[str, str]:
    """Verify a Supabase Bearer JWT and return {'user_id': sub, 'email': email}."""
    if (
        credentials is None
        or (credentials.scheme or "").lower() != "bearer"
        or not (credentials.credentials or "").strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials.strip()
    supabase_url = _get_supabase_url()
    issuer = f"{supabase_url}/auth/v1"

    try:
        if _use_legacy_hs256():
            legacy_secret = os.getenv("SUPABASE_JWT_SECRET", "").strip()
            if not legacy_secret:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="SUPABASE_JWT_SECRET is not configured for legacy HS256 verification.",
                )
            payload = jwt.decode(
                token,
                legacy_secret,
                algorithms=["HS256"],
                audience="authenticated",
                issuer=issuer,
                options={"require": ["exp", "sub"]},
            )
        else:
            jwks_client = _get_jwks_client(supabase_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=_ASYMMETRIC_ALGORITHMS,
                audience="authenticated",
                issuer=issuer,
                options={"require": ["exp", "sub"]},
            )
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except (PyJWKClientError, jwt.PyJWTError) as exc:
        logger.warning("JWT verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user_id = str(payload.get("sub") or "").strip()
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing subject claim.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return {
        "user_id": user_id,
        "email": str(payload.get("email") or ""),
    }
