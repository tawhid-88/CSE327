import React from 'react'
import { BarChart3, Check } from 'lucide-react'

export default function PollBlock({ poll, postId, onPollVote }) {
  if (!poll || !poll.options || poll.options.length === 0) {
    return null
  }

  const hasVoted = poll.user_option_id !== null && poll.user_option_id !== undefined

  return (
    <div className="community-poll-box" onClick={(e) => e.stopPropagation()}>
      <div className="community-poll-header">
        <span className="community-poll-badge">
          <BarChart3 size={13} />
          <span>Campus Poll</span>
        </span>
        <span className="community-poll-total">
          {poll.total_votes} {poll.total_votes === 1 ? 'vote' : 'votes'}
        </span>
      </div>

      <div className="community-poll-options">
        {poll.options.map((option) => {
          const isSelected = poll.user_option_id === option.id
          const nextOptionId = isSelected ? null : option.id
          const pct = option.percentage || 0

          return (
            <button
              key={option.id}
              type="button"
              className={`community-poll-option ${isSelected ? 'selected' : ''}`}
              onClick={() => onPollVote(postId, nextOptionId)}
              aria-pressed={isSelected}
            >
              <span
                className="community-poll-fill"
                style={{ width: `${hasVoted ? pct : 0}%` }}
                aria-hidden="true"
              />
              <span className="community-poll-option-content">
                <span className="community-poll-option-label">
                  {isSelected && (
                    <span className="community-poll-check">
                      <Check size={13} />
                    </span>
                  )}
                  <span>{option.text}</span>
                </span>
                {hasVoted && (
                  <span className="community-poll-option-stats">
                    {pct}% ({option.votes})
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {hasVoted && (
        <span className="community-poll-hint">Click your selected option again to remove vote</span>
      )}
    </div>
  )
}
