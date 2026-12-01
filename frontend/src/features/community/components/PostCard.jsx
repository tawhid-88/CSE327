import React from 'react'
import { ArrowBigDown, ArrowBigUp, MessageSquare, Pencil, Pin, Trash2 } from 'lucide-react'
import { AdminOnly } from '../../accounts'
import { authorInitials, CATEGORY_STYLES, formatRelativeTime } from '../utils'
import PollBlock from './PollBlock'

export default function PostCard({
  post,
  onOpenDetail,
  onVote,
  onPollVote,
  onEdit,
  onDelete,
  onTogglePin,
}) {
  const flair = CATEGORY_STYLES[post.category] || CATEGORY_STYLES.general

  const handleVoteClick = (e, targetValue) => {
    e.stopPropagation()
    const nextValue = post.user_vote === targetValue ? 0 : targetValue
    onVote(post.id, nextValue)
  }

  return (
    <article
      className={`community-post-card ${post.is_pinned ? 'pinned' : ''}`}
      onClick={() => onOpenDetail(post)}
    >
      {/* Left Reddit-style vote rail */}
      <div className="community-vote-rail" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`community-vote-btn up ${post.user_vote === 1 ? 'active' : ''}`}
          onClick={(e) => handleVoteClick(e, 1)}
          aria-label="Upvote post"
          aria-pressed={post.user_vote === 1}
        >
          <ArrowBigUp size={20} fill={post.user_vote === 1 ? 'currentColor' : 'none'} />
        </button>
        <span
          className={`community-vote-score ${
            post.user_vote === 1 ? 'up' : post.user_vote === -1 ? 'down' : ''
          }`}
        >
          {post.score}
        </span>
        <button
          type="button"
          className={`community-vote-btn down ${post.user_vote === -1 ? 'active' : ''}`}
          onClick={(e) => handleVoteClick(e, -1)}
          aria-label="Downvote post"
          aria-pressed={post.user_vote === -1}
        >
          <ArrowBigDown size={20} fill={post.user_vote === -1 ? 'currentColor' : 'none'} />
        </button>
      </div>

      {/* Right post content */}
      <div className="community-post-main">
        <div className="community-post-meta">
          {post.is_pinned && (
            <span className="community-pinned-badge">
              <Pin size={12} />
              <span>Pinned</span>
            </span>
          )}
          <span
            className="community-flair-badge"
            style={{
              backgroundColor: flair.bg,
              color: flair.text,
              borderColor: flair.border,
            }}
          >
            {post.category_label}
          </span>
          <span className="community-meta-sep">•</span>
          <div className="community-author-inline">
            {post.author?.picture ? (
              <img
                src={post.author.picture}
                alt={post.author.name}
                className="community-avatar-sm"
              />
            ) : (
              <span className="community-avatar-fallback-sm">{authorInitials(post.author)}</span>
            )}
            <span className="community-author-name">{post.author?.name || post.author?.username}</span>
            {post.author?.is_admin && <span className="community-admin-tag">Admin</span>}
          </div>
          <span className="community-meta-sep">•</span>
          <span className="community-time">{formatRelativeTime(post.created_at)}</span>
        </div>

        <h3 className="community-post-title">{post.title}</h3>

        {post.body && <p className="community-post-excerpt">{post.body}</p>}

        {post.poll && (
          <PollBlock poll={post.poll} postId={post.id} onPollVote={onPollVote} />
        )}

        {post.image && (
          <div className="community-post-image-wrap">
            <img src={post.image} alt={post.title} className="community-post-image" loading="lazy" />
          </div>
        )}

        <div className="community-post-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="community-action-btn"
            onClick={() => onOpenDetail(post)}
          >
            <MessageSquare size={15} />
            <span>
              {post.comment_count} {post.comment_count === 1 ? 'Comment' : 'Comments'}
            </span>
          </button>

          {post.can_edit && (
            <button
              type="button"
              className="community-action-btn"
              onClick={() => onEdit(post)}
            >
              <Pencil size={14} />
              <span>Edit</span>
            </button>
          )}

          <AdminOnly>
            <button
              type="button"
              className={`community-action-btn ${post.is_pinned ? 'active' : ''}`}
              onClick={() => onTogglePin(post.id)}
            >
              <Pin size={14} />
              <span>{post.is_pinned ? 'Unpin' : 'Pin'}</span>
            </button>
          </AdminOnly>

          {post.can_delete && (
            <button
              type="button"
              className="community-action-btn danger"
              onClick={() => onDelete(post.id)}
            >
              <Trash2 size={14} />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
