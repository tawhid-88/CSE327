"""Community tool dates must use campus time (Asia/Dhaka), not UTC."""
import datetime

import pytest
from django.contrib.auth import get_user_model

from ai_guidance.community_tools import run_community_tool
from community.models import Comment, Post

# 19:30 UTC on 10 Dec is 01:30 on 11 Dec in Dhaka
EVENING_UTC = datetime.datetime(2026, 12, 10, 19, 30, tzinfo=datetime.timezone.utc)
COMMENT_UTC = datetime.datetime(2026, 12, 10, 19, 45, tzinfo=datetime.timezone.utc)


def collect_dates(node, found):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "date" and isinstance(value, str):
                found.append(value)
            else:
                collect_dates(value, found)
    elif isinstance(node, list):
        for item in node:
            collect_dates(item, found)
    return found


@pytest.fixture
def post_and_user(db):
    user = get_user_model().objects.create_user(username="cd-user", password="x12345678", student_id="20269999")
    category = Post._meta.get_field("category").choices[0][0]
    post = Post.objects.create(author=user, title="cdtest evening post", body="Posted late in the evening UTC.", category=category)
    comment = Comment.objects.create(post=post, author=user, body="cdtest a comment")
    Post.objects.filter(pk=post.pk).update(created_at=EVENING_UTC)
    Comment.objects.filter(pk=comment.pk).update(created_at=COMMENT_UTC)
    return user, post


def test_search_shows_the_campus_date_not_the_utc_date(post_and_user):
    user, post = post_and_user
    result = run_community_tool(user, "searchCommunityPosts", {"keyword": "cdtest"})
    dates = collect_dates(result, [])
    assert dates, result
    assert "2026-12-11" in dates
    assert "2026-12-10" not in dates


def test_reading_a_post_shows_campus_dates_for_the_post_and_its_comment(post_and_user):
    user, post = post_and_user
    result = run_community_tool(user, "readCommunityPost", {"post_id": post.id})
    dates = collect_dates(result, [])
    assert dates.count("2026-12-11") >= 2, result
    assert "2026-12-10" not in dates
