import { Capacitor } from "@capacitor/core";
import { Printer } from "@bcyesil/capacitor-plugin-printer";

/**
 * Uses Android's native PrintManager inside the Capacitor APK.
 * In a normal browser, keep the standard browser print dialog.
 */
export async function printCurrentPage(name = "تقرير الجزيرة", selector?: string): Promise<void> {
  const main = document.querySelector<HTMLElement>(".main");
  const selected = selector ? document.querySelector<HTMLElement>(selector) : null;
  if (selector && !selected) {
    alert("تعذر العثور على القسم المطلوب طباعته. حدّث الصفحة وحاول مجدداً.");
    return;
  }
  if (!main) {
    window.print();
    return;
  }

  const css = Array.from(document.styleSheets).map((sheet) => {
    try {
      return Array.from(sheet.cssRules).map((rule) => rule.cssText).join("\n");
    } catch {
      return "";
    }
  }).join("\n");

  const printableContent = selected ? `<main class="main">${selected.outerHTML}</main>` : main.outerHTML;
  const printDate = new Date().toLocaleString("ar-YE");
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
${css}
@page { size: A4 portrait; margin: 16mm 12mm 18mm; }
html, body { direction: rtl; background: #fff !important; color: #111 !important; font-family: Tahoma, Arial, sans-serif; }
body { margin: 0; padding: 0; font-size: 10pt; }
.sidebar, .app-footer, .drawer-backdrop, .menu-btn, .no-print, button, input, select, textarea { display: none !important; }
.main { display: block !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; }
.topbar { display: block !important; position: static !important; height: 0 !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: visible !important; }
.topbar > *:not(.print-header) { display: none !important; }
.print-header { display: flex !important; position: fixed !important; top: -13mm !important; left: 0 !important; right: 0 !important; height: 11mm !important; align-items: center !important; gap: 8px !important; border-bottom: 1px solid #173f59 !important; background: #fff !important; }
.print-header img { width: 34px !important; height: 30px !important; object-fit: contain !important; }
.print-header strong { font-size: 11pt !important; }
.print-header span, .print-header small { display: block !important; font-size: 7pt !important; }
.print-footer { display: flex !important; position: fixed !important; bottom: -13mm !important; left: 0 !important; right: 0 !important; height: 10mm !important; border-top: 1px solid #173f59 !important; background: #fff !important; font-size: 7pt !important; text-align: center !important; }
.panel, .subpanel { border: 0 !important; box-shadow: none !important; padding: 0 !important; margin: 0 0 8mm !important; overflow: visible !important; }
.panel-head { margin-bottom: 5mm !important; }
.table-wrap { display: block !important; width: 100% !important; overflow: visible !important; }
table { width: 100% !important; border-collapse: collapse !important; white-space: normal !important; font-size: 8pt !important; }
th, td { padding: 5px 4px !important; border: 1px solid #bbb !important; white-space: normal !important; }
tr { break-inside: avoid !important; page-break-inside: avoid !important; }
.no-print { display: none !important; }

.main .print-header, .main .print-footer { display: none !important; }
.pdf-header { display: flex !important; position: fixed !important; top: -13mm !important; left: 0 !important; right: 0 !important; height: 11mm !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; border-bottom: 1px solid #173f59 !important; background: #fff !important; font-size: 9pt !important; }
.pdf-header strong { display: block !important; font-size: 11pt !important; }
.pdf-header small { display: block !important; font-size: 7pt !important; }
.pdf-footer { display: block !important; position: fixed !important; bottom: -13mm !important; left: 0 !important; right: 0 !important; height: 10mm !important; border-top: 1px solid #173f59 !important; background: #fff !important; font-size: 7pt !important; text-align: center !important; padding-top: 3mm !important; }
.technical-report-card:not(.printing) { display: none !important; }
.print-title { display: block !important; }
</style>
</head>
<body><div class="pdf-header"><div><strong>شركة الجزيرة للموارد البحرية المحدودة</strong><small>Al-Jazira Marine Resources Company · إدارة الصيانة والمخزون · الحديدة - اليمن</small></div><div><strong>${name}</strong><small>تاريخ الطباعة: ${printDate}</small></div></div>${printableContent}<div class="pdf-footer">شركة الجزيرة للموارد البحرية المحدودة · نظام الجزيرة للصيانة · الحديدة - اليمن</div></body>
</html>`;

  if (Capacitor.isNativePlatform()) {
    try {
      await Printer.print({ content: html, name, orientation: "portrait" });
    } catch (error) {
      console.error("Native printing failed", error);
      alert("تعذر فتح خدمة الطباعة. تأكد من تثبيت خدمة الطباعة في Android ثم حاول مجدداً.");
    }
    return;
  }
  window.print();
}
