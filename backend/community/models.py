from django.conf import settings
from django.db import models


class Post(models.Model):
    """A Reddit-style community discussion post created by a campus user."""

    CATEGORY_GENERAL = 'general'
    CATEGORY_ACADEMICS = 'academics'
    CATEGORY_COURSES = 'courses'
    CATEGORY_CAMPUS_LIFE = 'campus_life'
    CATEGORY_QUESTIONS = 'questions'
    CATEGORY_ANNOUNCEMENTS = 'announcements'

    CATEGORY_CHOICES = [
        (CATEGORY_GENERAL, 'General'),
        (CATEGORY_ACADEMICS, 'Academics'),
        (CATEGORY_COURSES, 'Courses & Faculty'),
        (CATEGORY_CAMPUS_LIFE, 'Campus Life'),
        (CATEGORY_QUESTIONS, 'Q&A / Advice'),
        (CATEGORY_ANNOUNCEMENTS, 'Announcements'),
    ]

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='community_posts',
    )
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True, default='')
    category = models.CharField(
        max_length=32,
        choices=CATEGORY_CHOICES,
        default=CATEGORY_GENERAL,
        db_index=True,
    )
    image = models.ImageField(upload_to='community/', null=True, blank=True)
    is_pinned = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_pinned', '-created_at']

    def __str__(self):
        return f'[{self.category}] {self.title[:50]}'


class PostVote(models.Model):
    """Per-user upvote (+1) or downvote (-1) on a community post."""

    UPVOTE = 1
    DOWNVOTE = -1
    VALUE_CHOICES = [
        (UPVOTE, 'Upvote'),
        (DOWNVOTE, 'Downvote'),
    ]

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='votes')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='community_votes',
    )
    value = models.SmallIntegerField(choices=VALUE_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['post', 'user'], name='unique_community_post_vote'),
        ]

    def __str__(self):
        return f'{self.user_id} -> {self.post_id} ({self.value})'


class Comment(models.Model):
    """Comment or reply on a community post."""

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='community_comments',
    )
    parent = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='replies',
    )
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f'Comment #{self.id} on Post #{self.post_id}'


class PollOption(models.Model):
    """An option belonging to a community post poll."""

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='poll_options')
    text = models.CharField(max_length=120)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return f'PollOption #{self.id}: {self.text}'


class PollVote(models.Model):
    """Per-user vote for a single option on a community post poll."""

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='poll_votes')
    option = models.ForeignKey(PollOption, on_delete=models.CASCADE, related_name='votes')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='community_poll_votes',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['post', 'user'], name='unique_community_poll_vote'),
        ]

    def __str__(self):
        return f'{self.user_id} -> Option #{self.option_id} (Post #{self.post_id})'
