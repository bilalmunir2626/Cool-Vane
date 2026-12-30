// Settings > Team: who can sign in, who is still waiting with an invitation, and whose access was turned off.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Pencil, RotateCw, Send, Trash2, UserPlus, UsersRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { SearchField } from '../../components/Fields.jsx';
import ShowAll from '../../components/ShowAll.jsx';
import { Alert, PageHeader } from '../../components/Ui.jsx';
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { shortList } from '../../lib/shortList.js';
import { canManage, matchesMember, sortMembers } from '../../lib/team.js';
import { cancelInvite, passwordLink, renewLink, turnOff, turnOn } from '../../lib/teamApi.js';
import { usePaged } from '../../lib/usePaged.js';
import { useStaff } from '../../lib/useStaff.js';
import { useTeam, useTeamFunction } from '../../lib/useTeam.js';
import { LinkSheet } from './LinkReady.jsx';
import PersonSheet, { TurnOffDialog } from './PersonSheet.jsx';
import { Email, RoleBadge, StillPaid, TeamPerson, useSees, useWhen } from './TeamBits.jsx';
import TeamForm from './TeamForm.jsx';

const SEARCH_FROM = 6; // the search box appears when the team is bigger than this

/** One invitation, or a new-password link, that nobody has used yet. */
function WaitingRow({ invite, staff, mine, busy, onSend, onChange, onRemove }) {
  const { t } = useI18n();
  const when = useWhen();
  const isPassword = invite.kind === 'password';
  let how = t('team.waiting.made', { date: when.day(invite.created_at) });
  if (isPassword) how = t('team.waiting.passwordMade', { date: when.day(invite.created_at) });
  else if (invite.emailed_at) how = t('team.waiting.emailed', { email: invite.email });
  return (
    <li className="team-row">
      <TeamPerson
        name={invite.name}
        staff={staff}
        badges={
          <>
            <RoleBadge role={invite.role} />
            {invite.expired && <Badge tone="amber">{t('team.waiting.stopped')}</Badge>}
          </>
        }
        meta={invite.expired ? how : `${how} · ${t('team.waiting.until', { date: when.time(invite.expires_at) })}`}
      />
      {mine && (
        <span className="team-row__actions">
          <Button size="sm" variant="secondary" icon={Send} loading={busy} onClick={onSend}>
            {t('team.waiting.again')}
          </Button>
          {!isPassword && (
            <button type="button" className="icon-btn" onClick={onChange} aria-label={`${t('team.waiting.change')}: ${invite.name}`} title={t('team.waiting.change')}>
              <Pencil size={16} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onRemove}
            aria-label={`${t(isPassword ? 'team.waiting.removeLink' : 'team.waiting.remove')}: ${invite.name}`}
            title={t(isPassword ? 'team.waiting.removeLink' : 'team.waiting.remove')}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </span>
      )}
    </li>
  );
}

function RowsSkeleton() {
  return (
    <section className="panel" aria-hidden="true">
      <ul className="team-rows">
        {[0, 1, 2].map((i) => (
          <li className="team-row" key={i}>
            <span className="team-person">
              <Skeleton width={36} height={36} radius={999} />
              <span className="team-person__text">
                <Skeleton width={130 + i * 24} height={14} />
                <Skeleton width={180} height={12} />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TeamPage() {
  const { t, lang } = useI18n();
  const { company, user, role: myRole, reloadMembership } = useAuth();
  const toast = useToast();
  const sees = useSees();
  const when = useWhen();
  const team = useTeam({ live: true });
  const staff = useStaff();
  const system = useTeamFunction();
  const canEmail = system ? system.email : true;
  const ready = team.ready && staff.ready;
  const failed = !ready && (team.error || staff.error);
  const { members, invites, reload } = team;
  const reloadStaff = staff.reload;

  const [params, setParams] = useSearchParams();
  const [retrying, setRetrying] = useState(false);
  const [query, setQuery] = useState('');
  const [freshId, setFreshId] = useState(null);
  const [allInvites, setAllInvites] = useState(false);
  const [allOff, setAllOff] = useState(false);
  const [form, setForm] = useState({ open: false, replaces: null });
  const [link, setLink] = useState({ open: false, invite: null });
  const [linkBusy, setLinkBusy] = useState(null); // the invitation or person a link is being made for
  const [detail, setDetail] = useState({ open: false, id: null });
  const [removeAsk, setRemoveAsk] = useState({ open: false, invite: null, busy: false });
  const [offAsk, setOffAsk] = useState({ open: false, person: null, busy: false });
  const [turningOn, setTurningOn] = useState(null);

  const refresh = useCallback(async () => {
    const [latest] = await Promise.all([reload(), reloadStaff()]);
    return latest;
  }, [reload, reloadStaff]);
  // Settings may have loaded the team a while ago: show it, and fetch the latest quietly.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Someone opened their link while this page was open: say so, and let their row glow.
  const before = useRef(null);
  useEffect(() => {
    if (!team.ready) return;
    const known = before.current;
    before.current = new Set(members.filter((m) => !m.turned_off_at).map((m) => m.user_id));
    if (!known) return;
    const joined = members.filter((m) => !m.turned_off_at && !known.has(m.user_id) && Date.now() - new Date(m.joined_at) < 10 * 60_000);
    if (joined.length === 0) return;
    joined.forEach((m) => toast.success(t('team.joined', { name: m.name || m.email })));
    setFreshId(joined[0].user_id);
    reloadStaff();
  }, [team.ready, members]); // eslint-disable-line react-hooks/exhaustive-deps

  // Link from the technicians on the calendar: /settings/team?person=…
  useEffect(() => {
    const id = params.get('person');
    if (!id || !ready) return;
    setParams({}, { replace: true });
    if (members.some((m) => m.user_id === id)) setDetail({ open: true, id });
  }, [params, setParams, ready, members]);

  const openAdd = useCallback(() => setForm({ open: true, replaces: null }), []);
  const anyPanelOpen = form.open || link.open || detail.open || removeAsk.open || offAsk.open;
  useEffect(() => {
    if (!ready) return undefined;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ready, anyPanelOpen, openAdd]);

  const active = useMemo(() => sortMembers(members.filter((m) => !m.turned_off_at), user?.id, lang), [members, user?.id, lang]);
  const off = useMemo(() => members.filter((m) => m.turned_off_at).sort((a, b) => b.turned_off_at.localeCompare(a.turned_off_at)), [members]);
  const rows = useMemo(() => active.filter((m) => matchesMember(m, query)), [active, query]);
  const paged = usePaged(rows, { list: 'team', resetKey: query, revealId: freshId, rowKey: 'user_id' });
  const person = members.find((m) => m.user_id === detail.id) || null;
  const nameOf = (m) => m.name || m.email || t('team.noName');

  /** Makes or renews a link, and opens the panel to send it. */
  async function openLink(id, make) {
    setLinkBusy(id);
    try {
      setLink({ open: true, invite: await make() });
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
    setLinkBusy(null);
    reload();
  }

  async function confirmRemove() {
    const { invite } = removeAsk;
    setRemoveAsk((s) => ({ ...s, busy: true }));
    try {
      await cancelInvite(invite.id);
      toast.success(t('team.waiting.removed', { name: invite.name }));
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
    await reload();
    setRemoveAsk((s) => ({ ...s, open: false, busy: false }));
  }

  async function confirmOff({ offCalendar }) {
    const { person: who } = offAsk;
    setOffAsk((s) => ({ ...s, busy: true }));
    try {
      await turnOff(company.id, who.user_id);
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      await reload();
      setOffAsk((s) => ({ ...s, busy: false }));
      return;
    }
    if (offCalendar) {
      try {
        await staff.update(who.staff_id, { active: false });
      } catch (err) {
        toast.error(t('payroll.remove.calendarFailed', { name: nameOf(who) }), t(errorKey(err)));
      }
    }
    toast.success(t('team.turnOff.done', { name: nameOf(who) }));
    await reload();
    setOffAsk((s) => ({ ...s, open: false, busy: false }));
    setDetail((s) => ({ ...s, open: false }));
  }

  async function confirmOn(who) {
    setTurningOn(who.user_id);
    try {
      await turnOn(company.id, who.user_id);
      toast.success(t('team.off.isOn', { name: nameOf(who) }));
      setFreshId(who.user_id);
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
    await reload();
    setTurningOn(null);
  }

  const header = (
    <>
      <Link to="/settings" className="team-back">
        <ChevronLeft size={17} className="flip-rtl" aria-hidden="true" />
        {t('nav.settings')}
      </Link>
      <div className="leads-head">
        <PageHeader title={t('team.title')} subtitle={t('team.subtitle', { company: company.name })}>
          <Button variant="cta" icon={UserPlus} onClick={openAdd} disabled={!ready} title={t('team.shortcut')} aria-keyshortcuts="n">
            {t('team.add')}
          </Button>
        </PageHeader>
      </div>
    </>
  );

  if (failed) {
    return (
      <>
        {header}
        <EmptyState
          icon={UsersRound}
          title={t('team.loadFailed')}
          text={t(errorKey(failed))}
          action={
            <Button
              variant="secondary"
              icon={RotateCw}
              loading={retrying}
              onClick={async () => {
                setRetrying(true);
                await refresh();
                setRetrying(false);
              }}
            >
              {t('common.tryAgain')}
            </Button>
          }
        />
      </>
    );
  }
  if (!ready) {
    return (
      <>
        {header}
        <RowsSkeleton />
      </>
    );
  }

  const columns = [
    {
      key: 'person',
      header: t('team.columns.person'),
      primary: true,
      render: (m) => <TeamPerson name={nameOf(m)} meta={<Email address={m.email} />} staff={staff.byId.get(m.staff_id)} you={m.user_id === user?.id} />,
    },
    { key: 'role', header: t('team.columns.role'), render: (m) => <RoleBadge role={m.role} /> },
    { key: 'sees', header: t('team.columns.sees'), render: (m) => sees(m) },
    { key: 'joined', header: t('team.columns.joined'), hideOnPhone: true, render: (m) => when.day(m.joined_at) },
  ];
  const shownInvites = allInvites ? invites : shortList(invites);
  const shownOff = allOff ? off : shortList(off);

  return (
    <>
      {header}
      {createPortal(
        <button type="button" className="fab" onClick={openAdd} aria-label={t('team.add')}>
          <UserPlus size={24} strokeWidth={2.1} aria-hidden="true" />
        </button>,
        document.body,
      )}

      <div className="stack team-page fade-in">
        {system && !system.found && <Alert kind="info">{t('team.setup.noFunction')}</Alert>}

        {invites.length > 0 && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">
                {t('team.waiting.title')} <span className="team-count num">{invites.length}</span>
              </h2>
            </div>
            <ul className="team-rows">
              {shownInvites.map((invite) => (
                <WaitingRow
                  key={invite.id}
                  invite={invite}
                  staff={staff.byId.get(invite.staff_id)}
                  mine={canManage(myRole, invite.role)}
                  busy={linkBusy === invite.id}
                  onSend={() => openLink(invite.id, () => renewLink(invite.id))}
                  onChange={() => setForm({ open: true, replaces: invite })}
                  onRemove={() => setRemoveAsk({ open: true, invite, busy: false })}
                />
              ))}
            </ul>
            <ShowAll total={invites.length} open={allInvites} onChange={setAllInvites} />
          </section>
        )}

        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">
              {t('team.people')} <span className="team-count num">{active.length}</span>
            </h2>
          </div>
          {active.length > SEARCH_FROM && <SearchField value={query} onChange={setQuery} placeholder={t('team.searchPlaceholder')} />}
          <div className="leads-list list-top" ref={paged.topRef}>
            <DataTable
              caption={t('team.people')}
              columns={columns}
              rows={paged.rows}
              rowKey="user_id"
              onRowClick={(m) => setDetail({ open: true, id: m.user_id })}
              rowClassName={(m) => (m.user_id === freshId ? 'is-fresh' : undefined)}
              empty={
                <EmptyState
                  compact
                  icon={UsersRound}
                  title={t('team.noMatchTitle')}
                  text={t('team.noMatchText')}
                  action={
                    <Button variant="secondary" onClick={() => setQuery('')}>
                      {t('leads.empty.clearFilters')}
                    </Button>
                  }
                />
              }
            />
            <Pagination paging={paged} />
          </div>
          {active.length === 1 && invites.length === 0 && (
            <EmptyState
              compact
              icon={UserPlus}
              title={t('team.onlyYouTitle')}
              text={t('team.onlyYouText')}
              action={
                <Button icon={UserPlus} onClick={openAdd}>
                  {t('team.add')}
                </Button>
              }
            />
          )}
        </section>

        {off.length > 0 && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">
                {t('team.off.title')} <span className="team-count num">{off.length}</span>
              </h2>
            </div>
            <p className="field__hint">{t('team.off.hint')}</p>
            <ul className="team-rows">
              {shownOff.map((m) => (
                <li className="team-row is-off" key={m.user_id}>
                  <TeamPerson
                    name={nameOf(m)}
                    staff={staff.byId.get(m.staff_id)}
                    badges={<RoleBadge role={m.role} />}
                    meta={
                      <>
                        <Email address={m.email} /> · {t('team.off.since', { date: when.day(m.turned_off_at) })}
                      </>
                    }
                  >
                    {m.staff_id && <StillPaid staffId={m.staff_id} className="staff-row__paid" />}
                  </TeamPerson>
                  {canManage(myRole, m.role) && (
                    <span className="team-row__actions">
                      <Button size="sm" variant="secondary" loading={turningOn === m.user_id} onClick={() => confirmOn(m)}>
                        {t('team.off.on')}
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <ShowAll total={off.length} open={allOff} onChange={setAllOff} />
          </section>
        )}
      </div>

      <TeamForm
        open={form.open}
        replaces={form.replaces}
        team={team}
        staff={staff.items}
        canEmail={canEmail}
        onClose={() => setForm((s) => ({ ...s, open: false }))}
        onMade={refresh}
      />
      <PersonSheet
        open={detail.open && Boolean(person)}
        person={person}
        team={team}
        staff={staff.items}
        linkBusy={linkBusy === detail.id}
        onClose={() => setDetail((s) => ({ ...s, open: false }))}
        onChanged={async () => {
          if (person?.user_id === user?.id) reloadMembership(); // your own name in the menu
          return refresh();
        }}
        onPassword={(m) => openLink(m.user_id, () => passwordLink(company.id, m.user_id, lang))}
        onTurnOff={(m) => setOffAsk({ open: true, person: m, busy: false })}
      />
      <LinkSheet open={link.open} invite={link.invite} canEmail={canEmail} onClose={() => setLink((s) => ({ ...s, open: false }))} onChanged={reload} />
      <TurnOffDialog
        open={offAsk.open}
        person={offAsk.person}
        staff={staff.items}
        busy={offAsk.busy}
        onClose={() => setOffAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmOff}
      />
      <ConfirmDialog
        open={removeAsk.open}
        onClose={() => setRemoveAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmRemove}
        loading={removeAsk.busy}
        tone="danger"
        title={removeAsk.invite ? t(removeAsk.invite.kind === 'password' ? 'team.waiting.removeLinkTitle' : 'team.waiting.removeTitle', { name: removeAsk.invite.name }) : ''}
        message={t('team.waiting.removeText')}
        confirmLabel={removeAsk.invite ? t(removeAsk.invite.kind === 'password' ? 'team.waiting.removeLink' : 'team.waiting.remove') : ''}
      />
    </>
  );
}
