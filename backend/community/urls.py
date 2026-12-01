from django.urls import path

from .views import (
    CommentDetailView,
    PostCommentCreateView,
    PostDetailView,
    PostListCreateView,
    PostPinView,
    PostPollVoteView,
    PostVoteView,
)

urlpatterns = [
    path('posts/', PostListCreateView.as_view(), name='community-post-list'),
    path('posts/<int:post_id>/', PostDetailView.as_view(), name='community-post-detail'),
    path('posts/<int:post_id>/vote/', PostVoteView.as_view(), name='community-post-vote'),
    path('posts/<int:post_id>/poll-vote/', PostPollVoteView.as_view(), name='community-post-poll-vote'),
    path('posts/<int:post_id>/pin/', PostPinView.as_view(), name='community-post-pin'),
    path('posts/<int:post_id>/comments/', PostCommentCreateView.as_view(), name='community-comment-create'),
    path('comments/<int:comment_id>/', CommentDetailView.as_view(), name='community-comment-delete'),
]
