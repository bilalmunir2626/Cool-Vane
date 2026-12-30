// One expense: when it was paid, which month's profit it came off, and to whom it went.
import { Link } from 'react-router-dom';
import { ArrowRight, CopyPlus, Pencil, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { monthOf } from '../../lib/months.js';
import { formatDateKey, formatDateTime } from '../../lib/time.js';
import { useTeamNames } from '../../lib/useTeamNames.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import { CategoryIcon, DayTile, WhenItCounts } from './ExpenseBits.jsx';

export default function ExpenseDetails({ open, expense, names, today, canDelete, canSeeProfit, onClose, onEdit, onAgain, onDelete }) {
  const { t, lang } = useI18n();
  const { timeZone, monthStart } = useAuth();
  const show = useShow();
  const addedBy = useTeamNames([expense?.createdBy])(expense?.createdBy);
  if (!expense) return null;

  const month = monthOf(expense.spentOn, monthStart);
  const facts = [
    expense.source && ['expenses.fields.source', names.source(expense)],
    expense.paidTo && ['expenses.fields.paidTo', expense.paidTo],
    expense.createdAt && ['expenses.addedOn', formatDateTime(expense.createdAt, timeZone, lang, { day: 'numeric', month: 'long', year: 'numeric' })],
    addedBy && ['expenses.addedBy', addedBy],
  ].filter(Boolean);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        <span className="exp-title">
          <CategoryIcon category={expense.category} size={18} />
          <span>{names.category(expense)}</span>
        </span>
      }
      footer={
        <>
          {canDelete && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Trash2} onClick={() => onDelete(expense)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" icon={CopyPlus} onClick={() => onAgain(expense)}>
            {t('expenses.again')}
          </Button>
          <Button variant="secondary" icon={Pencil} onClick={() => onEdit(expense)}>
            {t('common.edit')}
          </Button>
        </>
      }
    >
      <div className="lead-detail">
        <div className="exp-hero">
          <DayTile day={expense.spentOn} className="day-tile--big" />
          <div className="exp-hero__text">
            <span className="exp-hero__amount num">
              <bdi>{show.money(expense.amount)}</bdi>
            </span>
            <span className="exp-hero__date">{formatDateKey(expense.spentOn, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </div>
        </div>
        <div className="exp-hero__when">
          <WhenItCounts day={expense.spentOn} today={today} done />
          {canSeeProfit && expense.spentOn <= today && (
            <Link className="exp-hero__link" to={`/?month=${month}`}>
              {t('expenses.seeProfit')}
              <ArrowRight size={15} className="flip-rtl" aria-hidden="true" />
            </Link>
          )}
        </div>
        <dl className="exp-facts">
          {facts.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {expense.note && (
          <div className="lead-detail__notes">
            <p className="lead-detail__sublabel">{t('expenses.fields.note')}</p>
            <p>{expense.note}</p>
          </div>
        )}
      </div>
    </Drawer>
  );
}
