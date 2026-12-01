const COMMUNITY_API = '/api/community'

async function parseJson(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || data.detail || fallbackMessage)
  }
  return data
}

export async function fetchPosts({ sort = 'hot', category = 'all', q = '' } = {}) {
  const params = new URLSearchParams()
  if (sort) params.set('sort', sort)
  if (category && category !== 'all') params.set('category', category)
  if (q && q.trim()) params.set('q', q.trim())

  const query = params.toString()
  const res = await fetch(`${COMMUNITY_API}/posts/${query ? `?${query}` : ''}`, {
    credentials: 'include',
  })
  return parseJson(res, 'Could not load community posts.')
}

export async function fetchPostDetail(postId) {
  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/`, {
    credentials: 'include',
  })
  return parseJson(res, 'Could not load post details.')
}

export async function createPost({ title, body, category, image, pollOptions }) {
  const formData = new FormData()
  formData.append('title', title)
  formData.append('body', body || '')
  formData.append('category', category || 'general')
  if (image) {
    formData.append('image', image)
  }
  if (Array.isArray(pollOptions) && pollOptions.length > 0) {
    formData.append('poll_options', JSON.stringify(pollOptions))
  }

  const res = await fetch(`${COMMUNITY_API}/posts/`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  return parseJson(res, 'Could not create post.')
}

export async function updatePost(postId, { title, body, category, image, removeImage }) {
  const formData = new FormData()
  formData.append('title', title)
  formData.append('body', body || '')
  formData.append('category', category || 'general')
  if (image) {
    formData.append('image', image)
  }
  if (removeImage) {
    formData.append('remove_image', 'true')
  }

  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/`, {
    method: 'PATCH',
    credentials: 'include',
    body: formData,
  })
  return parseJson(res, 'Could not update post.')
}

export async function deletePost(postId) {
  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/`, {
    method: 'DELETE',
    credentials: 'include',
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || data.detail || 'Could not delete post.')
  }
}

export async function votePost(postId, value) {
  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/vote/`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  })
  return parseJson(res, 'Could not submit vote.')
}

export async function votePoll(postId, optionId) {
  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/poll-vote/`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ option_id: optionId }),
  })
  return parseJson(res, 'Could not submit poll vote.')
}

export async function togglePinPost(postId) {
  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/pin/`, {
    method: 'POST',
    credentials: 'include',
  })
  return parseJson(res, 'Could not update pin status.')
}

export async function createComment(postId, { body, parent = null }) {
  const payload = { body }
  if (parent !== null && parent !== undefined) {
    payload.parent = parent
  }

  const res = await fetch(`${COMMUNITY_API}/posts/${postId}/comments/`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseJson(res, 'Could not post comment.')
}

export async function deleteComment(commentId) {
  const res = await fetch(`${COMMUNITY_API}/comments/${commentId}/`, {
    method: 'DELETE',
    credentials: 'include',
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || data.detail || 'Could not delete comment.')
  }
}
