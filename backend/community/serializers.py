import json

from django.db.models import Sum
from rest_framework import serializers

from accounts.profile_picture import profilePictureAddress

from .models import Comment, Post, PostVote

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_POLL_OPTIONS = 6
MAX_POLL_OPTION_LENGTH = 120
ALLOWED_IMAGE_CONTENT_TYPES = {
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
}


def serialize_author(user):
    """Return safe public author fields for a community post or comment."""
    return {
        'id': user.id,
        'username': user.username,
        'name': user.name or user.username,
        'picture': profilePictureAddress(user),
        'is_admin': bool(user.is_staff),
    }


def serialize_poll(post, current_user):
    """Serialize poll options, vote counts, and current user's vote, or None if no poll."""
    options = list(post.poll_options.all())
    if not options:
        return None

    option_rows = []
    total_votes = 0
    user_option_id = None

    for option in options:
        votes = list(option.votes.all())
        count = len(votes)
        total_votes += count
        if any(vote.user_id == current_user.id for vote in votes):
            user_option_id = option.id
        option_rows.append({
            'id': option.id,
            'text': option.text,
            'votes': count,
        })

    for row in option_rows:
        row['percentage'] = round((row['votes'] / total_votes) * 100) if total_votes > 0 else 0

    return {
        'total_votes': total_votes,
        'user_option_id': user_option_id,
        'options': option_rows,
    }


def serialize_post(post, current_user, score=None, comment_count=None, user_vote=None):
    """Serialize a Post instance with computed score, comment count, poll, and permissions."""
    if score is None:
        score = post.votes.aggregate(total=Sum('value'))['total'] or 0
    if comment_count is None:
        comment_count = post.comments.count()
    if user_vote is None:
        vote_obj = post.votes.filter(user=current_user).only('value').first()
        user_vote = vote_obj.value if vote_obj else 0

    is_owner = post.author_id == current_user.id
    image_url = post.image.url if post.image else None

    return {
        'id': post.id,
        'title': post.title,
        'body': post.body,
        'category': post.category,
        'category_label': post.get_category_display(),
        'image': image_url,
        'is_pinned': post.is_pinned,
        'created_at': post.created_at.isoformat(),
        'updated_at': post.updated_at.isoformat(),
        'author': serialize_author(post.author),
        'score': int(score or 0),
        'comment_count': int(comment_count or 0),
        'user_vote': int(user_vote or 0),
        'poll': serialize_poll(post, current_user),
        'is_owner': is_owner,
        'can_edit': is_owner,
        'can_delete': is_owner or bool(current_user.is_staff),
    }


def serialize_comment_tree(comments, current_user):
    """Build a nested comment list from a flat, pre-fetched queryset."""
    nodes = {}
    roots = []

    for comment in comments:
        is_owner = comment.author_id == current_user.id
        nodes[comment.id] = {
            'id': comment.id,
            'post': comment.post_id,
            'parent': comment.parent_id,
            'body': comment.body,
            'created_at': comment.created_at.isoformat(),
            'author': serialize_author(comment.author),
            'is_owner': is_owner,
            'can_delete': is_owner or bool(current_user.is_staff),
            'replies': [],
        }

    for comment in comments:
        node = nodes[comment.id]
        if comment.parent_id and comment.parent_id in nodes:
            nodes[comment.parent_id]['replies'].append(node)
        else:
            roots.append(node)

    return roots


class PostWriteSerializer(serializers.ModelSerializer):
    """Validate incoming data for creating or updating a community post."""

    remove_image = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model = Post
        fields = ('title', 'body', 'category', 'image', 'remove_image')

    def validate_title(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('Post title is required.')
        return cleaned

    def validate_body(self, value):
        return (value or '').strip()

    def validate_image(self, value):
        if not value:
            return value
        if value.size > MAX_IMAGE_BYTES:
            raise serializers.ValidationError('Image must be 5 MB or smaller.')
        content_type = getattr(value, 'content_type', '')
        if content_type and content_type.lower() not in ALLOWED_IMAGE_CONTENT_TYPES:
            raise serializers.ValidationError('Only JPEG, PNG, WEBP, or GIF images are allowed.')
        return value


def parse_poll_options(raw_value):
    """Parse and validate poll option strings from JSON or FormData."""
    if raw_value in (None, '', []):
        return []

    items = raw_value
    if isinstance(raw_value, str):
        try:
            items = json.loads(raw_value)
        except json.JSONDecodeError as exc:
            raise serializers.ValidationError('Poll options must be valid JSON.') from exc

    if not isinstance(items, list):
        raise serializers.ValidationError('Poll options must be a list of strings.')

    cleaned = [str(item).strip() for item in items if str(item).strip()]
    if not cleaned:
        return []
    if len(cleaned) < 2:
        raise serializers.ValidationError('A poll must have at least 2 options.')
    if len(cleaned) > MAX_POLL_OPTIONS:
        raise serializers.ValidationError(f'A poll can have at most {MAX_POLL_OPTIONS} options.')
    for option_text in cleaned:
        if len(option_text) > MAX_POLL_OPTION_LENGTH:
            raise serializers.ValidationError(
                f'Each poll option must be {MAX_POLL_OPTION_LENGTH} characters or fewer.'
            )
    return cleaned


class CommentCreateSerializer(serializers.Serializer):
    """Validate incoming data for creating a comment or reply."""

    body = serializers.CharField(max_length=4000)
    parent = serializers.IntegerField(required=False, allow_null=True)

    def validate_body(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('Comment cannot be empty.')
        return cleaned
