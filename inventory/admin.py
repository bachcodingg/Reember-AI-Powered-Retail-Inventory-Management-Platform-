from django.contrib import admin
from .models import (
    ReferenceImage,
    Location,
    Zone,
    Detection,
    InventorySession,
    StoreMembership,
)


def safe_register(model, admin_class):
    try:
        admin.site.unregister(model)
    except admin.sites.NotRegistered:
        pass
    admin.site.register(model, admin_class)


class ReferenceImageAdmin(admin.ModelAdmin):
    list_display = ("image_id", "product_id", "is_primary", "created_at")
    search_fields = ("image_id", "product_id", "image_path")
    list_filter = ("is_primary", "created_at")


class LocationAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "is_archived", "created_at")
    search_fields = ("name",)
    list_filter = ("is_archived", "created_at")


class ZoneAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "location", "is_archived", "created_at")
    search_fields = ("name", "location__name")
    list_filter = ("is_archived", "created_at")


class DetectionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "label",
        "matched_product_id",
        "confidence",
        "quantity",
        "is_removed",
        "created_at",
    )
    search_fields = ("label", "matched_product_id")
    list_filter = ("is_removed", "created_at")


class InventorySessionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "session_code",
        "name",
        "status",
        "location",
        "zone",
        "created_by",
        "distinct_products_count",
        "total_quantity",
        "total_inventory_value",
        "is_archived",
        "created_at",
        "updated_at",
    )
    search_fields = ("session_code", "name", "notes")
    list_filter = ("status", "is_archived", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at", "finalized_at")


class StoreMembershipAdmin(admin.ModelAdmin):
    list_display = (
        "email",
        "external_user_id",
        "store_id",
        "role",
        "is_active",
        "created_at",
        "updated_at",
    )
    search_fields = ("email", "external_user_id")
    list_filter = ("role", "is_active", "store_id", "created_at")
    ordering = ("email",)


safe_register(ReferenceImage, ReferenceImageAdmin)
safe_register(Location, LocationAdmin)
safe_register(Zone, ZoneAdmin)
safe_register(Detection, DetectionAdmin)
safe_register(InventorySession, InventorySessionAdmin)
safe_register(StoreMembership, StoreMembershipAdmin)