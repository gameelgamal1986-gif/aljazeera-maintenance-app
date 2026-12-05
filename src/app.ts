import { db } from "./db";
import type { Equipment, MaintenanceTask, SparePart, StockMovement, SyncQueueItem } from "./types";
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { renderFirebaseMigrationPanel } from "./migration";

interface AppOptions {
  platform: string;
  refreshCounts: () => Promise<{ equipment: number; tasks: number; parts: number; pending: number }>;
}

type Section = "dashboard" | "equipment" | "maintenance" | "inventory" | "reports";

const labels: Record<Section, string> = {
  dashboard: "الرئيسية",
  equipment: "المعدات",
  maintenance: "الصيانة الوقائية",
  inventory: "مخزن قطع الغيار",
  reports: "التقارير"
};

export function renderApp(options: AppOptions) {
  const root = document.querySelector<HTMLDivElement>("#app");
  if (!root) return;

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand-mark" aria-hidden="true">ج</div>
        <div class="brand-copy"><strong>الجزيرة للصيانة</strong><span>إدارة الصيانة والمعدات</span></div>
        <span class="connection"><i></i> يعمل محلياً</span>
      </header>
      <main class="main-content">
        <section class="welcome">
          <p class="eyebrow">شركة الجزيرة للموارد البحرية</p>
          <h1 id="page-title">لوحة التحكم</h1>
          <p>متابعة المعدات والصيانة وقطع الغيار من مكان واحد.</p>
        </section>
        <section id="page-content" aria-live="polite"></section>
      </main>
      <nav class="bottom-nav" aria-label="التنقل الرئيسي">
        ${(Object.keys(labels) as Section[]).map((key) => `
          <button class="nav-item ${key === "dashboard" ? "active" : ""}" data-section="${key}" type="button">
            <span class="nav-symbol">${navSymbol(key)}</span><span>${labels[key]}</span>
          </button>`).join("")}
      </nav>
      <footer class="app-footer">نسخة تأسيسية — البيانات تحفظ على هذا الجهاز</footer>
    </div>`;

  root.querySelectorAll<HTMLButtonElement>("[data-section]").forEach((button) => {
    button.addEventListener("click", () => {
      root.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      const section = button.dataset.section as Section;
      const title = root.querySelector<HTMLElement>("#page-title");
      if (title) title.textContent = section === "dashboard" ? "لوحة التحكم" : labels[section];
      void showSection(section, options);
    });
  });

  void showSection("dashboard", options);
  root.dataset.platform = options.platform;
}

function navSymbol(section: Section): string {
  const symbols: Record<Section, string> = {
    dashboard: "⌂", equipment: "⚙", maintenance: "▣", inventory: "▤", reports: "▥"
  };
  return symbols[section];
}

async function showSection(section: Section, options: AppOptions) {
  const target = document.querySelector<HTMLElement>("#page-content");
  if (!target) return;

  if (section === "dashboard") {
    const counts = await options.refreshCounts();
    target.replaceChildren();
    const grid = document.createElement("div");
    grid.className = "stats-grid";
    const stats: Array<[string, number]> = [
      ["المعدات المسجلة", counts.equipment],
      ["مهام الصيانة", counts.tasks],
      ["أصناف المخزن", counts.parts],
      ["عمليات بانتظار المزامنة", counts.pending]
    ];
    for (const [label, value] of stats) {
      const card = document.createElement("article");
      card.className = "stat-card";
      const number = document.createElement("strong");
      number.textContent = String(value);
      const caption = document.createElement("span");
      caption.textContent = label;
      card.append(number, caption);
      grid.append(card);
    }
    const note = document.createElement("div");
    note.className = "notice";
    note.textContent = "قاعدة البيانات المحلية جاهزة. لم تتم إضافة معدات افتراضية حتى لا تختلط بيانات الشركة ببيانات تجريبية.";
    target.append(grid, note);
    await renderBackupPanel(target);
    await renderFirebaseMigrationPanel(target, async () => showSection("dashboard", options));
    return;
  }

  target.replaceChildren();
  if (section === "equipment") {
    await renderEquipment(target);
  } else if (section === "maintenance") {
    target.append(makeHeading("خطط ومهام الصيانة"), emptyState("ستظهر هنا الخطط الدورية والمهام المجدولة وحالات التنفيذ."));
  } else if (section === "inventory") {
    target.append(makeHeading("المخزن المركزي لقطع الغيار"), emptyState("سيُدار هنا رصيد الأصناف والاستلام والصرف والجرد."));
  } else {
    target.append(makeHeading("التقارير"), emptyState("ستُبنى التقارير بعد إدخال البيانات التشغيلية المعتمدة."));
  }
}

async function renderEquipment(target: HTMLElement) {
  target.append(makeHeading("سجل المعدات"));
  const intro = document.createElement("p");
  intro.className = "muted";
  intro.textContent = "إضافة وتعديل سجلات المعدات على هذا الجهاز. لا يوجد حذف نهائي للسجلات.";
  target.append(intro);

  const form = document.createElement("form");
  form.className = "equipment-form";
  const formTitle = document.createElement("h3");
  formTitle.textContent = "إضافة معدة جديدة";
  form.append(formTitle);

  const fields = [
    { name: "code", label: "رقم / كود المعدة", required: true },
    { name: "name", label: "اسم المعدة", required: true },
    { name: "category", label: "القسم / النوع", required: true },
    { name: "manufacturer", label: "الشركة المصنعة" },
    { name: "model", label: "الموديل" },
    { name: "refrigerant", label: "غاز التبريد" },
    { name: "location", label: "الموقع" },
    { name: "notes", label: "ملاحظات" }
  ] as const;

  const inputs = new Map<string, HTMLInputElement>();
  for (const field of fields) {
    const label = document.createElement("label");
    label.className = "form-field";
    const caption = document.createElement("span");
    caption.textContent = field.label;
    const input = document.createElement("input");
    input.name = field.name;
    input.type = "text";
    input.autocomplete = "off";
    input.required = "required" in field && field.required;
    inputs.set(field.name, input);
    label.append(caption, input);
    form.append(label);
  }

  const message = document.createElement("p");
  message.className = "form-message";
  message.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "form-actions";
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "primary-button";
  save.textContent = "حفظ المعدة";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary-button";
  cancel.textContent = "إلغاء التعديل";
  cancel.hidden = true;
  actions.append(save, cancel);
  form.append(message, actions);

  let editingId: number | undefined;
  const resetForm = () => {
    form.reset();
    editingId = undefined;
    formTitle.textContent = "إضافة معدة جديدة";
    save.textContent = "حفظ المعدة";
    cancel.hidden = true;
    message.textContent = "";
  };
  cancel.addEventListener("click", resetForm);

  const listHeading = document.createElement("h3");
  listHeading.textContent = "المعدات المسجلة";
  const list = document.createElement("div");
  list.className = "equipment-list";
  target.append(form, listHeading, list);

  const refreshList = async () => {
    const records = await db.equipment.orderBy("name").toArray();
    list.replaceChildren();
    if (records.length === 0) {
      list.append(emptyState("لا توجد معدات محلية حتى الآن. يمكنك إضافة أول سجل بعد مراجعة بياناته."));
      return;
    }
    for (const record of records) {
      const card = document.createElement("article");
      card.className = "equipment-card";
      const heading = document.createElement("div");
      heading.className = "equipment-card-heading";
      const name = document.createElement("strong");
      name.textContent = record.name;
      const code = document.createElement("span");
      code.textContent = record.code;
      heading.append(name, code);
      const details = document.createElement("p");
      details.textContent = [record.category, record.manufacturer, record.model, record.refrigerant, record.location]
        .filter(Boolean).join(" • ");
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "secondary-button";
      edit.textContent = "تعديل";
      edit.addEventListener("click", () => {
        editingId = record.id;
        for (const field of fields) {
          inputs.get(field.name)!.value = record[field.name] ?? "";
        }
        formTitle.textContent = "تعديل بيانات المعدة";
        save.textContent = "حفظ التعديلات";
        cancel.hidden = false;
        message.textContent = "";
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      card.append(heading, details, edit);
      list.append(card);
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = inputs.get("code")!.value.trim();
    const name = inputs.get("name")!.value.trim();
    const category = inputs.get("category")!.value.trim();
    if (!code || !name || !category) {
      message.textContent = "يرجى إدخال الكود والاسم والقسم.";
      return;
    }
    const duplicate = await db.equipment.where("code").equals(code).first();
    if (duplicate && duplicate.id !== editingId) {
      message.textContent = "هذا الكود مسجل مسبقاً. استخدم كوداً مختلفاً.";
      return;
    }
    const now = new Date().toISOString();
    const record: Equipment = {
      code, name, category,
      manufacturer: inputs.get("manufacturer")!.value.trim(),
      model: inputs.get("model")!.value.trim(),
      refrigerant: inputs.get("refrigerant")!.value.trim(),
      location: inputs.get("location")!.value.trim(),
      notes: inputs.get("notes")!.value.trim(),
      status: "active",
      updatedAt: now,
      syncState: "local"
    };
    if (editingId !== undefined) {
      await db.equipment.update(editingId, record);
      message.textContent = "تم حفظ تعديلات المعدة محلياً.";
    } else {
      await db.equipment.add(record);
      message.textContent = "تم حفظ المعدة محلياً بنجاح.";
    }
    resetForm();
    await refreshList();
  });

  await refreshList();
}

function makeHeading(text: string): HTMLHeadingElement {
  const heading = document.createElement("h2");
  heading.textContent = text;
  return heading;
}

function emptyState(message: string): HTMLDivElement {
  const box = document.createElement("div");
  box.className = "empty-state";
  box.textContent = message;
  return box;
}


interface LocalBackup {
  app: "aljazeera-maintenance";
  formatVersion: 2;
  createdAt: string;
  data: {
    equipment: Equipment[];
    maintenanceTasks: MaintenanceTask[];
    maintenancePlans: import("./types").MaintenancePlanRecord[];
    spareParts: SparePart[];
    stockMovements: StockMovement[];
    syncQueue: SyncQueueItem[];
  };
}

async function renderBackupPanel(target: HTMLElement) {
  const panel = document.createElement("section");
  panel.className = "backup-panel";
  const heading = document.createElement("h2");
  heading.textContent = "النسخ الاحتياطي والاستعادة";
  const description = document.createElement("p");
  description.className = "muted";
  description.textContent = "أنشئ نسخة من جميع بيانات هذا الجهاز، أو استعد بياناتك من ملف نسخة احتياطية سابق.";
  const exportButton = document.createElement("button");
  exportButton.type = "button";
  exportButton.className = "primary-button";
  exportButton.textContent = "إنشاء نسخة احتياطية";
  const importLabel = document.createElement("label");
  importLabel.className = "secondary-button backup-import";
  importLabel.textContent = "استعادة نسخة احتياطية";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "application/json,.json";
  fileInput.hidden = true;
  importLabel.append(fileInput);
  const status = document.createElement("p");
  status.className = "form-message";
  status.setAttribute("role", "status");
  exportButton.addEventListener("click", async () => {
    exportButton.disabled = true;
    status.textContent = "جارٍ تجهيز النسخة الاحتياطية...";
    try {
      const backup: LocalBackup = {
        app: "aljazeera-maintenance",
        formatVersion: 2,
        createdAt: new Date().toISOString(),
        data: {
          equipment: await db.equipment.toArray(),
          maintenanceTasks: await db.maintenanceTasks.toArray(),
          maintenancePlans: await db.maintenancePlans.toArray(),
          spareParts: await db.spareParts.toArray(),
          stockMovements: await db.stockMovements.toArray(),
          syncQueue: await db.syncQueue.toArray()
        }
      };
      const content = JSON.stringify(backup, null, 2);
      const filename = `aljazeera-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (Capacitor.isNativePlatform()) {
        const saved = await Filesystem.writeFile({
          path: filename,
          data: content,
          directory: Directory.Cache,
          encoding: Encoding.UTF8
        });
        await Share.share({
          title: "نسخة احتياطية - الجزيرة للصيانة",
          text: "احتفظ بهذا الملف في مكان آمن لاستعادة بيانات التطبيق عند الحاجة.",
          files: [saved.uri],
          dialogTitle: "حفظ أو مشاركة النسخة الاحتياطية"
        });
      } else {
        const blob = new Blob([content], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      }
      status.textContent = "تم تجهيز النسخة الاحتياطية. تأكد من حفظ الملف في مكان آمن.";
    } catch (error) {
      console.error("Backup export failed", error);
      status.textContent = "تعذر إنشاء النسخة. حاول مرة أخرى.";
    } finally {
      exportButton.disabled = false;
    }
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidBackup(parsed)) {
        status.textContent = "الملف غير صالح أو لا يخص نسخة الجزيرة للصيانة.";
        return;
      }
      const accepted = window.confirm("تنبيه: ستُستبدل جميع البيانات المحلية الحالية بمحتويات هذه النسخة الاحتياطية. يُفضّل إنشاء نسخة احتياطية من الوضع الحالي أولاً. هل تريد المتابعة؟");
      if (!accepted) return;
      status.textContent = "جارٍ استعادة البيانات...";
      await db.transaction("rw", [db.equipment, db.maintenanceTasks, db.maintenancePlans, db.spareParts, db.stockMovements, db.syncQueue], async () => {
        await Promise.all([
          db.equipment.clear(),
          db.maintenanceTasks.clear(),
          db.maintenancePlans.clear(),
          db.spareParts.clear(),
          db.stockMovements.clear(),
          db.syncQueue.clear()
        ]);
        await Promise.all([
          db.equipment.bulkPut(parsed.data.equipment),
          db.maintenanceTasks.bulkPut(parsed.data.maintenanceTasks),
          db.maintenancePlans.bulkPut(parsed.data.maintenancePlans ?? []),
          db.spareParts.bulkPut(parsed.data.spareParts),
          db.stockMovements.bulkPut(parsed.data.stockMovements),
          db.syncQueue.bulkPut(parsed.data.syncQueue)
        ]);
      });
      status.textContent = "تمت استعادة النسخة بنجاح. أعد فتح الصفحة لعرض الأعداد المحدثة.";
    } catch (error) {
      console.error("Backup restore failed", error);
      status.textContent = "تعذرت الاستعادة. لم يتم اعتماد ملف غير صالح.";
    } finally {
      fileInput.value = "";
    }
  });
  panel.append(heading, description, exportButton, importLabel, status);
  target.append(panel);
}

function isValidBackup(value: unknown): value is LocalBackup {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<LocalBackup>;
  if (candidate.app !== "aljazeera-maintenance" || ![1, 2].includes(candidate.formatVersion ?? 0) || !candidate.data) return false;
  const data = candidate.data as Partial<LocalBackup["data"]>;
  return Array.isArray(data.equipment)
    && Array.isArray(data.maintenanceTasks)
    && Array.isArray(data.spareParts)
    && Array.isArray(data.stockMovements)
    && Array.isArray(data.syncQueue);
}
