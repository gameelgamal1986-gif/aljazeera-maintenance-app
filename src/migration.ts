import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "./db";
import { firebaseAuth, firestore } from "./firebase";
import type { Equipment, MaintenancePlanRecord, MaintenanceTask } from "./types";

type RawRecord = Record<string, unknown> & { id: string };

const hiddenIds = new Set(["FREEZER-01-B", "FhB7Ke8id50dAhFQWecx", "freezer_1_A", "freezer_1_B"]);
const now = () => new Date().toISOString();
const stringValue = (...values: unknown[]): string => {
  const value = values.find(v => v !== undefined && v !== null && String(v).trim() !== "");
  return value === undefined ? "" : String(value).trim();
};
const safeCode = (raw: RawRecord) => stringValue(raw.equipment_number, raw.equipmentNumber, raw.code, raw.id);

function mapEquipment(raw: RawRecord): Equipment {
  const code = safeCode(raw) || raw.id;
  const name = stringValue(raw.equipment_name, raw.equipmentName, raw.name, raw.id);
  const rawStatus = stringValue(raw.status).toLowerCase();
  const hidden = hiddenIds.has(raw.id) || hiddenIds.has(code) ||
    raw.hidden === true || raw.isHidden === true || raw.archived === true;
  return {
    code, name,
    category: stringValue(raw.equipment_type, raw.equipmentType, raw.category) || "غير مصنف",
    manufacturer: stringValue(raw.compressor_brand, raw.manufacturer, raw.brand) || undefined,
    model: stringValue(raw.compressor_model, raw.compressorModel, raw.model) || undefined,
    refrigerant: stringValue(raw.refrigerant_type, raw.refrigerant, raw.gas) || undefined,
    location: stringValue(raw.location) || undefined,
    notes: stringValue(raw.notes, raw.description) || undefined,
    status: hidden ? "hidden" : (["inactive", "out of service", "maintenance"].includes(rawStatus) ? "out_of_service" : "active"),
    updatedAt: now(), syncState: "synced",
    sourceDocumentId: raw.id, sourceData: raw
  };
}

function isTaskDocument(raw: RawRecord, referencedIds: Set<string>) {
  return referencedIds.has(raw.id) || (Array.isArray(raw.tasks) && !raw.planName && !raw.planDescription);
}
function normalizeTaskItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(item => {
    if (typeof item === "string") return item.trim();
    if (item && typeof item === "object") {
      const row = item as Record<string, unknown>;
      return stringValue(row.tasks, row.description, row.title, row.task, row.name);
    }
    return "";
  }).filter(Boolean);
}
function isIceFactoryPlan(plan: RawRecord, taskItems: string[]) {
  const text = [plan.planName, plan.description, plan.planDescription, ...taskItems].map(v => String(v ?? "")).join(" ").toLowerCase();
  return text.includes("مصنع الثلج") || text.includes("ice factory") || text.includes("s ab roe cmo-24".replaceAll(" ", "")) || text.includes("cmo-24");
}

