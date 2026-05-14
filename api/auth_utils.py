from django.contrib.auth.models import AnonymousUser
from inventory.models import StoreMembership
from .models import UserProfile


class AuthError(Exception):
    pass


class MembershipError(Exception):
    pass


def get_authenticated_identity(request):
    user = getattr(request, "user", None)

    if not user or isinstance(user, AnonymousUser) or not user.is_authenticated:
        raise AuthError("Authentication required")

    try:
        profile = UserProfile.objects.get(user=user)
    except UserProfile.DoesNotExist as exc:
        raise AuthError("Authenticated user is missing linked external profile") from exc

    external_user_id = profile.external_id
    email = getattr(user, "email", None)

    if not external_user_id:
        raise AuthError("Authenticated user is missing external user id")

    return {
        "external_user_id": external_user_id,
        "email": email,
        "user": user,
    }


def get_current_membership(request):
    identity = get_authenticated_identity(request)
    external_user_id = identity["external_user_id"]

    membership = (
        StoreMembership.objects.filter(
            external_user_id=external_user_id,
            is_active=True,
        )
        .order_by("id")
        .first()
    )

    if not membership:
        raise MembershipError("No active store membership found for this user")

    return membership