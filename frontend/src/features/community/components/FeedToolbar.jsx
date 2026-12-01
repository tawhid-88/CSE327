import React from 'react'
import { Clock, Flame, Plus, Search, Trophy, X } from 'lucide-react'
import { COMMUNITY_CATEGORIES } from '../utils'

const SORT_OPTIONS = [
  { key: 'hot', label: 'Hot', icon: Flame },
  { key: 'new', label: 'New', icon: Clock },
  { key: 'top', label: 'Top', icon: Trophy },
]

export default function FeedToolbar({
  sort,
  onSortChange,
  category,
  onCategoryChange,
  searchQuery,
  onSearchChange,
  onOpenCreate,
}) {
  return (
    <div className="community-toolbar">
      <div className="community-toolbar-top">
        <div className="community-search-wrap">
          <Search size={16} className="community-search-icon" />
          <input
            type="text"
            className="community-search-input"
            placeholder="Search posts, courses, or campus discussions..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search community posts"
          />
          {searchQuery && (
            <button
              type="button"
              className="community-search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="community-sort-group" role="tablist" aria-label="Sort posts">
          {SORT_OPTIONS.map((option) => {
            const Icon = option.icon
            return (
              <button
                key={option.key}
                type="button"
                role="tab"
                aria-selected={sort === option.key}
                className={`community-sort-btn ${sort === option.key ? 'active' : ''}`}
                onClick={() => onSortChange(option.key)}
              >
                <Icon size={15} />
                <span>{option.label}</span>
              </button>
            )
          })}
        </div>

        <button type="button" className="community-create-btn" onClick={onOpenCreate}>
          <Plus size={17} />
          <span>New Post</span>
        </button>
      </div>

      <div className="community-category-strip" role="tablist" aria-label="Filter by topic">
        {COMMUNITY_CATEGORIES.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={category === item.key}
            className={`community-category-chip ${category === item.key ? 'active' : ''}`}
            onClick={() => onCategoryChange(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