export async function renderFirebaseMigrationPanel(target: HTMLElement, refresh: () => Promise<void>) {
  const panel = document.createElement("section");
  panel.className = "backup-panel";
  const heading = document.createElement("h2");
  heading.textContent = "استيراد البيانات القديمة من Firebase";
  const info = document.createElement("p");
  info.className = "muted";
  info.textContent = "يسحب المعدات وخطط الصيانة إلى الهاتف فقط. لا يغيّر أو يحذف أي سجل في Firebase.";
  const email = document.createElement("input");
  email.type = "email"; email.autocomplete = "username"; email.placeholder = "البريد الإلكتروني";
  email.value = "gameelgamal86@gmail.com";
  email.setAttribute("aria-label", "البريد الإلكتروني");
  const password = document.createElement("input");
  password.type = "password"; password.autocomplete = "current-password"; password.placeholder = "كلمة مرور Firebase";
  password.setAttribute("aria-label", "كلمة المرور");
  const button = document.createElement("button");
  button.type = "button"; button.className = "primary-button"; button.textContent = "الاتصال واستيراد البيانات";
  const status = document.createElement("p");
  status.className = "form-message"; status.setAttribute("role", "status");
  const counts = document.createElement("p");
  counts.className = "muted";
  counts.textContent = "سيتم عرض أعداد السجلات بعد انتهاء الاستيراد.";
  button.addEventListener("click", async () => {
    const userEmail = email.value.trim();
    const userPassword = password.value;
    if (!userEmail || !userPassword) { status.textContent = "أدخل البريد الإلكتروني وكلمة المرور داخل التطبيق."; return; }
    button.disabled = true; status.textContent = "جارٍ تسجيل الدخول والتحقق من الصلاحية...";
    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth, userEmail, userPassword);
      const profileSnap = await getDoc(doc(firestore, "users", credential.user.uid));
      if (!profileSnap.exists()) throw new Error("ملف المستخدم غير موجود في مجموعة users.");
      const profile = profileSnap.data();
      if (profile.status !== "active" || !["admin", "manager", "supervisor"].includes(String(profile.role))) {
        throw new Error("الحساب غير مفعل أو لا يملك صلاحية استيراد البيانات.");
      }
      status.textContent = "تم التحقق. جارٍ قراءة سجلات Firebase...";
      const [equipmentSnap, plansSnap] = await Promise.all([
        getDocs(collection(firestore, "equipment")),
        getDocs(collection(firestore, "maintenancePlans"))
      ]);
      const equipmentRows: RawRecord[] = equipmentSnap.docs.map(s => ({ id: s.id, ...s.data() }));
      const planRows: RawRecord[] = plansSnap.docs.map(s => ({ id: s.id, ...s.data() }));
      const referencedIds = new Set(planRows.map(p => stringValue(p.tasksDocumentId)).filter(Boolean));
      const planMetadata = planRows.filter(p => !isTaskDocument(p, referencedIds));
      const taskDocs = new Map(planRows.map(p => [p.id, p]));
      const stamp = now();
      status.textContent = "تمت القراءة. جارٍ حفظ نسخة المصدر والبيانات محلياً...";
      let importedEquipment = 0, importedTasks = 0;
      await db.transaction("rw", [db.equipment, db.maintenancePlans, db.maintenanceTasks], async () => {
        for (const raw of equipmentRows) {
          const record = mapEquipment(raw);
          const existing = await db.equipment.where("code").equals(record.code).first();
          if (existing?.id !== undefined) await db.equipment.update(existing.id, { ...record, id: existing.id });
          else await db.equipment.add(record);
          importedEquipment++;
        }
        for (const raw of planRows) {
          const referencedBy = planMetadata.find(p => stringValue(p.tasksDocumentId) === raw.id);
          const owner = referencedBy ?? raw;
          const sourceId = raw.id;
          const equipmentCode = stringValue(owner.equipmentNumber, owner.equipment_number, owner.equipmentId, raw.equipmentNumber, raw.equipmentId);
          const planRecord: MaintenancePlanRecord = {
            sourceDocumentId: sourceId,
            kind: isTaskDocument(raw, referencedIds) ? "taskDocument" : "plan",
            equipmentCode: equipmentCode || undefined,
            title: stringValue(owner.planName, owner.equipmentName, owner.equipment_name, owner.id),
            frequency: stringValue(owner.frequency, owner.maintenanceFrequency, owner.month) || undefined,
            status: stringValue(owner.planStatus, owner.status) || undefined,
            sourceData: raw, importedAt: stamp
          };
          await db.maintenancePlans.put(planRecord);
        }
        for (const plan of planMetadata) {
          const linkedId = stringValue(plan.tasksDocumentId);
          const linked = linkedId ? taskDocs.get(linkedId) : undefined;
          const items = normalizeTaskItems(linked?.tasks ?? plan.tasks);
          let equipmentCode = stringValue(plan.equipmentNumber, plan.equipment_number, plan.equipmentId);
          const icePlan = isIceFactoryPlan(plan, items);
          if (icePlan) {
            const iceEquipment = equipmentRows.find(e => /مصنع الثلج|ice factory/i.test(stringValue(e.equipment_name, e.equipmentName, e.name)) || /ICE-01/i.test(safeCode(e)));
            if (iceEquipment) equipmentCode = safeCode(iceEquipment);
            else if (!equipmentCode) equipmentCode = "ICE-01";
          }
          const dueDate = new Date().toISOString().slice(0, 10);
          for (let index = 0; index < items.length; index++) {
            const title = items[index];
            const sourceKey = `${plan.id}:${linkedId || "inline"}:${index}`;
            const task: MaintenanceTask = {
              equipmentCode: equipmentCode || "UNLINKED",
              title, dueDate, status: "scheduled",
              assignedTo: stringValue(plan.assignedTo) || undefined,
              notes: icePlan && stringValue(plan.equipmentId) === "FREEZER-02"
                ? "استيراد محلي: توجد مخالفة في ربط المستند القديم؛ اسم الخطة ومهامها تخص مصنع الثلج. لم يتم تعديل Firebase."
                : `مستورد من خطة Firebase: ${stringValue(plan.planName, plan.id)}`,
              updatedAt: stamp, syncState: "synced",
              sourceKey, sourceDocumentId: linkedId || plan.id
            };
            const existing = await db.maintenanceTasks.where("sourceKey").equals(sourceKey).first();
            if (existing?.id !== undefined) await db.maintenanceTasks.update(existing.id, { ...task, id: existing.id });
            else await db.maintenanceTasks.add(task);
            importedTasks++;
          }
        }
      });
      password.value = "";
      counts.textContent = `المعدات المقروءة: ${equipmentRows.length} | مستندات الخطط المحفوظة: ${planRows.length} | بنود الصيانة المستوردة: ${importedTasks}`;
      status.textContent = `اكتمل الاستيراد المحلي. تم حفظ ${importedEquipment} معدة و${importedTasks} بند صيانة. بيانات Firebase لم تتغير.`;
      await refresh();
      await signOut(firebaseAuth);
    } catch (error) {
      console.error("Firebase migration failed", error);
      status.textContent = error instanceof Error ? `فشل الاستيراد: ${error.message}` : "فشل الاستيراد. تحقق من الاتصال والصلاحيات.";
      password.value = "";
      try { await signOut(firebaseAuth); } catch { /* no active session */ }
    } finally { button.disabled = false; }
  });
  panel.append(heading, info, email, password, button, counts, status);
  target.append(panel);
}
