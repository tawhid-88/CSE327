from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAdminRole, IsAuthenticatedAndPasswordSet

from .models import Comment, PollOption, PollVote, Post, PostVote
from .serializers import (
    CommentCreateSerializer,
    PostWriteSerializer,
    parse_poll_options,
    serialize_author,
    serialize_comment_tree,
    serialize_poll,
    serialize_post,
)


def _annotated_posts_queryset(user):
    """Return Post queryset annotated with score, comment count, and the user's vote."""
    user_vote_subquery = PostVote.objects.filter(
        post=OuterRef('pk'),
        user=user,
    ).values('value')[:1]

    return (
        Post.objects.select_related('author')
        .prefetch_related('poll_options__votes')
        .annotate(
            total_score=Coalesce(Sum('votes__value'), 0),
            total_comments=Count('comments', distinct=True),
            current_user_vote=Coalesce(Subquery(user_vote_subquery), 0),
        )
    )


def _hot_rank(post, now):
    """Compute a Reddit-style hot ranking tuple (pinned first, then score/age decay)."""
    age_hours = max(0.0, (now - post.created_at).total_seconds() / 3600.0)
    score = post.total_score or 0
    hot_score = (score + 1.0) / ((age_hours + 2.0) ** 1.5)
    return (1 if post.is_pinned else 0, hot_score, post.created_at.timestamp())


