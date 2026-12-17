import { useEffect, useMemo, useState } from "react";
import { CheckSquare, Save, ShieldCheck, UserCog } from "lucide-react";

type CompanyUser = {
  id: string;
  email: string;
  username: string;
  role: string;
  status: string;
  permissions?: Record<string, boolean>;
};

type PermissionItem = { key: string; label: string };
type PermissionGroup = { title: string; items: PermissionItem[] };

const groups: PermissionGroup[] = [
  { title: "الرئيسية والمعدات", items: [
    { key: "dashboard.view", label: "عرض الرئيسية" },
    { key: "equipment.view", label: "عرض المعدات" },
    { key: "equipment.manage", label: "إضافة وتعديل المعدات وخطط الصيانة" },
    { key: "equipment.delete", label: "حذف المعدات" },
  ]},
  { title: "الصيانة وأوامر العمل", items: [
    { key: "maintenance.update", label: "تحديث مهام الصيانة وتسجيل التنفيذ" },
    { key: "maintenance.manage", label: "إدارة خطط ومهام الصيانة" },
    { key: "maintenance.approve", label: "اعتماد الصيانة وإغلاق المهام" },
    { key: "faults.manage", label: "إدارة سجلات الأعطال والورديات" },
    { key: "dailyLogs.manage", label: "إدارة سجلات العمل اليومي" },
  ]},
  { title: "المخازن والمشتريات", items: [
    { key: "warehouse.view", label: "عرض المخزون والحركات" },
    { key: "warehouse.manage", label: "إدارة الأصناف والأرصدة والمخازن" },
    { key: "warehouse.issue", label: "إنشاء طلبات الصرف" },
    { key: "warehouse.issue.approve", label: "اعتماد وتنفيذ طلبات الصرف" },
    { key: "warehouse.purchase", label: "إنشاء وإدارة طلبات الشراء" },
    { key: "warehouse.receive", label: "استلام المشتريات وإضافتها للمخزون" },
    { key: "warehouse.delete", label: "حذف الأصناف والسجلات المخزنية" },
  ]},
  { title: "الإدارة والتقارير", items: [
    { key: "approvals.manage", label: "إدارة الاعتمادات" },
    { key: "users.manage", label: "إدارة المستخدمين" },
    { key: "permissions.manage", label: "إدارة صلاحيات المستخدمين" },
    { key: "expenses.manage", label: "إدارة مصروفات المعدات" },
    { key: "messages.use", label: "استخدام المراسلات" },
    { key: "reports.view", label: "عرض التقارير" },
    { key: "reports.print", label: "طباعة وتصدير التقارير" },
    { key: "design.manage", label: "تخصيص تصميم التطبيق" },
  ]},
];

export default function PermissionsCenter({ users, onSave }: {
  users: CompanyUser[];
  onSave: (uid: string, permissions: Record<string, boolean>) => Promise<void>;
}) {
  const activeUsers = useMemo(() => users.filter(user => user.status === "active"), [users]);
  const [selectedUid, setSelectedUid] = useState("");
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!activeUsers.some(user => user.id === selectedUid)) {
      setSelectedUid(activeUsers[0]?.id || "");
    }
  }, [activeUsers, selectedUid]);

  const selected = activeUsers.find(user => user.id === selectedUid);

  useEffect(() => {
    setDraft(selected?.permissions ? { ...selected.permissions } : {});
    setMessage("");
  }, [selectedUid, selected?.permissions]);

  const allKeys = groups.flatMap(group => group.items.map(item => item.key));
  const enabledCount = allKeys.filter(key => draft[key] === true).length;

  const setAll = (value: boolean) => {
    setDraft(Object.fromEntries(allKeys.map(key => [key, value])));
    setMessage("");
  };

  const toggle = (key: string, value: boolean) => {
    setDraft(current => ({ ...current, [key]: value }));
    setMessage("");
  };

  const save = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const normalized = Object.fromEntries(allKeys.map(key => [key, draft[key] === true]));
      await onSave(selected.id, normalized);
      setMessage("تم حفظ الصلاحيات في Firebase بنجاح.");
    } catch (error) {
      console.error("تعذر حفظ صلاحيات المستخدم", error);
      setMessage("تعذر الحفظ في Firebase. تحقق من الاتصال وصلاحية المدير ثم أعد المحاولة.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>إدارة صلاحيات الموظفين</h3>
          <p>اختر المستخدم وحدد الصلاحيات التي يحتاجها. المدير العام والمدير المفوض يحتفظان بصلاحيات الإدارة العليا.</p>
        </div>
        <ShieldCheck />
      </div>

      <label className="field">
        المستخدم
        <select value={selectedUid} onChange={event => setSelectedUid(event.target.value)}>
          {activeUsers.length === 0 && <option value="">لا يوجد مستخدمون نشطون</option>}
          {activeUsers.map(user => (
            <option key={user.id} value={user.id}>
              {(user.username || user.email || user.id) + " — " + user.role}
            </option>
          ))}
        </select>
      </label>

      {selected ? (
        <>
          <div className="backup-actions">
            <button type="button" className="secondary" onClick={() => setAll(true)}><CheckSquare size={16} /> منح جميع الصلاحيات</button>
            <button type="button" className="secondary" onClick={() => setAll(false)}>إلغاء جميع الصلاحيات</button>
            <span className="hint">{enabledCount} من {allKeys.length} صلاحية محددة</span>
          </div>

          <div className="permissions-grid">
            {groups.map(group => (
              <section className="permission-group" key={group.title}>
                <h4>{group.title}</h4>
                {group.items.map(item => (
                  <label className="permission-row" key={item.key}>
                    <input
                      type="checkbox"
                      checked={draft[item.key] === true}
                      onChange={event => toggle(item.key, event.target.checked)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </section>
            ))}
          </div>

          <div className="backup-actions">
            <button type="button" className="primary" onClick={save} disabled={saving}>
              <Save size={16} /> {saving ? "جارٍ حفظ الصلاحيات..." : "حفظ صلاحيات المستخدم"}
            </button>
            <span className="hint">{selected.email}</span>
          </div>
          {message && <p className={message.startsWith("تم") ? "success-message" : "login-error"} role="status">{message}</p>}
          <p className="hint">ملاحظة: صلاحيات المدير العام والمدير المفوض لا يمكن سحبها من هذه الشاشة. تغييرات الصلاحيات تحفظ في ملف المستخدم السحابي.</p>
        </>
      ) : (
        <div className="empty"><UserCog /> لا توجد حسابات نشطة لإدارة صلاحياتها.</div>
      )}
    </section>
  );
}
