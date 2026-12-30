// The customer's signature: writing it with a finger, and showing it.
import { useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { BOX, MAX_NUMBERS, addPoint, numbersIn, signaturePath } from '../../lib/signature.js';
import { Button } from '../ui/index.js';

const VIEW = `0 0 ${BOX.width} ${BOX.height}`;

export function SignatureView({ lines, label }) {
  return (
    <svg className="signature" viewBox={VIEW} role="img" aria-label={label}>
      <path d={signaturePath(lines)} />
    </svg>
  );
}

/** lines: what was written so far. onChange(lines) after each stroke. */
export function SignaturePad({ lines, onChange }) {
  const { t } = useI18n();
  const box = useRef(null);
  const pointer = useRef(null); // one finger at a time: a hand that rests on the glass draws nothing
  const drawn = useRef([]);
  const [line, setLine] = useState([]);

  function follow(e) {
    const rect = box.current.getBoundingClientRect();
    const steps = e.nativeEvent.getCoalescedEvents?.() ?? [];
    let next = drawn.current;
    for (const step of steps.length > 0 ? steps : [e]) {
      next = addPoint(next, ((step.clientX - rect.left) / rect.width) * BOX.width, ((step.clientY - rect.top) / rect.height) * BOX.height);
    }
    drawn.current = next;
    setLine(next);
  }
  function onPointerDown(e) {
    if (pointer.current !== null || e.button !== 0 || numbersIn(lines) >= MAX_NUMBERS) return;
    pointer.current = e.pointerId;
    drawn.current = [];
    e.currentTarget.setPointerCapture(e.pointerId);
    follow(e);
  }
  function onPointerMove(e) {
    if (pointer.current === e.pointerId && numbersIn(lines) + drawn.current.length < MAX_NUMBERS) follow(e);
  }
  function onEnd(e) {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    if (drawn.current.length > 0) onChange([...lines, drawn.current]);
    drawn.current = [];
    setLine([]);
  }
  const empty = lines.length === 0 && line.length === 0;
  return (
    <div className="signature-pad">
      <svg
        ref={box}
        className="signature"
        viewBox={VIEW}
        role="img"
        aria-label={t('visit.signHere')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onLostPointerCapture={onEnd}
      >
        <line className="signature-pad__line" x1="40" x2={BOX.width - 40} y1="236" y2="236" />
        <path d={signaturePath([...lines, line])} />
      </svg>
      {empty && (
        <span className="signature-pad__hint" aria-hidden="true">
          {t('visit.signHere')}
        </span>
      )}
      {!empty && (
        <Button variant="secondary" size="sm" icon={Eraser} className="signature-pad__clear" onClick={() => onChange([])}>
          {t('visit.clear')}
        </Button>
      )}
    </div>
  );
}
