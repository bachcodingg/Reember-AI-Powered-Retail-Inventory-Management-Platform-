from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from django.conf import settings
from django.contrib.auth import get_user_model
from .models import UserProfile
from django.core.cache import cache
import requests


class ExternalBearerAuthentication(BaseAuthentication):
    def get_token_from_request(self, request):
        """
        Extract token from Authorization header OR cookies
        Priority: Header > Cookie
        """
        auth_header = request.headers.get("Authorization")
        if auth_header:
            try:
                prefix, token = auth_header.split()
            except ValueError:
                raise AuthenticationFailed("Invalid Authorization header format")

            if prefix.lower() != "bearer":
                return None

            return token

        token = request.COOKIES.get("auth_token")
        if token:
            return token

        return None

    def authenticate(self, request):
        token = self.get_token_from_request(request)

        if not token:
            return None

        cache_key = f"auth:{token}"
        cached_user = cache.get(cache_key)
        if cached_user:
            return (cached_user, token)

        base_url = (
            getattr(settings, "AUTH_BACKEND_URL", None)
            or getattr(settings, "BACKEND_BASE_URL", None)
            or ""
        ).rstrip("/")

        if not base_url:
            raise AuthenticationFailed("Auth service unavailable")

        url = f"{base_url}/api/auth/me"

        try:
            response = requests.get(
                url,
                headers={"Authorization": f"Bearer {token}"},
                timeout=5,
            )
        except requests.RequestException:
            raise AuthenticationFailed("Auth service unavailable")

        if response.status_code != 200:
            raise AuthenticationFailed("Invalid or expired token")

        try:
            data = response.json()
        except ValueError:
            raise AuthenticationFailed("Invalid response from auth service")

        if not data.get("authenticated"):
            raise AuthenticationFailed("Invalid token")

        user_data = data.get("user")
        if not user_data:
            raise AuthenticationFailed("Invalid response from auth service")

        User = get_user_model()

        external_id = user_data["sub"]
        username = user_data.get("username") or external_id
        email = user_data.get("email", "")

        user, _ = User.objects.get_or_create(
            username=username,
            defaults={"email": email},
        )

        updated = False
        if email and user.email != email:
            user.email = email
            updated = True
        if updated:
            user.save(update_fields=["email"])

        profile, _ = UserProfile.objects.get_or_create(
            user=user,
            defaults={"external_id": external_id},
        )

        if profile.external_id != external_id:
            profile.external_id = external_id
            profile.save(update_fields=["external_id"])

        user.scopes = user_data.get("scopes", [])

        # Cache for 12 minutes (720 seconds) to bridge the gap before frontend refresh at 10 minutes
        cache.set(cache_key, user, timeout=720)

        return (user, token)