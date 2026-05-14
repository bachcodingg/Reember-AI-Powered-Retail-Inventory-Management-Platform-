from django.db import models
from django.db.models import Q
import uuid
from django.conf import settings
from decimal import Decimal

class ReferenceImage(models.Model):
    image_id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product_id = models.IntegerField()
    image_path = models.CharField(max_length=500)
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.UUIDField(null=True, blank=True)

    class Meta:
        db_table = "reference_images"
        ordering = ["-is_primary", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["product_id"],
                condition=Q(is_primary=True),
                name="unique_primary_image_per_product",
            )
        ]

    def __str__(self):
        return f"{self.image_id} -> product {self.product_id}"


class Location(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Zone(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    location = models.ForeignKey(Location, related_name="zones", on_delete=models.CASCADE)
    name = models.CharField(max_length=255)
    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["location", "name"],
                name="unique_zone_per_location",
            )
        ]

    def __str__(self):
        return f"{self.location.name} - {self.name}"


# Teammate's Detection model
class Detection(models.Model):
    label = models.CharField(max_length=100)
    matched_product_id = models.IntegerField(null=True, blank=True)
    confidence = models.FloatField()
    quantity = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    is_removed = models.BooleanField(default=False)

    def __str__(self):
        return self.label

class InventorySession(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        FINALIZED = "finalized", "Finalized"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    session_code = models.CharField(max_length=40, unique=True, db_index=True)
    name = models.CharField(max_length=255)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )

    location = models.ForeignKey(
        Location,
        related_name="inventory_sessions",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    zone = models.ForeignKey(
        Zone,
        related_name="inventory_sessions",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="inventory_sessions",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    source_video_id = models.UUIDField(null=True, blank=True)

    started_at = models.DateTimeField(null=True, blank=True)
    finalized_at = models.DateTimeField(null=True, blank=True)

    notes = models.TextField(blank=True, default="")

    distinct_products_count = models.PositiveIntegerField(default=0)
    total_quantity = models.PositiveIntegerField(default=0)
    total_inventory_value = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    snapshot_meta = models.JSONField(default=dict, blank=True)

    is_archived = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "inventory_sessions"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.session_code} - {self.name}"

    def finalize(self):
        from django.utils import timezone
        self.status = self.Status.FINALIZED
        self.finalized_at = timezone.now()
        self.save(update_fields=["status", "finalized_at", "updated_at"])

    def archive(self):
        self.status = self.Status.ARCHIVED
        self.is_archived = True
        self.save(update_fields=["status", "is_archived", "updated_at"])

class StoreMembership(models.Model):
    ROLE_ADMIN = "admin"
    ROLE_MANAGER = "manager"
    ROLE_STAFF = "staff"
    ROLE_VIEWER = "viewer"

    ROLE_CHOICES = [
        (ROLE_ADMIN, "Admin"),
        (ROLE_MANAGER, "Manager"),
        (ROLE_STAFF, "Staff"),
        (ROLE_VIEWER, "Viewer"),
    ]

    external_user_id = models.CharField(max_length=255, unique=True)
    email = models.EmailField()
    store_id = models.IntegerField(db_index=True)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_STAFF)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["email"]
        indexes = [
            models.Index(fields=["store_id", "role"]),
            models.Index(fields=["email"]),
        ]

    def __str__(self):
        return f"{self.email} ({self.store_id}) - {self.role}"