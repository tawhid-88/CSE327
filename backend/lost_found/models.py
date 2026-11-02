import os
from django.db import models
from PIL import Image
import imagehash

class Item(models.Model):
    ITEM_TYPES = [
        ('LOST', 'Lost Item'),
        ('FOUND', 'Found Item'),
    ]

    STATUS_CHOICES = [
        ('OPEN', 'Open'),
        ('CLAIM_PENDING', 'Claim Pending'),
        ('RESOLVED', 'Resolved/Claimed'),
    ]

    CATEGORY_CHOICES = [
        ('WALLET', 'Wallet & Purse'),
        ('ID_CARD', 'ID & Cards'),
        ('ELECTRONICS', 'Electronics & Accessories'),
        ('BOTTLE', 'Water Bottles & Mugs'),
        ('BAG', 'Bags & Backpacks'),
        ('KEYS', 'Keys'),
        ('BOOKS', 'Books & Documents'),
        ('CLOTHING', 'Clothing & Accessories'),
        ('OTHER', 'Other Items'),
    ]

    item_type = models.CharField(max_length=10, choices=ITEM_TYPES, default='LOST')
    title = models.CharField(max_length=150)
    category = models.CharField(max_length=30, choices=CATEGORY_CHOICES, default='OTHER')
    description = models.TextField(blank=True)
    color = models.CharField(max_length=50, blank=True, null=True)
    location = models.CharField(max_length=120)
    date_lost_or_found = models.DateField()
    
    photo = models.ImageField(upload_to='lost_found_photos/', blank=True, null=True)
    image_hash = models.CharField(max_length=64, blank=True, null=True, db_index=True)

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='OPEN')
    
    reported_by_name = models.CharField(max_length=100, default='Student')
    reported_by_email = models.EmailField(blank=True, null=True)
    reported_by_id = models.CharField(max_length=20, blank=True, null=True)

    # Verification question for claims (e.g. "What card is in the front pocket?")
    secret_verification_question = models.CharField(
        max_length=255, 
        blank=True, 
        null=True,
        help_text="Verification question asked to the claimant before claiming."
    )
    secret_verification_answer = models.CharField(
        max_length=255, 
        blank=True, 
        null=True,
        help_text="Expected answer, verified by Security/System."
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"[{self.item_type}] {self.title} ({self.location})"

    def save(self, *args, **kwargs):
        # Calculate perceptual hash for photo if uploaded
        is_new_photo = False
        if self.pk:
            old_item = Item.objects.filter(pk=self.pk).first()
            if old_item and old_item.photo != self.photo:
                is_new_photo = True
        else:
            if self.photo:
                is_new_photo = True

        super().save(*args, **kwargs)

        if (is_new_photo or not self.image_hash) and self.photo:
            try:
                img = Image.open(self.photo.path)
                hash_val = str(imagehash.average_hash(img))
                if hash_val != self.image_hash:
                    Item.objects.filter(pk=self.pk).update(image_hash=hash_val)
                    self.image_hash = hash_val
            except Exception as e:
                print(f"Error computing image hash: {e}")

        # If a photo is attached and description is empty, auto-generate description using Gemini Vision
        if self.photo and (not self.description or self.description.strip() == ''):
            try:
                from .gemini_vision import generate_description_from_image
                gemini_res = generate_description_from_image(self.photo.path)
                if gemini_res and gemini_res.get('description'):
                    update_data = {'description': gemini_res['description']}
                    self.description = gemini_res['description']
                    if not self.color and gemini_res.get('color'):
                        update_data['color'] = gemini_res['color']
                        self.color = gemini_res['color']
                    Item.objects.filter(pk=self.pk).update(**update_data)
            except Exception as e:
                print(f"[Item.save] Auto Gemini Vision description error: {e}")


class Claim(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Pending Verification'),
        ('APPROVED', 'Approved & Handed Over'),
        ('REJECTED', 'Rejected'),
    ]

    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name='claims')
    matched_item = models.ForeignKey(Item, on_delete=models.SET_NULL, null=True, blank=True, related_name='matched_claims')
    
    claimant_name = models.CharField(max_length=100)
    claimant_email = models.EmailField()
    claimant_id = models.CharField(max_length=20, blank=True, null=True)
    
    submitted_answer = models.TextField(help_text="Claimant's answer to the verification question")
    match_score = models.IntegerField(default=0, help_text="AI match score percentage (0-100)")
    
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    admin_notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Claim for {self.item.title} by {self.claimant_name} ({self.status})"
