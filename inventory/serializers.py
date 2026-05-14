import requests
from django.conf import settings
from .models import ReferenceImage, Detection
from rest_framework import serializers
from .models import Location, Zone, InventorySession


class ZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = Zone
        fields = ["id", "location", "name", "is_archived", "created_at"]


class LocationSerializer(serializers.ModelSerializer):
    zones = ZoneSerializer(many=True, read_only=True)

    class Meta:
        model = Location
        fields = ["id", "name", "is_archived", "created_at", "zones"]


class InventorySessionSerializer(serializers.ModelSerializer):
    location_name = serializers.CharField(source="location.name", read_only=True)
    zone_name = serializers.CharField(source="zone.name", read_only=True)
    created_by_username = serializers.CharField(source="created_by.username", read_only=True)

    class Meta:
        model = InventorySession
        fields = [
            "id",
            "session_code",
            "name",
            "status",
            "location",
            "location_name",
            "zone",
            "zone_name",
            "created_by",
            "created_by_username",
            "source_video_id",
            "started_at",
            "finalized_at",
            "notes",
            "distinct_products_count",
            "total_quantity",
            "total_inventory_value",
            "snapshot_meta",
            "is_archived",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "finalized_at",
            "created_at",
            "updated_at",
            "created_by",
            "location_name",
            "zone_name",
            "created_by_username",
        ]


class ReferenceImageSerializer(serializers.ModelSerializer):
    fetch_url = serializers.SerializerMethodField()

    class Meta:
        model = ReferenceImage
        fields = [
            "image_id",
            "product_id",
            "image_path",
            "is_primary",
            "created_at",
            "created_by",
            "fetch_url",
        ]
        read_only_fields = ["image_id", "created_at", "fetch_url"]

    def get_fetch_url(self, obj):
        if not obj.image_path:
            return None
        base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
        if not base:
            return None
        try:
            resp = requests.get(
                f"{base}/api/media/images/fetch-url",
                params={"path": obj.image_path},
                timeout=5,
            )
            if resp.status_code == 200:
                return resp.json().get("fetch_url")
        except Exception:
            pass
        return f"{base}/api/media/images/fetch-url?path={obj.image_path}"


class ZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = Zone
        fields = ["id", "location", "name", "is_archived", "created_at"]


class LocationSerializer(serializers.ModelSerializer):
    zones = ZoneSerializer(many=True, read_only=True)

    class Meta:
        model = Location
        fields = ["id", "name", "is_archived", "created_at", "zones"]


# Teammate's DetectionSerializer
class DetectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Detection
        fields = "__all__"