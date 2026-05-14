from rest_framework.decorators import api_view
from rest_framework.response import Response

from inventory.models import StoreMembership
from .auth_utils import AuthError, MembershipError, get_current_membership


ALLOWED_ASSIGNABLE_ROLES = {
    StoreMembership.ROLE_ADMIN,
    StoreMembership.ROLE_MANAGER,
    StoreMembership.ROLE_STAFF,
}


def serialize_membership(membership):
    return {
        "id": membership.id,
        "email": membership.email,
        "external_user_id": membership.external_user_id,
        "store_id": membership.store_id,
        "role": membership.role,
        "is_active": membership.is_active,
        "created_at": membership.created_at.isoformat() if membership.created_at else None,
        "updated_at": membership.updated_at.isoformat() if membership.updated_at else None,
    }


def get_request_membership_or_response(request):
    try:
        membership = get_current_membership(request)
        return membership, None
    except AuthError as e:
        return None, Response({"error": str(e)}, status=401)
    except MembershipError as e:
        return None, Response({"error": str(e)}, status=403)
    except Exception as e:
        return None, Response({"error": "Failed to resolve membership", "details": str(e)}, status=500)


def require_admin_or_response(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return None, error_response

    if membership.role != StoreMembership.ROLE_ADMIN:
        return None, Response({"error": "Admin role required"}, status=403)

    return membership, None


@api_view(["GET"])
def current_membership_view(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    return Response({
        "role": membership.role,
        "membership": serialize_membership(membership),
        "source": "backend",
    })


@api_view(["GET"])
def memberships_list_view(request):
    current_membership, error_response = require_admin_or_response(request)
    if error_response:
        return error_response

    memberships = StoreMembership.objects.filter(
        store_id=current_membership.store_id
    ).order_by("email")

    return Response({
        "results": [serialize_membership(m) for m in memberships],
        "count": memberships.count(),
    })


@api_view(["PATCH"])
def membership_update_view(request, membership_id):
    current_membership, error_response = require_admin_or_response(request)
    if error_response:
        return error_response

    try:
        target = StoreMembership.objects.get(
            id=membership_id,
            store_id=current_membership.store_id,
        )
    except StoreMembership.DoesNotExist:
        return Response({"error": "Membership not found"}, status=404)

    data = request.data or {}

    next_role = data.get("role", target.role)
    next_active = data.get("is_active", target.is_active)

    if next_role not in ALLOWED_ASSIGNABLE_ROLES:
        return Response({"error": "Invalid role"}, status=400)

    if isinstance(next_active, str):
        next_active = next_active.strip().lower() in {"true", "1", "yes"}

    target.role = next_role
    target.is_active = bool(next_active)
    target.save(update_fields=["role", "is_active", "updated_at"])

    return Response({
        "message": "Membership updated",
        "membership": serialize_membership(target),
    })