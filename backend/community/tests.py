from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Comment, PollOption, Post

User = get_user_model()


class CommunityApiTests(TestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            username='student1',
            email='student1@northsouth.edu',
            password='Password123!',
            name='Student One',
            student_id='2211223344',
        )
        self.other_student = User.objects.create_user(
            username='student2',
            email='student2@northsouth.edu',
            password='Password123!',
            name='Student Two',
            student_id='2211223355',
        )
        self.no_id_student = User.objects.create_user(
            username='noiduser',
            email='noid@northsouth.edu',
            password='Password123!',
            name='No ID Student',
            student_id='',
        )
        self.admin = User.objects.create_user(
            username='admin1',
            email='admin1@northsouth.edu',
            password='Password123!',
            name='Campus Admin',
            is_staff=True,
        )
        self.client = APIClient()

    def test_requires_authentication_and_student_id(self):
        res = self.client.get('/api/community/posts/')
        self.assertEqual(res.status_code, 403)

        self.client.force_authenticate(user=self.no_id_student)
        res = self.client.get('/api/community/posts/')
        self.assertEqual(res.status_code, 403)

    def test_create_list_filter_and_sort_posts(self):
        self.client.force_authenticate(user=self.student)

        res1 = self.client.post(
            '/api/community/posts/',
            {'title': 'Best CSE327 resources?', 'body': 'Sharing notes', 'category': 'academics'},
            format='json',
        )
        self.assertEqual(res1.status_code, 201)
        self.assertEqual(res1.data['author']['username'], 'student1')

        res2 = self.client.post(
            '/api/community/posts/',
            {'title': 'Cafeteria coffee review', 'body': 'Surprisingly good', 'category': 'campus_life'},
            format='json',
        )
        self.assertEqual(res2.status_code, 201)

        filtered = self.client.get('/api/community/posts/?category=academics')
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(len(filtered.data['posts']), 1)
        self.assertEqual(filtered.data['posts'][0]['title'], 'Best CSE327 resources?')

        searched = self.client.get('/api/community/posts/?q=coffee')
        self.assertEqual(searched.status_code, 200)
        self.assertEqual(len(searched.data['posts']), 1)

    def test_voting_switches_and_clears_without_duplicates(self):
        post = Post.objects.create(author=self.other_student, title='Vote test', category='general')
        self.client.force_authenticate(user=self.student)

        up = self.client.post(f'/api/community/posts/{post.id}/vote/', {'value': 1}, format='json')
        self.assertEqual(up.status_code, 200)
        self.assertEqual(up.data['score'], 1)
        self.assertEqual(up.data['user_vote'], 1)

        down = self.client.post(f'/api/community/posts/{post.id}/vote/', {'value': -1}, format='json')
        self.assertEqual(down.status_code, 200)
        self.assertEqual(down.data['score'], -1)
        self.assertEqual(down.data['user_vote'], -1)

        clear = self.client.post(f'/api/community/posts/{post.id}/vote/', {'value': 0}, format='json')
        self.assertEqual(clear.status_code, 200)
        self.assertEqual(clear.data['score'], 0)
        self.assertEqual(clear.data['user_vote'], 0)

    def test_comments_and_nested_replies(self):
        post = Post.objects.create(author=self.student, title='Need study group', category='courses')
        self.client.force_authenticate(user=self.other_student)

        c1 = self.client.post(
            f'/api/community/posts/{post.id}/comments/',
            {'body': 'Count me in!'},
            format='json',
        )
        self.assertEqual(c1.status_code, 201)

        reply = self.client.post(
            f'/api/community/posts/{post.id}/comments/',
            {'body': 'Library 4th floor at 3pm?', 'parent': c1.data['id']},
            format='json',
        )
        self.assertEqual(reply.status_code, 201)

        detail = self.client.get(f'/api/community/posts/{post.id}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(len(detail.data['comments']), 1)
        self.assertEqual(len(detail.data['comments'][0]['replies']), 1)
        self.assertEqual(detail.data['comments'][0]['replies'][0]['body'], 'Library 4th floor at 3pm?')

    def test_permissions_for_edit_delete_and_pin(self):
        post = Post.objects.create(author=self.student, title='Original title', category='general')
        comment = Comment.objects.create(post=post, author=self.student, body='Original comment')

        # Another student cannot edit, delete, or pin
        self.client.force_authenticate(user=self.other_student)
        self.assertEqual(
            self.client.patch(f'/api/community/posts/{post.id}/', {'title': 'Hacked'}, format='json').status_code,
            403,
        )
        self.assertEqual(self.client.delete(f'/api/community/posts/{post.id}/').status_code, 403)
        self.assertEqual(self.client.post(f'/api/community/posts/{post.id}/pin/').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/community/comments/{comment.id}/').status_code, 403)

        # Admin can pin and delete
        self.client.force_authenticate(user=self.admin)
        pin_res = self.client.post(f'/api/community/posts/{post.id}/pin/')
        self.assertEqual(pin_res.status_code, 200)
        self.assertTrue(pin_res.data['is_pinned'])

        self.assertEqual(self.client.delete(f'/api/community/comments/{comment.id}/').status_code, 204)
        self.assertEqual(self.client.delete(f'/api/community/posts/{post.id}/').status_code, 204)

    def test_create_post_with_poll_and_vote_switching(self):
        self.client.force_authenticate(user=self.student)

        bad_poll = self.client.post(
            '/api/community/posts/',
            {'title': 'Single option poll', 'category': 'general', 'poll_options': ['Only one']},
            format='json',
        )
        self.assertEqual(bad_poll.status_code, 400)

        created = self.client.post(
            '/api/community/posts/',
            {
                'title': 'Best study time on campus?',
                'body': 'Vote below!',
                'category': 'academics',
                'poll_options': ['Morning (9 AM)', 'Afternoon (2 PM)', 'Evening (6 PM)'],
            },
            format='json',
        )
        self.assertEqual(created.status_code, 201)
        poll = created.data['poll']
        self.assertEqual(poll['total_votes'], 0)
        self.assertEqual(len(poll['options']), 3)

        post_id = created.data['id']
        opt1_id = poll['options'][0]['id']
        opt2_id = poll['options'][1]['id']

        # Student votes for option 1
        vote1 = self.client.post(
            f'/api/community/posts/{post_id}/poll-vote/',
            {'option_id': opt1_id},
            format='json',
        )
        self.assertEqual(vote1.status_code, 200)
        self.assertEqual(vote1.data['poll']['total_votes'], 1)
        self.assertEqual(vote1.data['poll']['user_option_id'], opt1_id)
        self.assertEqual(vote1.data['poll']['options'][0]['percentage'], 100)

        # Other student votes for option 2
        self.client.force_authenticate(user=self.other_student)
        vote2 = self.client.post(
            f'/api/community/posts/{post_id}/poll-vote/',
            {'option_id': opt2_id},
            format='json',
        )
        self.assertEqual(vote2.status_code, 200)
        self.assertEqual(vote2.data['poll']['total_votes'], 2)
        self.assertEqual(vote2.data['poll']['options'][0]['percentage'], 50)
        self.assertEqual(vote2.data['poll']['options'][1]['percentage'], 50)

        # Other student switches vote to option 1 -> no duplicate rows, 100% on option 1
        switch = self.client.post(
            f'/api/community/posts/{post_id}/poll-vote/',
            {'option_id': opt1_id},
            format='json',
        )
        self.assertEqual(switch.status_code, 200)
        self.assertEqual(switch.data['poll']['total_votes'], 2)
        self.assertEqual(switch.data['poll']['options'][0]['votes'], 2)
        self.assertEqual(switch.data['poll']['options'][1]['votes'], 0)
        self.assertEqual(PollOption.objects.filter(post_id=post_id).count(), 3)

        # Other student clears vote
        cleared = self.client.post(
            f'/api/community/posts/{post_id}/poll-vote/',
            {'option_id': None},
            format='json',
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.data['poll']['total_votes'], 1)
        self.assertIsNone(cleared.data['poll']['user_option_id'])
