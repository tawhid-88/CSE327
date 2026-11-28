from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """The one user table for all CampusConnect apps."""

    email = models.EmailField(unique=True, null=True, blank=True)
    name = models.CharField(max_length=200, blank=True)
    picture = models.URLField(max_length=500, blank=True)
    pending_username = models.CharField(max_length=150, blank=True, default='')
    picture_data = models.BinaryField(blank=True, default=b'')  # the uploaded profile picture (small JPEG), empty = none
    picture_updated = models.DateTimeField(null=True, blank=True)  # when the uploaded picture last changed
    student_id = models.CharField(max_length=50, blank=True, default='', verbose_name="Student/Employee ID", help_text="Student or Employee ID")

    def save(self, *args, **kwargs):
        # emails are always stored lowercase so "A@x.com" and "a@x.com" are the same
        if self.email:
            self.email = self.email.strip().lower()
        else:
            self.email = None
        # usernames are always stored lowercase too
        if self.username:
            self.username = self.username.strip().lower()
        super().save(*args, **kwargs)