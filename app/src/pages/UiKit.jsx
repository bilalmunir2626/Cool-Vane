// UI kit preview: every building block in one page, in English and Arabic.
// Open http://localhost:5173/ui-kit while "npm run dev" is running. It is not included on the live site.
// The sample data below is made up, only to show how things look.
import { useEffect, useState } from 'react';
import { Download, LogOut, Pencil, Plus, Settings, Trash2, UserPlus } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { formatMoney } from '../lib/money.js';
import { PageHeader } from '../components/Ui.jsx';
import { PhoneField, SearchField, SelectField, TextAreaField, TextField } from '../components/Fields.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  Menu,
  Modal,
  Segmented,
  Skeleton,
  SkeletonText,
  useToast,
} from '../components/ui/index.js';

const STATUS = {
  new: { tone: 'blue', en: 'New', ar: 'جديد' },
  contacted: { tone: 'amber', en: 'Contacted', ar: 'تم التواصل' },
  quoted: { tone: 'sky', en: 'Quote sent', ar: 'أُرسل عرض السعر' },
  won: { tone: 'green', en: 'Won', ar: 'تم الاتفاق' },
  lost: { tone: 'neutral', en: 'Lost', ar: 'لم يتم الاتفاق' },
};
const SOURCES = {
  whatsapp: { en: 'WhatsApp', ar: 'واتساب' },
  instagram: { en: 'Instagram', ar: 'إنستغرام' },
  call: { en: 'Phone call', ar: 'مكالمة' },
  google: { en: 'Google', ar: 'جوجل' },
  referral: { en: 'Referral', ar: 'توصية' },
};
const ROWS = [
  { id: 1, name: { en: 'Mohammed Al-Mutairi', ar: 'محمد المطيري' }, phone: '+965 5001 2345', source: 'whatsapp', area: { en: 'Salmiya', ar: 'السالمية' }, status: 'new', value: 180000 },
  { id: 2, name: { en: 'Fatima Al-Kandari', ar: 'فاطمة الكندري' }, phone: '+965 6612 7788', source: 'instagram', area: { en: 'Hawalli', ar: 'حولي' }, status: 'contacted', value: 75500 },
  { id: 3, name: { en: 'Noura Al-Rashidi', ar: 'نورة الرشيدي' }, phone: '+965 9945 1020', source: 'google', area: { en: 'Jabriya', ar: 'الجابرية' }, status: 'quoted', value: 1250000 },
  { id: 4, name: { en: 'Khalid Al-Ajmi', ar: 'خالد العجمي' }, phone: '+965 5550 3344', source: 'call', area: { en: 'Mishref', ar: 'مشرف' }, status: 'won', value: 420000 },
  { id: 5, name: { en: 'Abdullah Al-Enezi', ar: 'عبدالله العنزي' }, phone: '+965 6789 0123', source: 'referral', area: { en: 'Farwaniya', ar: 'الفروانية' }, status: 'lost', value: 60000 },
];

function Section({ title, children }) {
  return (
    <section className="kit-section">
      <h2 className="kit-section__title">{title}</h2>
      <div className="panel">{children}</div>
    </section>
  );
}

