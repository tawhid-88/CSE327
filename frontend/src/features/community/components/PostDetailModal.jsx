import React, { useEffect, useState } from 'react'
import {
  ArrowBigDown,
  ArrowBigUp,
  CornerDownRight,
  MessageSquare,
  Pencil,
  Pin,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { AdminOnly } from '../../accounts'
import { createComment, deleteComment, fetchPostDetail } from '../communityApi'
import { authorInitials, CATEGORY_STYLES, formatRelativeTime } from '../utils'
import PollBlock from './PollBlock'

function CommentNode({ comment, depth = 0, onReply, onDelete }) {
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleReplySubmit = async (e) => {
    e.preventDefault()
    if (!replyText.trim()) return
    setSubmitting(true)
    try {
      await onReply(comment.id, replyText.trim())
      setReplyText('')
      setReplyOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={`community-comment-node ${depth > 0 ? 'nested' : ''}`}>
      <div className="community-comment-header">
        {comment.author?.picture ? (
          <img
            src={comment.author.picture}
            alt={comment.author.name}
            className="community-avatar-sm"
          />
        ) : (
          <span className="community-avatar-fallback-sm">{authorInitials(comment.author)}</span>
        )}
        <span className="community-author-name">{comment.author?.name || comment.author?.username}</span>
        {comment.author?.is_admin && <span className="community-admin-tag">Admin</span>}
        <span className="community-meta-sep">•</span>
        <span className="community-time">{formatRelativeTime(comment.created_at)}</span>
      </div>

      <p className="community-comment-body">{comment.body}</p>

      <div className="community-comment-actions">
        <button
          type="button"
          className="community-comment-action-btn"
          onClick={() => setReplyOpen((prev) => !prev)}
        >
          <CornerDownRight size={13} />
          <span>Reply</span>
        </button>

        {comment.can_delete && (
          <button
            type="button"
            className="community-comment-action-btn danger"
            onClick={() => onDelete(comment.id)}
          >
            <Trash2 size={13} />
            <span>Delete</span>
          </button>
        )}
      </div>

      {replyOpen && (
        <form onSubmit={handleReplySubmit} className="community-reply-form">
          <textarea
            className="community-textarea"
            rows={2}
            placeholder="Write a reply..."
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            required
          />
          <div className="community-reply-buttons">
            <button
              type="button"
              className="community-btn-secondary"
              onClick={() => setReplyOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="community-btn-primary" disabled={submitting}>
              {submitting ? 'Sending...' : 'Reply'}
            </button>
          </div>
        </form>
      )}

      {comment.replies && comment.replies.length > 0 && (
        <div className="community-comment-replies">
          {comment.replies.map((child) => (
            <CommentNode
              key={child.id}
              comment={child}
              depth={depth + 1}
              onReply={onReply}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function PostDetailModal({
  post,
  onClose,
  onVote,
  onPollVote,
  onEdit,
  onDeletePost,
  onTogglePin,
  onCommentsChanged,
}) {
  const [fetchedPost, setFetchedPost] = useState(null)
  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [commentText, setCommentText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let ignore = false
    fetchPostDetail(post.id)
      .then((data) => {
        if (ignore) return
        if (data?.post) setFetchedPost(data.post)
        setComments(data?.comments || [])
      })
      .catch((err) => {
        if (!ignore) setError(err.message || 'Could not load discussion.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [post.id])

  const detailPost = fetchedPost ? { ...fetchedPost, ...post } : post
  const flair = CATEGORY_STYLES[detailPost.category] || CATEGORY_STYLES.general

  const reloadDetail = async () => {
    const data = await fetchPostDetail(detailPost.id)
    if (data?.post) {
      setFetchedPost(data.post)
      onCommentsChanged?.(data.post)
    }
    setComments(data?.comments || [])
  }

  const handleAddComment = async (e) => {
    e.preventDefault()
    if (!commentText.trim()) return
    setSubmitting(true)
    setError('')
    try {
      await createComment(detailPost.id, { body: commentText.trim() })
      setCommentText('')
      await reloadDetail()
    } catch (err) {
      setError(err.message || 'Could not post comment.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddReply = async (parentId, text) => {
    setError('')
    try {
      await createComment(detailPost.id, { body: text, parent: parentId })
      await reloadDetail()
    } catch (err) {
      setError(err.message || 'Could not post reply.')
    }
  }

  const handleDeleteComment = async (commentId) => {
    setError('')
    try {
      await deleteComment(commentId)
      await reloadDetail()
    } catch (err) {
      setError(err.message || 'Could not delete comment.')
    }
  }

  const handleVoteClick = (targetValue) => {
    const nextValue = detailPost.user_vote === targetValue ? 0 : targetValue
    onVote(detailPost.id, nextValue)
  }

  return (
    <div className="community-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="community-modal community-modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="community-modal-header">
          <div className="community-detail-header-meta">
            {detailPost.is_pinned && (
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
              {detailPost.category_label}
            </span>
          </div>
          <button
            type="button"
            className="community-modal-close"
            onClick={onClose}
            aria-label="Close discussion"
          >
            <X size={18} />
          </button>
        </div>

        <div className="community-detail-scroll">
          <div className="community-detail-post">
            <div className="community-vote-rail">
              <button
                type="button"
                className={`community-vote-btn up ${detailPost.user_vote === 1 ? 'active' : ''}`}
                onClick={() => handleVoteClick(1)}
                aria-label="Upvote post"
              >
                <ArrowBigUp size={20} fill={detailPost.user_vote === 1 ? 'currentColor' : 'none'} />
              </button>
              <span
                className={`community-vote-score ${
                  detailPost.user_vote === 1 ? 'up' : detailPost.user_vote === -1 ? 'down' : ''
                }`}
              >
                {detailPost.score}
              </span>
              <button
                type="button"
                className={`community-vote-btn down ${detailPost.user_vote === -1 ? 'active' : ''}`}
                onClick={() => handleVoteClick(-1)}
                aria-label="Downvote post"
              >
                <ArrowBigDown
                  size={20}
                  fill={detailPost.user_vote === -1 ? 'currentColor' : 'none'}
                />
              </button>
            </div>

            <div className="community-detail-body-col">
              <div className="community-post-meta">
                <div className="community-author-inline">
                  {detailPost.author?.picture ? (
                    <img
                      src={detailPost.author.picture}
                      alt={detailPost.author.name}
                      className="community-avatar-sm"
                    />
                  ) : (
                    <span className="community-avatar-fallback-sm">
                      {authorInitials(detailPost.author)}
                    </span>
                  )}
                  <span className="community-author-name">
                    {detailPost.author?.name || detailPost.author?.username}
                  </span>
                  {detailPost.author?.is_admin && <span className="community-admin-tag">Admin</span>}
                </div>
                <span className="community-meta-sep">•</span>
                <span className="community-time">{formatRelativeTime(detailPost.created_at)}</span>
              </div>

              <h2 className="community-detail-title">{detailPost.title}</h2>
              {detailPost.body && <p className="community-detail-text">{detailPost.body}</p>}

              {detailPost.poll && (
                <PollBlock
                  poll={detailPost.poll}
                  postId={detailPost.id}
                  onPollVote={onPollVote}
                />
              )}

              {detailPost.image && (
                <div className="community-detail-image-wrap">
                  <img
                    src={detailPost.image}
                    alt={detailPost.title}
                    className="community-detail-image"
                  />
                </div>
              )}

              <div className="community-post-actions">
                <span className="community-action-static">
                  <MessageSquare size={15} />
                  <span>
                    {detailPost.comment_count}{' '}
                    {detailPost.comment_count === 1 ? 'Comment' : 'Comments'}
                  </span>
                </span>

                {detailPost.can_edit && (
                  <button
                    type="button"
                    className="community-action-btn"
                    onClick={() => {
                      onClose()
                      onEdit(detailPost)
                    }}
                  >
                    <Pencil size={14} />
                    <span>Edit</span>
                  </button>
                )}

                <AdminOnly>
                  <button
                    type="button"
                    className={`community-action-btn ${detailPost.is_pinned ? 'active' : ''}`}
                    onClick={() => onTogglePin(detailPost.id)}
                  >
                    <Pin size={14} />
                    <span>{detailPost.is_pinned ? 'Unpin' : 'Pin'}</span>
                  </button>
                </AdminOnly>

                {detailPost.can_delete && (
                  <button
                    type="button"
                    className="community-action-btn danger"
                    onClick={() => {
                      onDeletePost(detailPost.id)
                      onClose()
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleAddComment} className="community-comment-composer">
            <textarea
              className="community-textarea"
              rows={3}
              placeholder="Join the conversation..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
            />
            <div className="community-composer-footer">
              <button type="submit" className="community-btn-primary" disabled={submitting}>
                <Send size={14} />
                <span>{submitting ? 'Posting...' : 'Post Comment'}</span>
              </button>
            </div>
          </form>

          {error && <div className="community-error-banner">{error}</div>}

          <div className="community-comments-section">
            <h3 className="community-comments-heading">Discussion ({detailPost.comment_count})</h3>
            {loading ? (
              <p className="community-empty-note">Loading comments...</p>
            ) : comments.length === 0 ? (
              <p className="community-empty-note">No comments yet. Start the discussion above.</p>
            ) : (
              <div className="community-comment-list">
                {comments.map((comment) => (
                  <CommentNode
                    key={comment.id}
                    comment={comment}
                    onReply={handleAddReply}
                    onDelete={handleDeleteComment}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
