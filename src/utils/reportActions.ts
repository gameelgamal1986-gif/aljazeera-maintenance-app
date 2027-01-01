import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
// @ts-ignore html2pdf.js has no bundled TypeScript declarations.
import html2pdf from "html2pdf.js";

export function attachReportActions(reportWindow:Window,title:string,orientation:"landscape"|"portrait"="landscape"){
 const doc=reportWindow.document;
 if(doc.getElementById("aljazeera-report-toolbar"))return;
 const style=doc.createElement("style");
 style.textContent=".aljazeera-report-toolbar{position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding:9px;background:#edf3f7;border:1px solid #9aabba;box-shadow:0 2px 10px #0002}.aljazeera-report-toolbar button{border:0;border-radius:6px;padding:11px 16px;background:#17415b;color:#fff;font-weight:bold;font-size:14px;min-height:42px;cursor:pointer;touch-action:manipulation}body{padding-top:64px}@media print{.aljazeera-report-toolbar{display:none!important}body{padding-top:0!important}}";
 doc.head.appendChild(style);
 const bar=doc.createElement("div");bar.id="aljazeera-report-toolbar";bar.className="aljazeera-report-toolbar";
 const add=(id:string,label:string,fn:()=>void)=>{const b=doc.createElement("button");b.id=id;b.type="button";b.textContent=label;b.addEventListener("click",fn);bar.appendChild(b)};
 const save=async(share:boolean)=>{
  bar.style.display="none";
  try{
   const safe=title.replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-|-$/g,"")||"Aljazeera-Report";
   const fileName=safe+".pdf";
   const blob:Blob=await (html2pdf() as any).set({margin:orientation==="landscape"?[10,8,10,8]:[10,8,10,8],filename:fileName,image:{type:"jpeg",quality:.96},html2canvas:{scale:2,useCORS:true,backgroundColor:"#fff",scrollY:0},jsPDF:{unit:"mm",format:"a4",orientation}}).from(doc.body).outputPdf("blob");
   if(Capacitor.isNativePlatform()){
    const reader=new FileReader();const data=await new Promise<string>((resolve,reject)=>{reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
    const saved=await Filesystem.writeFile({path:fileName,data,directory:share?Directory.Cache:Directory.Documents,recursive:true});
    if(share)await Share.share({title,text:title,files:[saved.uri]});else reportWindow.alert("تم حفظ PDF في مستندات التطبيق: "+fileName);
   }else{
    const url=URL.createObjectURL(blob);
    if(share){const file=new File([blob],fileName,{type:"application/pdf"});if(navigator.canShare?.({files:[file]}))await navigator.share({title,files:[file]});else{const a=doc.createElement("a");a.href=url;a.download=fileName;a.click();reportWindow.alert("تم تنزيل PDF؛ المشاركة المباشرة غير مدعومة في هذا المتصفح.")}}
    else{const a=doc.createElement("a");a.href=url;a.download=fileName;a.click()}
    setTimeout(()=>URL.revokeObjectURL(url),60000);
   }
  }catch(e){console.error("Report PDF export failed",e);reportWindow.alert("تعذر إنشاء PDF. جرّب زر الطباعة ثم اختر حفظ PDF.")}
  finally{bar.style.display="flex"}
 };
 add("download-report-pdf","تنزيل PDF",()=>void save(false));
 add("share-report-pdf","مشاركة PDF",()=>void save(true));
 add("print-report","طباعة",()=>reportWindow.print());
 add("back-report","رجوع إلى التطبيق",()=>{try{reportWindow.opener?.focus()}catch{};try{reportWindow.close()}catch{};setTimeout(()=>{try{reportWindow.opener?.focus()}catch{};try{if(!reportWindow.closed)reportWindow.history.back()}catch{}},200)});
 doc.body.prepend(bar);
}

export function openElementReport(element:HTMLElement|null,title:string,orientation:"landscape"|"portrait"="landscape"){
 if(!element){alert("تعذر تجهيز محتوى التقرير.");return}
 const w=window.open("","_blank","width=1100,height=800");
 if(!w){alert("اسمح بفتح النوافذ المنبثقة لعرض التقرير.");return}
 const links=[...document.querySelectorAll('link[rel="stylesheet"]')].map(x=>(x as HTMLLinkElement).outerHTML).join("");
 const styles=[...document.querySelectorAll("style")].map(x=>x.outerHTML).join("");
 w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${links}${styles}<style>@page{size:A4 ${orientation};margin:12mm}.no-print,.print-actions,.backup-actions{display:none!important}body{background:#fff!important;padding:12px!important}.panel{box-shadow:none!important;border:0!important;margin:0!important;max-width:none!important;width:100%!important}</style></head><body>${element.outerHTML}</body></html>`);
 w.document.close();
 attachReportActions(w,title,orientation);
 }
