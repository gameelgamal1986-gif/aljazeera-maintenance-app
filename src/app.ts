import { db } from "./db";
import type { Equipment } from "./types";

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
