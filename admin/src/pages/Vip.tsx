import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete, asList, faNum, faDate } from '../api';
import { Plan, Subscription, Purchase, User } from '../types';
import {
  Loading, EmptyState, ConfirmDialog, Modal, Field, Badge, Switch, inputCls,
} from '../components/ui';
import { useToast } from '../toast';

const emptyPlan = (): Partial<Plan> => ({ name: '', description: '', price: 0, durationDays: 30, active: true });

type Tab = 'plans' | 'subs' | 'purchases';

export default function Vip() {
  const [tab, setTab] = useState<Tab>('plans');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [planModal, setPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [planForm, setPlanForm] = useState<Partial<Plan>>(emptyPlan());
  const [grantModal, setGrantModal] = useState(false);
  const [grantForm, setGrantForm] = useState({ userId: '', planId: '', days: 30, free: false });
  const [deletePlan, setDeletePlan] = useState<Plan | null>(null);
  const [revokeSub, setRevokeSub] = useState<Subscription | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    Promise.all([
      apiGet<Plan[]>('/v1/admin/plans'),
      apiGet<Subscription[]>('/v1/admin/subscriptions'),
      apiGet<Purchase[]>('/v1/admin/purchases'),
      apiGet<User[]>('/v1/admin/users'),
    ])
      .then(([p, s, pu, u]) => {
        setPlans(asList<Plan>(p));
        setSubs(asList<Subscription>(s));
        setPurchases(asList<Purchase>(pu));
        setUsers(asList<User>(u));
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت اطلاعات VIP', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openNewPlan = () => {
    setEditingPlan(null);
    setPlanForm(emptyPlan());
    setPlanModal(true);
  };

  const openEditPlan = (p: Plan) => {
    setEditingPlan(p);
    setPlanForm({ ...p });
    setPlanModal(true);
  };

  const savePlan = async () => {
    if (!String(planForm.name || '').trim()) {
      toast('نام پلن را وارد کنید', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingPlan?.id) {
        await apiPut(`/v1/admin/plans/${editingPlan.id}`, planForm);
        toast('پلن ویرایش شد', 'success');
      } else {
        await apiPost('/v1/admin/plans', planForm);
        toast('پلن ساخته شد', 'success');
      }
      setPlanModal(false);
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره پلن', 'error');
    } finally {
      setSaving(false);
    }
  };

  const togglePlan = async (p: Plan) => {
    try {
      await apiPut(`/v1/admin/plans/${p.id}`, { ...p, active: !p.active });
      setPlans((prev) => prev.map((x) => (x.id === p.id ? { ...x, active: !p.active } : x)));
      toast(!p.active ? 'پلن فعال شد' : 'پلن غیرفعال شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا', 'error');
    }
  };

  const confirmDeletePlan = async () => {
    if (!deletePlan?.id) return;
    try {
      await apiDelete(`/v1/admin/plans/${deletePlan.id}`);
      toast('پلن حذف شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setDeletePlan(null);
  };

  const grant = async () => {
    if (!grantForm.userId || !grantForm.planId) {
      toast('کاربر و پلن را انتخاب کنید', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiPost('/v1/admin/subscriptions', {
        userId: Number(grantForm.userId),
        planId: Number(grantForm.planId),
        days: Number(grantForm.days) || undefined,
        free: grantForm.free,
      });
      toast('اشتراک VIP فعال شد', 'success');
      setGrantModal(false);
      setGrantForm({ userId: '', planId: '', days: 30, free: false });
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در فعال‌سازی اشتراک', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleSub = async (s: Subscription) => {
    try {
      await apiPost(`/v1/admin/subscriptions/${s.id}/${s.active ? 'deactivate' : 'activate'}`);
      setSubs((prev) => prev.map((x) => (x.id === s.id ? { ...x, active: s.active ? 0 : 1 } : x)));
      toast(s.active ? 'اشتراک غیرفعال شد' : 'اشتراک فعال شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا', 'error');
    }
  };

  const confirmRevoke = async () => {
    if (!revokeSub?.id) return;
    try {
      await apiDelete(`/v1/admin/subscriptions/${revokeSub.id}`);
      toast('اشتراک حذف شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setRevokeSub(null);
  };

  if (loading) return <Loading />;

  const tabCls = (t: Tab) =>
    `rounded-lg px-4 py-2 text-sm transition ${
      tab === t ? 'bg-accent text-white font-bold' : 'border border-zinc-700 text-zinc-300 hover:bg-surface2'
    }`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">اشتراک و VIP</h1>
        <div className="flex flex-wrap gap-2">
          <button onClick={openNewPlan} className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700">
            + پلن جدید
          </button>
          <button onClick={() => setGrantModal(true)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            فعال‌سازی VIP برای کاربر
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setTab('plans')} className={tabCls('plans')}>پلن‌های اشتراک ({faNum(plans.length)})</button>
        <button onClick={() => setTab('subs')} className={tabCls('subs')}>اشتراک‌های کاربران ({faNum(subs.length)})</button>
        <button onClick={() => setTab('purchases')} className={tabCls('purchases')}>تاریخچه خریدها ({faNum(purchases.length)})</button>
      </div>

      {tab === 'plans' && (
        plans.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-surface">
            <EmptyState text="هنوز پلنی ساخته نشده است" icon="👑" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="p-3 text-right font-medium">نام پلن</th>
                  <th className="p-3 text-right font-medium">قیمت</th>
                  <th className="p-3 text-right font-medium">مدت (روز)</th>
                  <th className="p-3 text-right font-medium">توضیحات</th>
                  <th className="p-3 text-center font-medium">فعال</th>
                  <th className="p-3 text-center font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                    <td className="p-3 font-medium">{p.name}</td>
                    <td className="p-3 text-zinc-400">{faNum(p.price)} تومان</td>
                    <td className="p-3 text-zinc-400">{faNum(p.durationDays)}</td>
                    <td className="p-3 max-w-[200px] truncate text-zinc-500">{p.description || '—'}</td>
                    <td className="p-3 text-center">
                      <Switch checked={!!p.active} onChange={() => togglePlan(p)} />
                    </td>
                    <td className="p-3">
                      <div className="flex justify-center gap-2">
                        <button onClick={() => openEditPlan(p)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500">
                          ویرایش
                        </button>
                        <button onClick={() => setDeletePlan(p)} className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10">
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'subs' && (
        subs.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-surface">
            <EmptyState text="هنوز اشتراکی ثبت نشده است" icon="⭐" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
            <table className="w-full min-w-[800px] text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="p-3 text-right font-medium">کاربر</th>
                  <th className="p-3 text-right font-medium">پلن</th>
                  <th className="p-3 text-right font-medium">شروع</th>
                  <th className="p-3 text-right font-medium">انقضا</th>
                  <th className="p-3 text-center font-medium">وضعیت</th>
                  <th className="p-3 text-center font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {subs.map((s) => {
                  const expired = s.expiresAt < Date.now();
                  return (
                    <tr key={s.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                      <td className="p-3" dir="ltr">{s.userEmail}</td>
                      <td className="p-3">{s.planName}</td>
                      <td className="p-3 text-zinc-400">{faDate(s.startsAt)}</td>
                      <td className="p-3 text-zinc-400">{faDate(s.expiresAt)}</td>
                      <td className="p-3 text-center">
                        {s.active ? (
                          expired ? <Badge tone="red">منقضی</Badge> : <Badge tone="green">فعال</Badge>
                        ) : (
                          <Badge>غیرفعال</Badge>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex justify-center gap-2">
                          <button
                            onClick={() => toggleSub(s)}
                            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500"
                          >
                            {s.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                          </button>
                          <button
                            onClick={() => setRevokeSub(s)}
                            className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'purchases' && (
        purchases.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-surface">
            <EmptyState text="خریدی ثبت نشده است" icon="🧾" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="p-3 text-right font-medium">کاربر</th>
                  <th className="p-3 text-right font-medium">پلن</th>
                  <th className="p-3 text-right font-medium">مبلغ</th>
                  <th className="p-3 text-right font-medium">وضعیت پرداخت</th>
                  <th className="p-3 text-right font-medium">تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => (
                  <tr key={p.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                    <td className="p-3" dir="ltr">{p.userEmail}</td>
                    <td className="p-3">{p.planName}</td>
                    <td className="p-3 text-zinc-400">{faNum(p.amount)} تومان</td>
                    <td className="p-3 text-center">
                      <Badge tone={p.status === 'paid' ? 'green' : 'default'}>
                        {p.status === 'paid' ? 'پرداخت‌شده' : p.status === 'free' ? 'هزینهٔ رایگان' : p.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-zinc-400">{faDate(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Plan modal */}
      <Modal open={planModal} onClose={() => setPlanModal(false)} title={editingPlan ? 'ویرایش پلن' : 'ساخت پلن اشتراک'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="نام پلن" hint="مثلاً: اشتراک ماهانه">
            <input className={inputCls} value={planForm.name || ''} onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="قیمت (تومان)">
            <input type="number" className={inputCls} dir="ltr" value={planForm.price ?? 0} onChange={(e) => setPlanForm((f) => ({ ...f, price: Number(e.target.value) }))} />
          </Field>
          <Field label="مدت (روز)">
            <input type="number" className={inputCls} dir="ltr" value={planForm.durationDays ?? 30} onChange={(e) => setPlanForm((f) => ({ ...f, durationDays: Number(e.target.value) }))} />
          </Field>
          <Field label="توضیحات">
            <input className={inputCls} value={planForm.description || ''} onChange={(e) => setPlanForm((f) => ({ ...f, description: e.target.value }))} />
          </Field>
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={savePlan} disabled={saving} className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60">
            {saving ? 'در حال ذخیره...' : 'ذخیره'}
          </button>
          <button onClick={() => setPlanModal(false)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-surface2">
            انصراف
          </button>
        </div>
      </Modal>

      {/* Grant VIP modal */}
      <Modal open={grantModal} onClose={() => setGrantModal(false)} title="فعال‌سازی اشتراک VIP">
        <div className="grid grid-cols-1 gap-4">
          <Field label="کاربر">
            <select className={inputCls} value={grantForm.userId} onChange={(e) => setGrantForm((f) => ({ ...f, userId: e.target.value }))}>
              <option value="">— انتخاب کاربر —</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.email} {u.name ? `(${u.name})` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="پلن">
            <select className={inputCls} value={grantForm.planId} onChange={(e) => setGrantForm((f) => ({ ...f, planId: e.target.value }))}>
              <option value="">— انتخاب پلن —</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({faNum(p.durationDays)} روز)</option>
              ))}
            </select>
          </Field>
          <Field label="مدت (روز)" hint="پیش‌فرض: مدت پلن؛ اگر کاربر VIP فعال داشته باشد، از تاریخ انقضای فعلی اضافه می‌شود">
            <input type="number" className={inputCls} dir="ltr" value={grantForm.days} onChange={(e) => setGrantForm((f) => ({ ...f, days: Number(e.target.value) }))} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={grantForm.free}
              onChange={(e) => setGrantForm((f) => ({ ...f, free: e.target.checked }))}
              className="h-4 w-4 accent-red-600"
            />
            بدون پرداخت (اعطای رایگان)
          </label>
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={grant} disabled={saving} className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60">
            {saving ? 'در حال ثبت...' : 'فعال‌سازی'}
          </button>
          <button onClick={() => setGrantModal(false)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-surface2">
            انصراف
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deletePlan}
        title="حذف پلن"
        message={`آیا از حذف پلن «${deletePlan?.name}» مطمئن هستید؟ اشتراک‌های فعال این پلن نیز حذف می‌شوند.`}
        onConfirm={confirmDeletePlan}
        onCancel={() => setDeletePlan(null)}
      />
      <ConfirmDialog
        open={!!revokeSub}
        title="حذف اشتراک"
        message={`آیا از حذف اشتراک VIP «${revokeSub?.userEmail}» مطمئن هستید؟`}
        onConfirm={confirmRevoke}
        onCancel={() => setRevokeSub(null)}
      />
    </div>
  );
}
