import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Compass, MessageSquareText, Search, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { useAuth } from '../../accounts'
import { AppShell } from '../../shell'
import '../community.css'
import {
  createPost,
  deletePost,
  fetchPosts,
  togglePinPost,
  updatePost,
  votePoll,
  votePost,
} from '../communityApi'
import CreatePostModal from '../components/CreatePostModal'
import FeedToolbar from '../components/FeedToolbar'
import PostCard from '../components/PostCard'
import PostDetailModal from '../components/PostDetailModal'

export default function CommunityPage() {
  const { user } = useAuth()
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [sort, setSort] = useState('hot')
  const [category, setCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [editingPost, setEditingPost] = useState(null)
  const [selectedPost, setSelectedPost] = useState(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery)
    }, 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    let ignore = false
    fetchPosts({ sort, category, q: debouncedQuery })
      .then((data) => {
        if (ignore) return
        setPosts(data.posts || [])
        setError('')
      })
      .catch((err) => {
        if (!ignore) setError(err.message || 'Could not load community feed.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [sort, category, debouncedQuery])

  const handleSortChange = (nextSort) => {
    setLoading(true)
    setSort(nextSort)
  }

  const handleCategoryChange = (nextCategory) => {
    setLoading(true)
    setCategory(nextCategory)
  }

  const handleCreateOrEdit = async (payload) => {
    if (editingPost) {
      const updated = await updatePost(editingPost.id, payload)
      setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      if (selectedPost?.id === updated.id) {
        setSelectedPost(updated)
      }
      setEditingPost(null)
      return
    }

    const created = await createPost(payload)
    setPosts((prev) => {
      if (category !== 'all' && created.category !== category) {
        return prev
      }
      const pinned = prev.filter((item) => item.is_pinned)
      const rest = prev.filter((item) => !item.is_pinned)
      return [...pinned, created, ...rest]
    })
  }

  const handleVote = async (postId, nextValue) => {
    const previousPosts = posts
    const previousSelected = selectedPost

    const applyOptimistic = (item) => {
      if (item.id !== postId) return item
      const delta = nextValue - (item.user_vote || 0)
      return {
        ...item,
        user_vote: nextValue,
        score: (item.score || 0) + delta,
      }
    }

    setPosts((prev) => prev.map(applyOptimistic))
    if (selectedPost?.id === postId) {
      setSelectedPost((prev) => (prev ? applyOptimistic(prev) : prev))
    }

    try {
      const result = await votePost(postId, nextValue)
      const applyServer = (item) =>
        item.id === postId ? { ...item, score: result.score, user_vote: result.user_vote } : item
      setPosts((prev) => prev.map(applyServer))
      if (selectedPost?.id === postId) {
        setSelectedPost((prev) => (prev ? applyServer(prev) : prev))
      }
    } catch (err) {
      setPosts(previousPosts)
      setSelectedPost(previousSelected)
      setError(err.message || 'Vote could not be saved.')
    }
  }

  const handlePollVote = async (postId, nextOptionId) => {
    try {
      const result = await votePoll(postId, nextOptionId)
      const applyPoll = (item) =>
        item.id === postId ? { ...item, poll: result.poll } : item
      setPosts((prev) => prev.map(applyPoll))
      setSelectedPost((prev) => (prev ? applyPoll(prev) : prev))
    } catch (err) {
      setError(err.message || 'Poll vote could not be saved.')
    }
  }

  const handleDeletePost = async (postId) => {
    if (!window.confirm('Delete this post permanently?')) return
    try {
      await deletePost(postId)
      setPosts((prev) => prev.filter((item) => item.id !== postId))
      if (selectedPost?.id === postId) {
        setSelectedPost(null)
      }
    } catch (err) {
      setError(err.message || 'Could not delete post.')
    }
  }

  const handleTogglePin = async (postId) => {
    try {
      const result = await togglePinPost(postId)
      setPosts((prev) => {
        const updated = prev.map((item) =>
          item.id === postId ? { ...item, is_pinned: result.is_pinned } : item,
        )
        return [...updated].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
      })
      if (selectedPost?.id === postId) {
        setSelectedPost((prev) => (prev ? { ...prev, is_pinned: result.is_pinned } : prev))
      }
    } catch (err) {
      setError(err.message || 'Could not toggle pin.')
    }
  }

  const handleCommentsChanged = (updatedPost) => {
    setPosts((prev) =>
      prev.map((item) =>
        item.id === updatedPost.id
          ? { ...item, comment_count: updatedPost.comment_count }
          : item,
      ),
    )
    setSelectedPost((prev) =>
      prev && prev.id === updatedPost.id
        ? { ...prev, comment_count: updatedPost.comment_count }
        : prev,
    )
  }

  return (
    <AppShell>
      <div className="community-page">
        <header className="community-header">
          <div>
            <div className="community-header-badge">
              <Users size={13} />
              <span>Campus Community</span>
            </div>
            <h1 className="community-title">North South Campus Feed</h1>
            <p className="community-subtitle">
              Discuss courses, share campus tips, ask questions, and stay connected with fellow
              students.
            </p>
          </div>
          <button
            type="button"
            className="community-header-cta"
            onClick={() => {
              setEditingPost(null)
              setCreateOpen(true)
            }}
          >
            <MessageSquareText size={16} />
            <span>Start a Discussion</span>
          </button>
        </header>

        <div className="community-layout">
          <section className="community-feed-col">
            <FeedToolbar
              sort={sort}
              onSortChange={handleSortChange}
              category={category}
              onCategoryChange={handleCategoryChange}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onOpenCreate={() => {
                setEditingPost(null)
                setCreateOpen(true)
              }}
            />

            {error && <div className="community-error-banner">{error}</div>}

            {loading ? (
              <div className="community-empty-card">
                <p>Loading campus posts...</p>
              </div>
            ) : posts.length === 0 ? (
              <div className="community-empty-card">
                <h3>No posts match this view</h3>
                <p>
                  Be the first to share a question, course review, or campus update in this topic.
                </p>
                <button
                  type="button"
                  className="community-btn-primary"
                  onClick={() => {
                    setEditingPost(null)
                    setCreateOpen(true)
                  }}
                >
                  Create the First Post
                </button>
              </div>
            ) : (
              <div className="community-post-list">
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onOpenDetail={setSelectedPost}
                    onVote={handleVote}
                    onPollVote={handlePollVote}
                    onEdit={(target) => {
                      setEditingPost(target)
                      setCreateOpen(true)
                    }}
                    onDelete={handleDeletePost}
                    onTogglePin={handleTogglePin}
                  />
                ))}
              </div>
            )}
          </section>

          <aside className="community-side-col">
            <div className="community-side-card">
              <h2 className="community-side-title">
                <Compass size={16} />
                <span>About CampusConnect</span>
              </h2>
              <p className="community-side-desc">
                Signed in as <strong>{user?.name || user?.username}</strong>. Upvote helpful posts,
                reply to classmates, and tag your discussions so everyone can find them easily.
              </p>
              <div className="community-side-stats">
                <div className="community-stat-box">
                  <span className="community-stat-num">{posts.length}</span>
                  <span className="community-stat-label">Visible Posts</span>
                </div>
                <div className="community-stat-box">
                  <span className="community-stat-num">
                    {posts.filter((p) => p.is_pinned).length}
                  </span>
                  <span className="community-stat-label">Pinned</span>
                </div>
              </div>
            </div>

            <div className="community-side-card">
              <h2 className="community-side-title">
                <ShieldCheck size={16} />
                <span>Community Guidelines</span>
              </h2>
              <ul className="community-rules-list">
                <li>Be respectful to students, faculty, and staff.</li>
                <li>Pick the right topic flair before publishing.</li>
                <li>No spam, personal attacks, or exam leaks.</li>
                <li>Use Lost &amp; Found for missing campus items.</li>
              </ul>
            </div>

            <div className="community-side-card">
              <h2 className="community-side-title">Quick Campus Tools</h2>
              <div className="community-quick-links">
                <Link to="/ai-guidance" className="community-quick-link">
                  <Sparkles size={15} />
                  <span>AI Academic Guidance</span>
                </Link>
                <Link to="/lost-found" className="community-quick-link">
                  <Search size={15} />
                  <span>Lost &amp; Found Desk</span>
                </Link>
                <Link to="/calendar" className="community-quick-link">
                  <Calendar size={15} />
                  <span>Academic Calendar</span>
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {createOpen && (
        <CreatePostModal
          key={editingPost ? `edit-${editingPost.id}` : 'create-new'}
          onClose={() => {
            setCreateOpen(false)
            setEditingPost(null)
          }}
          onSubmit={handleCreateOrEdit}
          initialPost={editingPost}
        />
      )}

      {selectedPost && (
        <PostDetailModal
          key={selectedPost.id}
          post={selectedPost}
          onClose={() => setSelectedPost(null)}
          onVote={handleVote}
          onPollVote={handlePollVote}
          onEdit={(target) => {
            setEditingPost(target)
            setCreateOpen(true)
          }}
          onDeletePost={handleDeletePost}
          onTogglePin={handleTogglePin}
          onCommentsChanged={handleCommentsChanged}
        />
      )}
    </AppShell>
  )
}
