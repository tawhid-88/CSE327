import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../accounts'
import { removeProfilePicture, uploadProfilePicture } from '../../accounts/authApi'

const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PICTURE_MAX_CHOOSE_BYTES = 15 * 1024 * 1024
const PICTURE_VIEW = 220 // size of the round crop window in pixels
const PICTURE_ZOOM_MAX = 3
const PICTURE_OUT_SIZE = 256 // size of the picture we upload
const PICTURE_OWN_PREFIX = '/api/accounts/picture/' // the server sends this address when an uploaded picture exists

// the smallest size at which the photo still fills the whole round window
function pictureBaseScale(size) {
  return Math.max(PICTURE_VIEW / size.width, PICTURE_VIEW / size.height)
}

// keep the photo from leaving an empty gap inside the window
function pictureOffsetClamp(next, width, height) {
  const maxX = Math.max(0, (width - PICTURE_VIEW) / 2)
  const maxY = Math.max(0, (height - PICTURE_VIEW) / 2)
  return {
    x: Math.min(maxX, Math.max(-maxX, next.x)),
    y: Math.min(maxY, Math.max(-maxY, next.y)),
  }
}

// cut the part of the photo that is inside the round window into a square JPEG
function pictureCutBlob(image, sourceX, sourceY, sourceSize) {
  const canvas = document.createElement('canvas')
  canvas.width = PICTURE_OUT_SIZE
  canvas.height = PICTURE_OUT_SIZE
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff' // a transparent PNG gets a white background
  context.fillRect(0, 0, PICTURE_OUT_SIZE, PICTURE_OUT_SIZE)
  context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, PICTURE_OUT_SIZE, PICTURE_OUT_SIZE)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not make the picture.'))),
      'image/jpeg',
      0.9,
    )
  })
}

export default function ProfilePictureBox() {
  const { user, refreshUser } = useAuth()
  const pictureFileRef = useRef(null)
  const pictureImageRef = useRef(null)
  const pictureDragRef = useRef(null)
  const [chosenUrl, setChosenUrl] = useState('')
  const [naturalSize, setNaturalSize] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // let go of the preview address when it is replaced or the box closes
  useEffect(() => {
    return () => {
      if (chosenUrl) URL.revokeObjectURL(chosenUrl)
    }
  }, [chosenUrl])

  const hasOwnPicture = Boolean(user?.picture) && user.picture.startsWith(PICTURE_OWN_PREFIX)
  const drawScale = naturalSize ? pictureBaseScale(naturalSize) * zoom : 1
  const drawWidth = naturalSize ? naturalSize.width * drawScale : 0
  const drawHeight = naturalSize ? naturalSize.height * drawScale : 0

  function handlePictureReset() {
    setNaturalSize(null)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setDragging(false)
    pictureDragRef.current = null
  }

  function handlePictureChoose(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // so choosing the same file again still works
    if (!file) return
    setError('')
    if (!PICTURE_TYPES.includes(file.type)) {
      setError('Use a JPEG, PNG or WEBP picture.')
      return
    }
    if (file.size > PICTURE_MAX_CHOOSE_BYTES) {
      setError('That picture is too big. Use one under 15 MB.')
      return
    }
    handlePictureReset()
    setChosenUrl(URL.createObjectURL(file))
  }

  function handlePictureCancel() {
    handlePictureReset()
    setChosenUrl('')
    setError('')
  }

  function handlePictureLoaded(e) {
    setNaturalSize({ width: e.target.naturalWidth, height: e.target.naturalHeight })
  }

  function handlePictureZoom(e) {
    const nextZoom = Number(e.target.value)
    const scale = pictureBaseScale(naturalSize) * nextZoom
    setZoom(nextZoom)
    setOffset((current) => pictureOffsetClamp(current, naturalSize.width * scale, naturalSize.height * scale))
  }

  function handlePictureDragStart(e) {
    if (!naturalSize) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pictureDragRef.current = { startX: e.clientX, startY: e.clientY, from: offset }
    setDragging(true)
  }

  function handlePictureDragMove(e) {
    const drag = pictureDragRef.current
    if (!drag) return
    setOffset(
      pictureOffsetClamp(
        { x: drag.from.x + e.clientX - drag.startX, y: drag.from.y + e.clientY - drag.startY },
        drawWidth,
        drawHeight,
      ),
    )
  }

  function handlePictureDragEnd() {
    pictureDragRef.current = null
    setDragging(false)
  }

  async function handlePictureSave() {
    if (!naturalSize || !pictureImageRef.current) return
    setError('')
    setSaving(true)
    try {
      const left = (PICTURE_VIEW - drawWidth) / 2 + offset.x
      const top = (PICTURE_VIEW - drawHeight) / 2 + offset.y
      const blob = await pictureCutBlob(
        pictureImageRef.current,
        -left / drawScale,
        -top / drawScale,
        PICTURE_VIEW / drawScale,
      )
      await uploadProfilePicture(blob)
      await refreshUser()
      handlePictureCancel()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handlePictureRemove() {
    setError('')
    setSaving(true)
    try {
      await removeProfilePicture()
      await refreshUser()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="auth-changepw">
      <input
        ref={pictureFileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={handlePictureChoose}
      />
      {chosenUrl ? (
        <>
          <div
            className="profile-picture-preview"
            style={{
              position: 'relative',
              width: PICTURE_VIEW,
              height: PICTURE_VIEW,
              touchAction: 'none',
              cursor: dragging ? 'grabbing' : 'grab',
            }}
            onPointerDown={handlePictureDragStart}
            onPointerMove={handlePictureDragMove}
            onPointerUp={handlePictureDragEnd}
            onPointerCancel={handlePictureDragEnd}
          >
            <img
              ref={pictureImageRef}
              src={chosenUrl}
              alt=""
              draggable={false}
              onLoad={handlePictureLoaded}
              style={{
                position: 'absolute',
                left: (PICTURE_VIEW - drawWidth) / 2 + offset.x,
                top: (PICTURE_VIEW - drawHeight) / 2 + offset.y,
                width: drawWidth,
                height: drawHeight,
                maxWidth: 'none',
                userSelect: 'none',
                pointerEvents: 'none',
              }}
            />
          </div>
          {naturalSize && (
            <input
              type="range"
              aria-label="Zoom"
              min="1"
              max={PICTURE_ZOOM_MAX}
              step="0.01"
              value={zoom}
              onChange={handlePictureZoom}
              style={{ display: 'block', width: PICTURE_VIEW, margin: '0 auto 8px' }}
            />
          )}
          <button
            type="button"
            className="auth-changepw-open"
            disabled={!naturalSize || saving}
            onClick={handlePictureSave}
          >
            {saving ? 'Saving...' : 'Save picture'}
          </button>
          <button type="button" className="auth-link-button" disabled={saving} onClick={handlePictureCancel}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" className="auth-changepw-open" onClick={() => pictureFileRef.current?.click()}>
          Change profile picture
        </button>
      )}
      {!chosenUrl && hasOwnPicture && (
        <button type="button" className="auth-link-button" disabled={saving} onClick={handlePictureRemove}>
          Use my Google photo again
        </button>
      )}
      {error && <div className="auth-error">{error}</div>}
    </div>
  )
}