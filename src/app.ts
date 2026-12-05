import { db } from "./db";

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
    const stats = [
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
      caption.textContent = String(label);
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
    const heading = document.createElement("h2");
    heading.textContent = "سجل المعدات";
    const description = document.createElement("p");
    description.className = "muted";
    description.textContent = "ستُضاف بيانات معدات الشركة الأصلية بعد مراجعتها واستيرادها.";
    const empty = emptyState("لا توجد معدات محلية حتى الآن.");
    target.append(heading, description, empty);
  } else if (section === "maintenance") {
    target.append(
      makeHeading("خطط ومهام الصيانة"),
      emptyState("ستظهر هنا الخطط الدورية والمهام المجدولة وحالات التنفيذ.")
    );
  } else if (section === "inventory") {
    target.append(
      makeHeading("المخزن المركزي لقطع الغيار"),
      emptyState("سيُدار هنا رصيد الأصناف والاستلام والصرف والجرد.")
    );
  } else {
    target.append(
      makeHeading("التقارير"),
      emptyState("ستُبنى التقارير بعد إدخال البيانات التشغيلية المعتمدة.")
    );
  }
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