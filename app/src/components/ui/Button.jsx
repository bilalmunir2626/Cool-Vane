import { forwardRef } from 'react';
import { Link } from 'react-router-dom';

/**
 * Button for every action in the app.
 * variant: primary (blue), cta (orange, one per screen), secondary (white), ghost (no border), danger (red)
 * size: sm | md | lg.  Pass `to` to make it a link.  `loading` shows a spinner and blocks clicks.
 */
const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', block = false, loading = false, icon: Icon, iconEnd: IconEnd, to, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  const cls = ['btn', `btn--${variant}`, `btn--${size}`, block && 'btn--block', loading && 'is-loading', !children && 'btn--icon-only', className]
    .filter(Boolean)
    .join(' ');
  const iconSize = size === 'sm' ? 16 : 18;
  const content = (
    <>
      {loading && <span className="btn__spinner" aria-hidden="true" />}
      {Icon && <Icon size={iconSize} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />}
      {children && <span className="btn__label">{children}</span>}
      {IconEnd && <IconEnd size={iconSize} strokeWidth={1.9} aria-hidden="true" className="btn__icon flip-rtl" />}
    </>
  );
  if (to) {
    return (
      <Link ref={ref} to={to} className={cls} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
});

export default Button;
