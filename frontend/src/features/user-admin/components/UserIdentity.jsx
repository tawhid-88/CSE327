// One user in the Manage users table: avatar (picture or first letter), name and email.
export default function UserIdentity({ person }) {
  const label = person.name || person.username || '?'
  const letter = (label.trim()[0] || '?').toUpperCase()
  return (
    <div className="useradmin-person">
      {person.picture ? (
        <img className="useradmin-avatar" src={person.picture} alt="" referrerPolicy="no-referrer" />
      ) : (
        <span className="useradmin-avatar useradmin-avatar-letter" aria-hidden="true">{letter}</span>
      )}
      <span className="useradmin-person-text">
        <span className="useradmin-person-name">{person.name || '(no name)'}</span>
        {person.email && <span className="useradmin-person-email">{person.email}</span>}
      </span>
    </div>
  )
}