export default function UiKit() {
  const { lang } = useI18n();
  const L = (en, ar) => (lang === 'ar' ? ar : en);
  const toast = useToast();

  const [tableState, setTableState] = useState('data');
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState('list');
  const [jobStatus, setJobStatus] = useState('scheduled');
  const [phoneCountry, setPhoneCountry] = useState('KW');
  const [phone, setPhone] = useState('');
  const [skeletonOn, setSkeletonOn] = useState(true);

  // Pretend to load for a moment so the skeleton can be seen.
  useEffect(() => {
    if (tableState !== 'loading') return undefined;
    const id = setTimeout(() => setTableState('data'), 1800);
    return () => clearTimeout(id);
  }, [tableState]);

  const rows = ROWS.filter((r) => `${r.name.en} ${r.name.ar} ${r.phone}`.toLowerCase().includes(query.trim().toLowerCase()));

  const columns = [
    { key: 'name', header: L('Name', 'الاسم'), primary: true, render: (r) => <span className="cell-strong">{r.name[lang]}</span> },
    { key: 'phone', header: L('Phone', 'الهاتف'), render: (r) => <span dir="ltr">{r.phone}</span> },
    { key: 'source', header: L('Source', 'المصدر'), hideOnPhone: true, render: (r) => SOURCES[r.source][lang] },
    { key: 'area', header: L('Area', 'المنطقة'), hideOnPhone: true, render: (r) => r.area[lang] },
    { key: 'status', header: L('Status', 'الحالة'), render: (r) => <Badge tone={STATUS[r.status].tone} dot>{STATUS[r.status][lang]}</Badge> },
    { key: 'value', header: L('Value', 'القيمة'), align: 'end', render: (r) => formatMoney(r.value, 'KWD', lang) },
  ];

  function fakeSave() {
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      setDrawerOpen(false);
      toast.success(L('Lead saved', 'تم حفظ العميل المحتمل'), L('Mohammed Al-Mutairi was added to New.', 'تمت إضافة محمد المطيري إلى الجديد.'));
    }, 1100);
  }
  function fakeDelete() {
    setDeleting(true);
    setTimeout(() => {
      setDeleting(false);
      setConfirmOpen(false);
      toast.info(L('Lead deleted', 'تم حذف العميل المحتمل'));
    }, 900);
  }

  return (
    <div className="kit">
      <PageHeader
        title={L('UI kit', 'مكونات الواجهة')}
        subtitle={L('Every building block of the app in one place. Switch the language at the top to check Arabic.', 'كل مكونات التطبيق في مكان واحد. غيّر اللغة من الأعلى لمراجعة العربية.')}
      />

      <Section title={L('Buttons', 'الأزرار')}>
        <div className="kit-row">
          <Button icon={Plus}>{L('Add lead', 'إضافة عميل محتمل')}</Button>
          <Button variant="cta">{L('Create invoice', 'إنشاء فاتورة')}</Button>
          <Button variant="secondary" icon={Download}>{L('Export', 'تصدير')}</Button>
          <Button variant="ghost" icon={Pencil}>{L('Edit', 'تعديل')}</Button>
          <Button variant="danger" icon={Trash2}>{L('Delete', 'حذف')}</Button>
        </div>
        <div className="kit-row">
          <Button size="sm">{L('Small', 'صغير')}</Button>
          <Button>{L('Medium', 'متوسط')}</Button>
          <Button size="lg">{L('Large', 'كبير')}</Button>
          <Button loading>{L('Saving', 'جارٍ الحفظ')}</Button>
          <Button disabled>{L('Disabled', 'غير متاح')}</Button>
          <Button variant="secondary" icon={Settings} aria-label={L('Settings', 'الإعدادات')} />
        </div>
      </Section>

      <Section title={L('Status labels', 'شارات الحالة')}>
        <div className="kit-row">
          {Object.entries(STATUS).map(([k, s]) => (
            <Badge key={k} tone={s.tone} dot>
              {s[lang]}
            </Badge>
          ))}
          <Badge tone="red">{L('Overdue', 'متأخرة')}</Badge>
        </div>
      </Section>

      <Section title={L('Switches', 'مفاتيح الاختيار')}>
        <div className="kit-row">
          <Segmented
            label={L('View', 'طريقة العرض')}
            value={view}
            onChange={setView}
            options={[
              { value: 'list', label: L('List', 'قائمة') },
              { value: 'board', label: L('Board', 'لوحة') },
              { value: 'calendar', label: L('Calendar', 'تقويم') },
            ]}
          />
        </div>
      </Section>

      <Section title={L('Form fields', 'حقول النماذج')}>
        <div className="kit-grid">
          <TextField label={L('Customer name', 'اسم العميل')} icon={UserPlus} placeholder={L('e.g. Ahmed Al-Ali', 'مثال: أحمد العلي')} />
          <PhoneField label={L('Phone number', 'رقم الهاتف')} country={phoneCountry} onCountryChange={setPhoneCountry} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <SelectField
            label={L('Lead source', 'مصدر العميل')}
            defaultValue=""
            placeholder={L('Choose a source', 'اختر المصدر')}
            options={Object.entries(SOURCES).map(([value, s]) => ({ value, label: s[lang] }))}
          />
          <TextField label={L('Area', 'المنطقة')} error={L('Please fill in this field.', 'يرجى تعبئة هذا الحقل.')} />
          <div className="kit-span">
            <TextAreaField label={L('Notes', 'ملاحظات')} placeholder={L('e.g. Split AC not cooling, 2nd floor', 'مثال: مكيف سبليت لا يبرّد، الطابق الثاني')} />
          </div>
        </div>
      </Section>

      <Section title={L('Table (phones show cards)', 'جدول (يظهر كبطاقات على الجوال)')}>
        <div className="toolbar">
          <div className="toolbar__search">
            <SearchField value={query} onChange={setQuery} placeholder={L('Search name or phone', 'ابحث بالاسم أو الهاتف')} />
          </div>
          <div className="toolbar__actions">
            <Button variant="secondary" size="sm" onClick={() => setTableState('loading')}>
              {L('Show loading', 'عرض التحميل')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setTableState(tableState === 'empty' ? 'data' : 'empty')}>
              {tableState === 'empty' ? L('Show data', 'عرض البيانات') : L('Show empty', 'عرض الحالة الفارغة')}
            </Button>
          </div>
        </div>
        <DataTable
          caption={L('Leads', 'العملاء المحتملون')}
          columns={columns}
          rows={tableState === 'empty' ? [] : rows}
          loading={tableState === 'loading'}
          onRowClick={() => setDrawerOpen(true)}
          empty={
            <EmptyState
              icon={UserPlus}
              title={query ? L('No matching leads', 'لا يوجد عملاء محتملون مطابقون') : L('No leads yet', 'لا يوجد عملاء محتملون بعد')}
              text={L('Add your first enquiry from WhatsApp, a call or Instagram.', 'أضف أول استفسار من واتساب أو مكالمة أو إنستغرام.')}
              action={<Button icon={Plus} onClick={() => setDrawerOpen(true)}>{L('Add lead', 'إضافة عميل محتمل')}</Button>}
            />
          }
        />
      </Section>

      <Section title={L('Panels and pop-ups', 'النوافذ واللوحات')}>
        <p className="kit-note">{L('On a phone these open as a bottom sheet. Drag it down to close.', 'على الجوال تفتح كلوحة من الأسفل، اسحبها للأسفل لإغلاقها.')}</p>
        <div className="kit-row">
          <Button icon={Plus} onClick={() => setDrawerOpen(true)}>{L('Open side panel', 'فتح اللوحة الجانبية')}</Button>
          <Button variant="secondary" onClick={() => setModalOpen(true)}>{L('Open dialog', 'فتح نافذة')}</Button>
          <Button variant="danger" icon={Trash2} onClick={() => setConfirmOpen(true)}>{L('Delete lead', 'حذف العميل المحتمل')}</Button>
          <Menu
            align="start"
            items={[
              { label: L('Edit', 'تعديل'), icon: Pencil, onSelect: () => setDrawerOpen(true) },
              { label: L('Settings', 'الإعدادات'), icon: Settings },
              { divider: true },
              { label: L('Sign out', 'تسجيل الخروج'), icon: LogOut, tone: 'danger', flip: true },
            ]}
            trigger={(props) => (
              <Button variant="secondary" {...props}>
                {L('Open menu', 'فتح القائمة')}
              </Button>
            )}
          />
        </div>
      </Section>

      <Section title={L('Notifications', 'التنبيهات')}>
        <div className="kit-row">
          <Button variant="secondary" onClick={() => toast.success(L('Changes saved', 'تم حفظ التغييرات'))}>{L('Success', 'نجاح')}</Button>
          <Button variant="secondary" onClick={() => toast.error(L('Could not save', 'تعذّر الحفظ'), L('Check your connection and try again.', 'تحقق من الاتصال وحاول مرة أخرى.'))}>{L('Error', 'خطأ')}</Button>
          <Button variant="secondary" onClick={() => toast.info(L('Invoice sent on WhatsApp', 'تم إرسال الفاتورة عبر واتساب'))}>{L('Info', 'معلومة')}</Button>
        </div>
      </Section>

      <Section title={L('Skeleton loading', 'هياكل التحميل')}>
        <div className="kit-row">
          <Button variant="secondary" size="sm" onClick={() => setSkeletonOn((v) => !v)}>
            {skeletonOn ? L('Show content', 'عرض المحتوى') : L('Show skeleton', 'عرض الهيكل')}
          </Button>
        </div>
        <div className="kit-cards">
          {[0, 1, 2].map((i) =>
            skeletonOn ? (
              <div className="kit-card" key={i}>
                <Skeleton width={90} height={12} />
                <Skeleton width={140} height={26} radius={7} style={{ marginTop: 12 }} />
                <div style={{ marginTop: 16 }}>
                  <SkeletonText lines={2} />
                </div>
              </div>
            ) : (
              <div className="kit-card fade-in" key={i}>
                <p className="kit-card__label">{[L('Revenue', 'الإيرادات'), L('Parts cost', 'تكلفة القطع'), L('Net profit', 'صافي الربح')][i]}</p>
                <p className="kit-card__value num">{formatMoney([4850000, 1210250, 1649125][i], 'KWD', lang)}</p>
                <p className="kit-card__text">{L('This month, compared with last month.', 'هذا الشهر مقارنة بالشهر الماضي.')}</p>
              </div>
            ),
          )}
        </div>
      </Section>

      <Drawer
        open={drawerOpen}
        onClose={() => !saving && setDrawerOpen(false)}
        title={L('Add lead', 'إضافة عميل محتمل')}
        description={L('Takes about 10 seconds.', 'يستغرق نحو 10 ثوانٍ.')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)} disabled={saving}>
              {L('Cancel', 'إلغاء')}
            </Button>
            <Button onClick={fakeSave} loading={saving}>
              {L('Save lead', 'حفظ العميل المحتمل')}
            </Button>
          </>
        }
      >
        <div className="form">
          <TextField label={L('Customer name', 'اسم العميل')} icon={UserPlus} defaultValue={L('Mohammed Al-Mutairi', 'محمد المطيري')} />
          <PhoneField label={L('Phone number', 'رقم الهاتف')} country={phoneCountry} onCountryChange={setPhoneCountry} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <SelectField label={L('Lead source', 'مصدر العميل')} defaultValue="whatsapp" options={Object.entries(SOURCES).map(([value, s]) => ({ value, label: s[lang] }))} />
          <TextAreaField label={L('Notes', 'ملاحظات')} rows={4} />
        </div>
      </Drawer>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={L('Change job status', 'تغيير حالة المهمة')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {L('Cancel', 'إلغاء')}
            </Button>
            <Button
              onClick={() => {
                setModalOpen(false);
                toast.success(L('Status updated', 'تم تحديث الحالة'));
              }}
            >
              {L('Update', 'تحديث')}
            </Button>
          </>
        }
      >
        <Segmented
          label={L('Job status', 'حالة المهمة')}
          value={jobStatus}
          onChange={setJobStatus}
          options={[
            { value: 'scheduled', label: L('Scheduled', 'مجدولة') },
            { value: 'progress', label: L('In progress', 'قيد التنفيذ') },
            { value: 'done', label: L('Done', 'مكتملة') },
          ]}
        />
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={fakeDelete}
        loading={deleting}
        tone="danger"
        title={L('Delete this lead?', 'حذف هذا العميل المحتمل؟')}
        message={L('This cannot be undone.', 'لا يمكن التراجع عن هذا الإجراء.')}
        confirmLabel={L('Delete', 'حذف')}
      />
    </div>
  );
}
