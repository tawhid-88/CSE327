import { formatInstant } from "./dateUtils";

const isSafeLink = (url) => typeof url === "string" && /^https:\/\//i.test(url);

/** Expandable section showing where an event came from (only data the server authorised). */
export default function SourceInfo({ source }) {
  if (!source) return null;
  return (
    <details className="source" open>
      <summary>
        Source announcement
        {source.is_demo && <span className="badge badge--demo">Demo sample</span>}
      </summary>
      <dl>
        <dt>Subject</dt>
        <dd>{source.subject || "(no subject)"}</dd>
        <dt>Sender</dt>
        <dd>{[source.sender_name, source.sender_email && `<${source.sender_email}>`].filter(Boolean).join(" ") || "Unknown"}</dd>
        <dt>Received</dt>
        <dd>{formatInstant(source.received_at)}</dd>
        <dt>Imported via</dt>
        <dd>{source.source_type_label}</dd>
      </dl>
      {isSafeLink(source.original_link) && (
        <a href={source.original_link} target="_blank" rel="noopener noreferrer">Open original message ↗</a>
      )}
    </details>
  );
}