class PostListCreateView(APIView):
    """List community posts (sorted/filtered) or create a new post."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        category = (request.query_params.get('category') or '').strip()
        sort = (request.query_params.get('sort') or 'hot').strip().lower()
        query = (request.query_params.get('q') or '').strip()

        queryset = _annotated_posts_queryset(request.user)

        valid_categories = {choice[0] for choice in Post.CATEGORY_CHOICES}
        if category and category != 'all' and category in valid_categories:
            queryset = queryset.filter(category=category)

        if query:
            queryset = queryset.filter(Q(title__icontains=query) | Q(body__icontains=query))

        if sort == 'new':
            posts = list(queryset.order_by('-is_pinned', '-created_at'))
        elif sort == 'top':
            posts = list(queryset.order_by('-is_pinned', '-total_score', '-created_at'))
        else:
            now = timezone.now()
            posts = sorted(queryset, key=lambda p: _hot_rank(p, now), reverse=True)

        serialized = [
            serialize_post(
                post,
                request.user,
                score=post.total_score,
                comment_count=post.total_comments,
                user_vote=post.current_user_vote,
            )
            for post in posts
        ]

        categories = [{'key': key, 'label': label} for key, label in Post.CATEGORY_CHOICES]
        return Response({'posts': serialized, 'categories': categories, 'total': len(serialized)})

    def post(self, request):
        serializer = PostWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({'error': _first_error(serializer.errors), 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

        raw_poll_options = (
            request.data.getlist('poll_options')
            if hasattr(request.data, 'getlist') and len(request.data.getlist('poll_options')) > 1
            else request.data.get('poll_options')
        )
        try:
            poll_options = parse_poll_options(raw_poll_options)
        except ValidationError as exc:
            message = exc.detail[0] if isinstance(exc.detail, list) else str(exc.detail)
            return Response({'error': str(message)}, status=status.HTTP_400_BAD_REQUEST)

        data = dict(serializer.validated_data)
        data.pop('remove_image', None)
        with transaction.atomic():
            post = Post.objects.create(author=request.user, **data)
            if poll_options:
                PollOption.objects.bulk_create([
                    PollOption(post=post, text=text, position=idx)
                    for idx, text in enumerate(poll_options)
                ])

        post = Post.objects.select_related('author').prefetch_related('poll_options__votes').get(pk=post.id)
        return Response(
            serialize_post(post, request.user, score=0, comment_count=0, user_vote=0),
            status=status.HTTP_201_CREATED,
        )


class PostDetailView(APIView):
    """Retrieve a single post with its comment tree, or edit/delete it."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, post_id):
        post = get_object_or_404(_annotated_posts_queryset(request.user), pk=post_id)
        comments = list(
            Comment.objects.filter(post=post).select_related('author').order_by('created_at', 'id')
        )
        return Response({
            'post': serialize_post(
                post,
                request.user,
                score=post.total_score,
                comment_count=post.total_comments,
                user_vote=post.current_user_vote,
            ),
            'comments': serialize_comment_tree(comments, request.user),
        })

    def patch(self, request, post_id):
        post = get_object_or_404(
            Post.objects.select_related('author').prefetch_related('poll_options__votes'),
            pk=post_id,
        )
        if post.author_id != request.user.id:
            return Response({'error': 'Only the post author can edit this post.'}, status=status.HTTP_403_FORBIDDEN)

        serializer = PostWriteSerializer(post, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response({'error': _first_error(serializer.errors), 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

        remove_image = serializer.validated_data.pop('remove_image', False)
        for field, value in serializer.validated_data.items():
            setattr(post, field, value)
        if remove_image and not serializer.validated_data.get('image'):
            if post.image:
                post.image.delete(save=False)
            post.image = None

        post.save()
        return Response(serialize_post(post, request.user))

    def delete(self, request, post_id):
        post = get_object_or_404(Post, pk=post_id)
        if post.author_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'You do not have permission to delete this post.'}, status=status.HTTP_403_FORBIDDEN)

        if post.image:
            post.image.delete(save=False)
        post.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PostVoteView(APIView):
    """Set, switch, or clear the current user's vote on a post."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def post(self, request, post_id):
        post = get_object_or_404(Post, pk=post_id)
        raw_value = request.data.get('value')
        try:
            value = int(raw_value)
        except (TypeError, ValueError):
            return Response({'error': 'Vote value must be 1, -1, or 0.'}, status=status.HTTP_400_BAD_REQUEST)

        if value not in (1, -1, 0):
            return Response({'error': 'Vote value must be 1, -1, or 0.'}, status=status.HTTP_400_BAD_REQUEST)

        if value == 0:
            PostVote.objects.filter(post=post, user=request.user).delete()
        else:
            PostVote.objects.update_or_create(
                post=post,
                user=request.user,
                defaults={'value': value},
            )

        score = post.votes.aggregate(total=Sum('value'))['total'] or 0
        return Response({'post_id': post.id, 'score': int(score), 'user_vote': value})


class PostPollVoteView(APIView):
    """Cast, switch, or clear the current user's vote on a post poll."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def post(self, request, post_id):
        post = get_object_or_404(Post, pk=post_id)
        if not post.poll_options.exists():
            return Response({'error': 'This post does not have a poll.'}, status=status.HTTP_400_BAD_REQUEST)

        raw_option_id = request.data.get('option_id')
        if raw_option_id is None or raw_option_id == '':
            PollVote.objects.filter(post=post, user=request.user).delete()
        else:
            try:
                option_id = int(raw_option_id)
            except (TypeError, ValueError):
                return Response({'error': 'Invalid poll option.'}, status=status.HTTP_400_BAD_REQUEST)

            option = get_object_or_404(PollOption, pk=option_id, post=post)
            PollVote.objects.update_or_create(
                post=post,
                user=request.user,
                defaults={'option': option},
            )

        refreshed = Post.objects.prefetch_related('poll_options__votes').get(pk=post.id)
        return Response({'post_id': post.id, 'poll': serialize_poll(refreshed, request.user)})


class PostPinView(APIView):
    """Toggle pinned state for a post (admins only)."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAdminRole]

    def post(self, request, post_id):
        post = get_object_or_404(Post, pk=post_id)
        if 'is_pinned' in request.data:
            post.is_pinned = bool(request.data.get('is_pinned'))
        else:
            post.is_pinned = not post.is_pinned
        post.save(update_fields=['is_pinned', 'updated_at'])
        return Response({'id': post.id, 'is_pinned': post.is_pinned})


class PostCommentCreateView(APIView):
    """Add a comment or reply to a post."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def post(self, request, post_id):
        post = get_object_or_404(Post, pk=post_id)
        serializer = CommentCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({'error': _first_error(serializer.errors), 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

        parent_id = serializer.validated_data.get('parent')
        parent_comment = None
        if parent_id is not None:
            parent_comment = get_object_or_404(Comment, pk=parent_id, post=post)

        comment = Comment.objects.create(
            post=post,
            author=request.user,
            parent=parent_comment,
            body=serializer.validated_data['body'],
        )
        return Response(
            {
                'id': comment.id,
                'post': comment.post_id,
                'parent': comment.parent_id,
                'body': comment.body,
                'created_at': comment.created_at.isoformat(),
                'author': serialize_author(request.user),
                'is_owner': True,
                'can_delete': True,
                'replies': [],
            },
            status=status.HTTP_201_CREATED,
        )


class CommentDetailView(APIView):
    """Delete a comment (author or admin)."""

    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def delete(self, request, comment_id):
        comment = get_object_or_404(Comment, pk=comment_id)
        if comment.author_id != request.user.id and not request.user.is_staff:
            return Response({'error': 'You do not have permission to delete this comment.'}, status=status.HTTP_403_FORBIDDEN)

        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _first_error(errors):
    """Extract a readable single error string from DRF serializer errors."""
    for field, messages in errors.items():
        if isinstance(messages, list) and messages:
            text = str(messages[0])
        else:
            text = str(messages)
        return text if field == 'non_field_errors' else f'{field}: {text}'
    return 'Invalid input.'
