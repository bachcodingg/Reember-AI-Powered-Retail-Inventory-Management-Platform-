import uuid
from django.db import models
from django.conf import settings
from inventory.models import InventorySession


class Video(models.Model):

    class Status(models.TextChoices):
        UPLOADED = "uploaded", "Uploaded"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    video_id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

 
# store

    uploader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="uploaded_videos"
    )

    s3_key = models.TextField()

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.UPLOADED
    )

    failure_reason = models.TextField(
        null=True,
        blank=True
    )

    # result
    analysis_result = models.JSONField(
        null=True,
        blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.video_id} - {self.status}"
    

class ProcessingJob(models.Model):
    """
    Tracks the status of video/image batch processing tasks.
    """
    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        ANALYZING = "analyzing", "Analyzing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    video = models.ForeignKey(Video, on_delete=models.CASCADE, related_name="processing_jobs", null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.QUEUED)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Job {self.id} - {self.status}"


class DetectionResult(models.Model):
    """
    Stores raw barcode detection results from computer vision processing.
    """
    job = models.ForeignKey(ProcessingJob, on_delete=models.CASCADE, related_name="detections", null=True, blank=True)
    detected_label = models.CharField(max_length=255)
    barcode_type = models.CharField(max_length=50, null=True, blank=True)
    confidence = models.FloatField(default=1.0)
    image_base64 = models.TextField(null=True, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Barcode: {self.detected_label} (Job: {self.job_id})"
    

# class InventorySession(models.Model):
#     """
#     Represents an inventory auditing session.
#     """
#     class Status(models.TextChoices):
#         DRAFT = "draft", "Draft"
#         CONFIRMED = "confirmed", "Confirmed"
#         CANCELLED = "cancelled", "Cancelled"

#     name = models.CharField(max_length=255, help_text="e.g., March 2026 Audit")
#     status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
#     job = models.ForeignKey(ProcessingJob, on_delete=models.SET_NULL, null=True, blank=True, related_name="inventory_sessions")
    
#     created_at = models.DateTimeField(auto_now_add=True)
#     updated_at = models.DateTimeField(auto_now=True)

#     def __str__(self):
#         return f"Session: {self.name} ({self.status})"


class InventoryItem(models.Model):
    """
    Represents a single line item within an inventory session.
    """
    session = models.ForeignKey(InventorySession, on_delete=models.CASCADE, related_name="items")
    sku_barcode = models.CharField(max_length=255)
    quantity = models.IntegerField(default=1)
    is_manual_override = models.BooleanField(default=False)
    note = models.TextField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.sku_barcode} - Qty: {self.quantity} (Session: {self.session_id})"