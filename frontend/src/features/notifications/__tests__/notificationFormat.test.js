import { describe, expect, it } from 'vitest'
import { badgeText, sourceLabel, timeAgo } from '../notificationFormat'

const NOW = Date.parse('2026-12-07T12:00:00Z')
const ago = (seconds) => new Date(NOW - seconds * 1000).toISOString()

describe('notificationFormat', () => {
  it('sourceLabel gives a readable name for known sources', () => {
    expect(sourceLabel('calendar')).toBe('Calendar & Events')
    expect(sourceLabel('lost_found')).toBe('Lost & Found')
  })

  it('sourceLabel gives an empty text for unknown or empty sources', () => {
    expect(sourceLabel('something-new')).toBe('')
    expect(sourceLabel('')).toBe('')
    expect(sourceLabel(undefined)).toBe('')
  })

  it('timeAgo says just now under a minute', () => {
    expect(timeAgo(ago(20), NOW)).toBe('just now')
  })

  it('timeAgo shows minutes', () => {
    expect(timeAgo(ago(5 * 60), NOW)).toBe('5 min ago')
  })

  it('timeAgo shows hours', () => {
    expect(timeAgo(ago(3 * 3600), NOW)).toBe('3 h ago')
  })

  it('timeAgo shows days', () => {
    expect(timeAgo(ago(2 * 86400), NOW)).toBe('2 d ago')
  })

  it('timeAgo gives an empty text for a bad date', () => {
    expect(timeAgo('not a date', NOW)).toBe('')
  })

  it('badgeText hides zero and shows a small number', () => {
    expect(badgeText(0)).toBe('')
    expect(badgeText(7)).toBe('7')
  })

  it('badgeText caps at 99+', () => {
    expect(badgeText(99)).toBe('99')
    expect(badgeText(100)).toBe('99+')
  })
})
