/** Shown when a list has nothing in it yet. Always tell people what to do next. */
export default function EmptyState({ icon: Icon, title, text, action, compact = false }) {
  return (
    <div className={`empty${compact ? ' empty--compact' : ''}`}>
      {Icon && (
        <span className="empty__icon" aria-hidden="true">
          <Icon size={22} strokeWidth={1.6} />
        </span>
      )}
      {title && <p className="empty__title">{title}</p>}
      {text && <p className="empty__text">{text}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}
