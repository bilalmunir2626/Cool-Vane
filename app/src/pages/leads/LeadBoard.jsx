// Pipeline board: one column per stage. On a computer, drag a card to move it.
// On phones the columns swipe sideways; tap a card to change its stage.
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useMediaQuery } from '../../lib/hooks.js';
import { formatMoney, sumMinor } from '../../lib/money.js';
import { STAGES, STAGE_TONE, leadValue } from '../../lib/leads.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { FollowUp } from './LeadBits.jsx';

function Card({ lead, today, currency, onOpen, draggable, onDragStart, onDragEnd, dragging }) {
  const { lang } = useI18n();
  const options = useCompanyOptions();
  const value = leadValue(lead, currency);
  const meta = [lead.service && options.label('service', lead.service), lead.area].filter(Boolean).join(' · ');
  return (
    <li>
      <button
        type="button"
        className={`lead-card${dragging ? ' is-dragging' : ''}`}
        onClick={() => onOpen(lead)}
        draggable={draggable}
        onDragStart={(e) => onDragStart(e, lead)}
        onDragEnd={onDragEnd}
      >
        <span className="lead-card__name">{lead.name}</span>
        {meta && <span className="lead-card__meta">{meta}</span>}
        <span className="lead-card__foot">
          <span className="lead-card__follow">
            <FollowUp lead={lead} today={today} />
          </span>
          {value > 0 && <bdi className="lead-card__value num">{formatMoney(value, currency, lang)}</bdi>}
        </span>
      </button>
    </li>
  );
}

export default function LeadBoard({ leads, today, onOpen, onMove }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const currency = company.currency;
  const canDrag = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);

  const byStage = Object.fromEntries(STAGES.map((s) => [s, []]));
  for (const lead of leads) byStage[lead.stage].push(lead);

  function onDragStart(e, lead) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', lead.id);
    setDragId(lead.id);
  }
  function endDrag() {
    setDragId(null);
    setOver(null);
  }
  function onDrop(e, stage) {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    const lead = leads.find((l) => l.id === id);
    endDrag();
    if (lead && lead.stage !== stage) onMove(lead, stage);
  }

  return (
    <div className="board" role="list" aria-label={t('leads.view.board')}>
      {STAGES.map((stage) => {
        const items = byStage[stage];
        const total = sumMinor(items.map((l) => leadValue(l, currency)));
        return (
          <section
            key={stage}
            role="listitem"
            className={`board__col board__col--${STAGE_TONE[stage]}${over === stage ? ' is-over' : ''}`}
            aria-label={t(`stages.${stage}`)}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (over !== stage) setOver(stage);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setOver(null);
            }}
            onDrop={(e) => onDrop(e, stage)}
          >
            <header className="board__head">
              <span className="board__dot" aria-hidden="true" />
              <h2 className="board__title">{t(`stages.${stage}`)}</h2>
              <span className="board__count">{items.length}</span>
              {total > 0 && <bdi className="board__total num">{formatMoney(total, currency, lang)}</bdi>}
            </header>
            {items.length ? (
              <ul className="board__list">
                {items.map((lead) => (
                  <Card
                    key={lead.id}
                    lead={lead}
                    today={today}
                    currency={currency}
                    onOpen={onOpen}
                    draggable={canDrag}
                    onDragStart={onDragStart}
                    onDragEnd={endDrag}
                    dragging={dragId === lead.id}
                  />
                ))}
              </ul>
            ) : (
              <p className="board__empty">{t('leads.empty.column')}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
