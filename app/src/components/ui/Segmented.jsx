// iOS-style switch between a few options, with a sliding white pill.
import { useLayoutEffect, useRef, useState } from 'react';

/** options: [{ value, label }] */
export default function Segmented({ options, value, onChange, label, size = 'md' }) {
  const refs = useRef({});
  const wrapRef = useRef(null);
  const [pill, setPill] = useState(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[value];
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [value, options]);

  function onKeyDown(e) {
    const i = options.findIndex((o) => o.value === value);
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const opt = options[(i + next + options.length) % options.length];
    onChange(opt.value);
    refs.current[opt.value]?.focus();
  }

  return (
    <div ref={wrapRef} className={`segmented segmented--${size}`} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {pill && <span className="segmented__pill" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} aria-hidden="true" />}
      {options.map((o) => (
        <button
          key={o.value}
          ref={(el) => (refs.current[o.value] = el)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          className={`segmented__opt${value === o.value ? ' is-active' : ''}`}
          onClick={() => onChange(o.value)}
          lang={o.lang}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
