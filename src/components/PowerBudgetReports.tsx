import { useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDocs, setDoc, serverTimestamp } from "firebase/firestore";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
// @ts-ignore html2pdf.js is consumed through its browser bundle API.
import html2pdf from "html2pdf.js";
import { db } from "../firebase";

type Equipment={id:string;name:string;code:string};
type Task={id:string;title:string;equipment:string;due:string;status:string;result?:string;assignedTo?:string};
type Part={id:string;name:string;code:string;quantity:number;unit:string};
type Tx={id:string;partId:string;partName:string;type:string;quantity:number;before:number;after:number;by:string;date:string};
type Expense={id:string;equipmentId:string;equipmentName:string;description:string;amount:number;currency:string;date:string;by:string};
type Meter={id:string;name:string;group:"ديزل"|"طاقة كهربائية"|"طاقة شمسية"|"زمن تشغيل"|"خزانات";unit:string;start:string;end:string;price:string};
type MonthRecord={id:string;month:string;meters:Meter[];updatedAt?:unknown;updatedBy?:string};
type MonthArchive={id:string;month:string;revision:number;savedAt:string;savedBy:string;record:MonthRecord};
type BudgetLine={id:string;year:number;title:string;category:string;equipmentId:string;partId:string;estimatedQty:number;estimatedUnitPrice:number;actualQty:number;actualUnitPrice:number;note:string;updatedAt?:unknown};
type Props={equipment:Equipment[];tasks:Task[];parts:Part[];transactions:Tx[];expenses:Expense[];online:boolean;userRole:string;userEmail:string};
const KEY="aljazeera-power-months-v1", BUDGET="aljazeera-annual-budget-v1", PENDING="aljazeera-power-budget-outbox-v1", HISTORY="aljazeera-power-month-history-v1";
type PendingWrite={kind:"month"|"budget"|"archive";id:string;data?:MonthRecord|BudgetLine|MonthArchive;deleted?:boolean};
const readPending=():PendingWrite[]=>read<PendingWrite[]>(PENDING,[]);
const queueWrite=(item:PendingWrite)=>{const q=readPending().filter(x=>!(x.kind===item.kind&&x.id===item.id));q.push(item);localStorage.setItem(PENDING,JSON.stringify(q))};
const baseMeters:Meter[]=[
{id:"pump",name:"الطرمبة الرئيسية",group:"ديزل",unit:"لتر",start:"",end:"",price:""},
{id:"diesel_volvo",name:"عداد ديزل مولد الفولفو",group:"ديزل",unit:"لتر",start:"",end:"",price:""},
{id:"diesel_cat",name:"عداد ديزل مولد الكتربلر",group:"ديزل",unit:"لتر",start:"",end:"",price:""},
{id:"diesel_cat_big",name:"عداد ديزل مولد الكتر الكبير",group:"ديزل",unit:"لتر",start:"",end:"",price:""},
{id:"grid",name:"عداد الكهرباء العمومي",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:"800"},
{id:"solar_energy",name:"عداد الطاقة المنتجة من الطاقة الشمسية",group:"طاقة شمسية",unit:"kWh",start:"",end:"",price:""},
{id:"gen_volvo",name:"الطاقة المنتجة - مولد الفولفو",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"gen_cat",name:"عداد كهرباء مولد الكتربلر",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"gen_cat_big",name:"عداد كهرباء مولد الكتربلر الكبير",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"factory",name:"عداد المعمل",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"arabia",name:"عداد مخازن العربية",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"admin",name:"عداد كهرباء الإدارة",group:"طاقة كهربائية",unit:"kWh",start:"",end:"",price:""},
{id:"hours_volvo",name:"زمن تشغيل مولد الفولفو",group:"زمن تشغيل",unit:"ساعة",start:"",end:"",price:""},
{id:"hours_cat",name:"زمن تشغيل مولد الكتربلر",group:"زمن تشغيل",unit:"ساعة",start:"",end:"",price:""},
{id:"hours_cat_big",name:"زمن تشغيل مولد الكتربلر الكبير",group:"زمن تشغيل",unit:"ساعة",start:"",end:"",price:""},
{id:"tank_cat_big",name:"خزان اليومي - الكتر الكبير",group:"خزانات",unit:"لتر",start:"",end:"",price:""},
{id:"tank_volvo",name:"خزان الفولفو اليومي",group:"خزانات",unit:"لتر",start:"",end:"",price:""},
{id:"tank_base_volvo",name:"خزان قاعدة الفولفو",group:"خزانات",unit:"لتر",start:"",end:"",price:""},
{id:"tank_cat",name:"خزان الكتر اليومي",group:"خزانات",unit:"لتر",start:"",end:"",price:""},
{id:"tank_base_cat",name:"خزان قاعدة الكتر",group:"خزانات",unit:"لتر",start:"",end:"",price:""}
];
const read=<T,>(k:string, fallback:T):T=>{try{return JSON.parse(localStorage.getItem(k)||"null")??fallback}catch{return fallback}};
const delta=(m:Meter)=>{const a=Number(m.start),b=Number(m.end);if(m.start.trim()===""||m.end.trim()===""||!Number.isFinite(a)||!Number.isFinite(b))return null;return b-a};
const dateOf=(x:any)=>typeof x==="string"?x:x?.toDate?x.toDate().toISOString().slice(0,10):"";
const esc=(v:unknown)=>String(v??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
const pdfBase64=(blob:Blob)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
async function exportReportPdf(reportWindow:Window,title:string,orientation:"landscape"|"portrait",share:boolean){
 const toolbar=reportWindow.document.querySelector(".toolbar") as HTMLElement|null;
 if(toolbar)toolbar.style.display="none";
 try{
  const fileName=(title.replace(/[^\\p{L}\\p{N}]+/gu,"-").replace(/^-|-$/g,"")||"Aljazeera-Report")+".pdf";
  const blob:Blob=await html2pdf().set({margin:orientation==="landscape"?[12,10,12,10]:[12,9,12,9],filename:fileName,image:{type:"jpeg",quality:0.96},html2canvas:{scale:2,useCORS:true,backgroundColor:"#ffffff",scrollY:0},jsPDF:{unit:"mm",format:"a4",orientation}}).from(reportWindow.document.body).outputPdf("blob");
  if(Capacitor.isNativePlatform()){
   const data=await pdfBase64(blob);
   const saved=await Filesystem.writeFile({path:fileName,data,directory:share?Directory.Cache:Directory.Documents,recursive:true});
   if(share)await Share.share({title,text:title,files:[saved.uri]});
   else alert("تم حفظ ملف PDF في مجلد مستندات التطبيق: "+fileName);
  }else{
   const url=URL.createObjectURL(blob);
   if(share){const file=new File([blob],fileName,{type:"application/pdf"});if(navigator.canShare?.({files:[file]}))await navigator.share({title,files:[file]});else{const a=reportWindow.document.createElement("a");a.href=url;a.download=fileName;a.click();alert("المتصفح لا يدعم مشاركة الملفات مباشرة؛ تم تنزيل PDF لتتمكن من مشاركته.")}}
   else{const a=reportWindow.document.createElement("a");a.href=url;a.download=fileName;a.click()}
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
 }catch(error){console.error("PDF export failed",error);alert("تعذر إنشاء ملف PDF أو مشاركته. يمكنك استخدام زر الطباعة وحفظ PDF.");}
 finally{if(toolbar)toolbar.style.display="flex"}
}
function printTable(title:string,subtitle:string,headers:string[],rows:string[][],orientation:"landscape"|"portrait"="landscape",summary?:string[][]){
 const w=window.open("","_blank","width=1100,height=800");if(!w){alert("اسمح بفتح نافذة الطباعة");return}
 w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
 @page{size:A4 ${orientation};margin:${orientation==="landscape"?"27mm 12mm 22mm":"27mm 10mm 20mm"}}
 body{font-family:Tahoma,Arial,sans-serif;color:#15283a;font-size:11px}
 .head{position:fixed;top:-23mm;left:0;right:0;text-align:center;border-bottom:3px double #17415b;padding:0 0 7px}
 .head h1{font-size:16px;margin:2px}.head h2{font-size:12px;margin:3px}
 .foot{position:fixed;bottom:-17mm;left:0;right:0;border-top:1px solid #17415b;padding-top:5px;display:flex;justify-content:space-between;font-size:9px}
 .toolbar{position:fixed;top:0;left:0;right:0;z-index:99999;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:10px;background:#eef3f6;border:1px solid #b9c7d1;box-shadow:0 2px 10px #0002;margin:0}body{padding-top:64px}.toolbar button{min-height:42px;cursor:pointer;touch-action:manipulation}@media(max-width:600px){.toolbar{gap:5px;padding:7px}.toolbar button{padding:10px 11px;font-size:13px}body{padding-top:62px}}
 .toolbar button{font-family:Tahoma,Arial,sans-serif;border:0;border-radius:6px;padding:9px 16px;background:#17415b;color:#fff;font-weight:bold}
 @media print{.toolbar{display:none}body{padding-top:0!important}}
 h3{text-align:center;margin:8px 0 4px;font-size:17px}.sub{text-align:center;color:#526579;margin-bottom:12px}
 table{width:100%;border-collapse:collapse;page-break-inside:auto}thead{display:table-header-group}tr{page-break-inside:avoid;page-break-after:auto}
 th{background:#e8eff4;color:#173c55}td,th{border:1px solid #9aaab6;padding:7px;text-align:center}
 tbody tr:nth-child(even){background:#f6f8fa}.power-table{table-layout:fixed;font-size:7px}.power-table th{background:#10466f;color:#fff;font-size:7px;line-height:1.25;padding:5px 2px}.power-table td{font-size:8px;padding:6px 2px}.power-table tbody tr:last-child{background:#dce9f3;font-weight:bold}.power-summary{border:1px solid #9aaab6;background:#eaf2f8;margin:12px 0;padding:7px 10px}.power-summary-row{display:flex;justify-content:space-around;gap:10px;padding:5px;font-weight:bold;color:#173c55}.sign{display:flex;justify-content:space-around;margin-top:25px;page-break-inside:avoid}
 </style></head><body><div class="toolbar"><button id="downloadPdf">تنزيل PDF</button><button id="sharePdf">مشاركة PDF</button><button id="printPdf">طباعة</button><button id="backToApp">رجوع إلى التطبيق</button></div><div class="head"><h1>Al-Jazira Marine Resources Company</h1><h2>AL-JAZIRA MARINE RESOURSE CO. LTD.</h2><div>KILO 4 - HODEIDAH - R.Y · MAINT DEPT. 2</div><div>شركة الجزيرة للموارد البحرية · الحديدة - اليمن</div></div><div class="foot"><span>نظام الجزيرة للصيانة والمخزون</span><span>تاريخ الطباعة: ${new Date().toLocaleString("ar")}</span><span>صفحة رسمية</span></div><h3>${esc(title)}</h3><div class="sub">${esc(subtitle)}</div><table class="${title==="تقرير محطة القوى الشهري"?"power-table":""}"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>${title==="تقرير محطة القوى الشهري"?`<div class="power-summary">${(summary||[]).map(r=>`<div class="power-summary-row">${r.map(v=>`<span>${esc(v)}</span>`).join("")}</div>`).join("")}</div>`:""}<div class="sign"><span>إعداد: ........................</span><span>مراجعة: ........................</span><span>اعتماد: ........................</span></div></body></html>`);w.document.close();w.document.getElementById("downloadPdf")?.addEventListener("click",()=>void exportReportPdf(w,title,orientation,false));w.document.getElementById("sharePdf")?.addEventListener("click",()=>void exportReportPdf(w,title,orientation,true));w.document.getElementById("printPdf")?.addEventListener("click",()=>w.print());w.document.getElementById("backToApp")?.addEventListener("click",()=>{try{window.focus()}catch{};try{w.close()}catch{};setTimeout(()=>{try{window.focus()}catch{};try{if(!w.closed)w.history.back()}catch{}},200)})
}
export default function PowerBudgetReports({equipment,tasks,parts,transactions,expenses,online,userRole,userEmail}:Props){
 const [tab,setTab]=useState<"reports"|"power"|"budget">("reports");
 const [months,setMonths]=useState<MonthRecord[]>(()=>read(KEY,[]));
 const [history,setHistory]=useState<MonthArchive[]>(()=>read(HISTORY,[]));
 const [historyMonth,setHistoryMonth]=useState("");
 const [budgets,setBudgets]=useState<BudgetLine[]>(()=>read(BUDGET,[]));
 const [solarLogs,setSolarLogs]=useState<any[]>(()=>read<any[]>("aljazeera-solar-station-logs-v1",[]));
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [from,setFrom]=useState(new Date().toISOString().slice(0,7)+"-01");
 const [to,setTo]=useState(new Date().toISOString().slice(0,10));
 const [fromTime,setFromTime]=useState("00:00"),[toTime,setToTime]=useState("23:59");
 const [year,setYear]=useState(new Date().getFullYear());
 const [budgetForm,setBudgetForm]=useState(false);
 const [draft,setDraft]=useState<BudgetLine>({id:"",year:new Date().getFullYear(),title:"",category:"قطع غيار",equipmentId:"",partId:"",estimatedQty:1,estimatedUnitPrice:0,actualQty:0,actualUnitPrice:0,note:""});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(months))},[months]);
 useEffect(()=>{localStorage.setItem(HISTORY,JSON.stringify(history))},[history]);
 useEffect(()=>{localStorage.setItem(BUDGET,JSON.stringify(budgets))},[budgets]);
 useEffect(()=>{localStorage.setItem("aljazeera-solar-station-logs-v1",JSON.stringify(solarLogs))},[solarLogs]);
 useEffect(()=>{if(!online)return;let live=true;(async()=>{try{const snap=await getDocs(collection(db,"solarStationLogs"));if(!live)return;setSolarLogs(old=>{const map=new Map(old.map(x=>[String(x.id),x]));snap.docs.forEach(d=>map.set(d.id,{...d.data(),id:d.id}));return [...map.values()].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")))})}catch(error){console.warn("تعذر تحميل سجلات الطاقة الشمسية في مركز التقارير؛ بقيت النسخ المحلية متاحة.",error)}})();return()=>{live=false}},[online]);
 useEffect(()=>{if(!online)return;let live=true;(async()=>{try{
 const pending=readPending(),remaining:PendingWrite[]=[];
 for(const item of pending){try{const path=item.kind==="month"?"powerStationMonths":item.kind==="budget"?"annualBudgets":"powerStationMonthHistory";if(item.deleted)await deleteDoc(doc(db,path,item.id));else if(item.data)await setDoc(doc(db,path,item.id),item.kind==="archive"?item.data:{...item.data,updatedAt:serverTimestamp()},{merge:item.kind!=="archive"})}catch(err){remaining.push(item);console.warn("تعذرت مزامنة عنصر محفوظ محلياً",item.id,err)}}
 if(!live)return;localStorage.setItem(PENDING,JSON.stringify(remaining));
 const [m,b,h]=await Promise.allSettled([getDocs(collection(db,"powerStationMonths")),getDocs(collection(db,"annualBudgets")),getDocs(collection(db,"powerStationMonthHistory"))]);
 if(!live)return;
 if(m.status==="fulfilled")setMonths(old=>{const map=new Map(old.map(x=>[x.id,x]));m.value.docs.forEach(d=>map.set(d.id,{...d.data(),id:d.id} as MonthRecord));remaining.filter(x=>x.kind==="month").forEach(x=>{if(x.deleted)map.delete(x.id);else if(x.data)map.set(x.id,x.data as MonthRecord)});return [...map.values()].sort((a,b)=>a.month.localeCompare(b.month))});
 if(b.status==="fulfilled")setBudgets(old=>{const map=new Map(old.map(x=>[x.id,x]));b.value.docs.forEach(d=>map.set(d.id,{...d.data(),id:d.id} as BudgetLine));remaining.filter(x=>x.kind==="budget").forEach(x=>{if(x.deleted)map.delete(x.id);else if(x.data)map.set(x.id,x.data as BudgetLine)});return [...map.values()]});
 if(h.status==="fulfilled")setHistory(old=>{const map=new Map(old.map(x=>[x.id,x]));h.value.docs.forEach(d=>map.set(d.id,{...d.data(),id:d.id} as MonthArchive));return [...map.values()].sort((a,b)=>b.savedAt.localeCompare(a.savedAt))});
 if(m.status==="rejected"||b.status==="rejected"||h.status==="rejected")setMessage("تم تحميل البيانات المتاحة؛ تعذر الوصول إلى مجموعة سحابية واحدة أو أكثر. البيانات المحلية محفوظة، وتعذر تحميل كامل الأرشيف.");
 else if(remaining.length)setMessage("بعض التغييرات ما زالت في قائمة انتظار المزامنة.");
 }catch(e){console.warn("تعذر مزامنة سجل محطة القوى والموازنة",e)}})();return()=>{live=false}},[online]);
 const current=months.find(x=>x.month===month);
 // الترحيل يكون من الشهر التقويمي السابق مباشرة فقط، مع عبور السنة (ديسمبر ← يناير).
 const previousMonthKey=(()=>{const [y,m]=month.split("-").map(Number);if(!y||!m)return "";return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,"0")}`})();
 const previous=months.find(x=>x.month===previousMonthKey);
 const monthDate=new Date(Number(month.slice(0,4)),Number(month.slice(5,7))-1,1);
 const monthDays=Number.isNaN(monthDate.getTime())?0:new Date(monthDate.getFullYear(),monthDate.getMonth()+1,0).getDate();
 const monthHours=monthDays*24;
 const monthLabel=monthDate.toLocaleDateString("ar-YE",{year:"numeric",month:"long"});
 const meters=useMemo(()=>{const saved=current?.meters||[];const savedById=new Map(saved.map(m=>[m.id,m]));const merged=[...baseMeters.map(m=>savedById.get(m.id)||m),...saved.filter(m=>!baseMeters.some(b=>b.id===m.id))];return merged.map(m=>{const priorEnd=previous?.meters.find(p=>p.id===m.id)?.end;return {...m,start:previous&&priorEnd!==undefined&&priorEnd!==""?priorEnd:m.start}})},[current,previous]);
 const updateMeter=(id:string,key:"start"|"end"|"price",value:string)=>{if(!roleCanManage)return;const next=meters.map(m=>m.id===id?{...m,[key]:value}:m);setMonths(old=>[...old.filter(x=>x.month!==month),{id:month,month,meters:next}].sort((a,b)=>a.month.localeCompare(b.month)))};
 const saveMonth=async()=>{if(!roleCanManage){setMessage("لا تملك صلاحية تعديل سجل محطة القوى.");return}if(busy)return;setBusy(true);const record:MonthRecord={id:month,month,meters:meters.map(m=>{const priorEnd=previous?.meters.find(p=>p.id===m.id)?.end;return {...m,start:priorEnd!==undefined&&priorEnd!==""?priorEnd:m.start}}),updatedAt:new Date().toISOString(),updatedBy:userEmail};const savedAt=new Date().toISOString();const revision=history.filter(x=>x.month===month).reduce((max,x)=>Math.max(max,Number(x.revision)||0),0)+1;const archive:MonthArchive={id:month+"-"+Date.now(),month,revision,savedAt,savedBy:userEmail||"غير محدد",record};setMonths(old=>[...old.filter(x=>x.month!==month),record].sort((a,b)=>a.month.localeCompare(b.month)));setHistory(old=>[archive,...old]);queueWrite({kind:"month",id:month,data:record});queueWrite({kind:"archive",id:archive.id,data:archive});try{if(online){await setDoc(doc(db,"powerStationMonths",month),{...record,updatedAt:serverTimestamp()},{merge:true});await setDoc(doc(db,"powerStationMonthHistory",archive.id),archive);localStorage.setItem(PENDING,JSON.stringify(readPending().filter(x=>!((x.kind==="month"&&x.id===month)||(x.kind==="archive"&&x.id===archive.id)))));setMessage("تم حفظ السجل والنسخة التاريخية ومزامنتهما.")}else setMessage("حُفظ السجل والنسخة التاريخية محلياً وستتم المزامنة عند عودة الاتصال.")}catch{setMessage("حُفظ السجل والنسخة التاريخية محلياً؛ تعذرت المزامنة السحابية.")}finally{setBusy(false)}};
 const groups=["ديزل","طاقة كهربائية","طاقة شمسية","زمن تشغيل","خزانات"] as const;
 const visibleTx=transactions.filter(x=>dateOf(x.date)>=from&&dateOf(x.date)<=to);
 const visibleTasks=tasks.filter(x=>dateOf(x.due)>=from&&dateOf(x.due)<=to);
 const visibleExpenses=expenses.filter(x=>x.date>=from&&x.date<=to);
 const dailyRows=(key:string)=>read<any[]>(key,[]).filter(x=>{const d=String(x.date||""),t=String(x.time||"00:00");return d>=from&&d<=to&&(d!==from||t>=fromTime)&&(d!==to||t<=toTime)});
 const solarDailyRows=solarLogs.filter(x=>String(x.date||"")>=from&&String(x.date||"")<=to);
 const solarDailyTotal=solarDailyRows.reduce((sum,x)=>sum+Number(x.solarKwh||0),0);
 const solarMonthTotal=solarLogs.filter(x=>String(x.date||"").slice(0,7)===month).reduce((sum,x)=>sum+Number(x.solarKwh||0),0);
 const printStock=()=>printTable("كشف حركة المخازن",`من ${from} إلى ${to}`,["التاريخ","الصنف","الحركة","الكمية","الرصيد قبل","الرصيد بعد","بواسطة"],visibleTx.map(x=>[dateOf(x.date),x.partName,x.type,String(x.quantity),String(x.before),String(x.after),x.by]));
 const printMaint=(kind:"all"|"preventive"|"breakdown")=>{const rows=visibleTasks.filter(x=>kind==="all"||(kind==="preventive"?/وقائي|prevent/i.test(x.title):/عطل|طارئ|فجائي|break/i.test(x.title))).map(x=>[x.due,x.equipment,x.title,x.status,x.result||"",x.assignedTo||""]);printTable(kind==="breakdown"?"تقرير الصيانة الفجائية":kind==="preventive"?"تقرير الصيانة الوقائية":"تقرير الأعمال المنفذة",`من ${from} إلى ${to}`,["التاريخ","المعدة","العمل","الحالة","نتيجة التنفيذ","الفني"],rows)};
 const printDaily=()=>{const rows=[...dailyRows("aljazeera-cooling-station-daily-v1").map(x=>[x.date,"محطة التبريد",x.shift,x.time,x.by,JSON.stringify(x.values||{})]),...dailyRows("aljazeera-freezer3-daily-v1").map(x=>[x.date,"المجمدة رقم 3",x.shift,x.time,x.by,JSON.stringify(x.values||{})]),...solarDailyRows.map(x=>[x.date,"محطة الطاقة الشمسية",x.shift||"—","—",x.operator||x.createdBy||"—",JSON.stringify({solarKwh:x.solarKwh,loadKwh:x.loadKwh,storesKwh:x.storesKwh,netKwh:x.netKwh,batteryChargeKwh:x.batteryChargeKwh,batteryDischargeKwh:x.batteryDischargeKwh,inverterStatus:x.inverterStatus})])];printTable("سجلات العمل اليومي والطاقة الشمسية",`من ${from} إلى ${to}`,["التاريخ","السجل","الوردية","الوقت","المشغل","القراءات"],rows)};
 const printHours=()=>{const readings=dailyRows("aljazeera-freezer3-daily-v1").map(x=>({date:String(x.date||""),time:String(x.time||""),reading:Number(x.values?.hours),by:String(x.by||"")})).filter(x=>Number.isFinite(x.reading)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));let previousReading:number|null=null;let total=0;const rows=readings.map(x=>{const diff=previousReading===null?null:x.reading-previousReading;previousReading=x.reading;if(diff!==null&&diff>=0)total+=diff;return [x.date,x.time,String(x.reading),diff===null?"لا توجد قراءة سابقة":diff<0?"مراجعة تصفير العداد":String(diff),x.by]});printTable("ساعات تشغيل المجمدة رقم 3",`من ${from} ${fromTime} إلى ${to} ${toTime} · فرق القراءات داخل الفترة: ${total} ساعة`,["التاريخ","وقت القراءة","قراءة العداد التراكمية","فرق التشغيل منذ القراءة السابقة","المشغل"],rows)};
 const sumEstimated=budgets.filter(x=>x.year===year).reduce((s,x)=>s+x.estimatedQty*x.estimatedUnitPrice,0),sumActual=budgets.filter(x=>x.year===year).reduce((s,x)=>s+x.actualQty*x.actualUnitPrice,0);
 const saveBudget=async()=>{if(!draft.title.trim())return;const item:BudgetLine={...draft,id:draft.id||"BUD-"+Date.now(),year};setBudgets(old=>[...old.filter(x=>x.id!==item.id),item]);queueWrite({kind:"budget",id:item.id,data:item});setBudgetForm(false);setDraft({...draft,id:"",title:"",estimatedQty:1,estimatedUnitPrice:0,actualQty:0,actualUnitPrice:0});if(online){try{await setDoc(doc(db,"annualBudgets",item.id),{...item,updatedAt:serverTimestamp()},{merge:true});localStorage.setItem(PENDING,JSON.stringify(readPending().filter(x=>!(x.kind==="budget"&&x.id===item.id))))}catch{setMessage("حُفظ بند الموازنة محلياً وأضيف إلى قائمة انتظار المزامنة.")}}else setMessage("حُفظ بند الموازنة محلياً وسيزامن عند عودة الاتصال.")};
 const deleteBudget=async(id:string)=>{if(!confirm("تأكيد حذف بند الموازنة؟"))return;setBudgets(old=>old.filter(x=>x.id!==id));queueWrite({kind:"budget",id,deleted:true});if(online)try{await deleteDoc(doc(db,"annualBudgets",id));localStorage.setItem(PENDING,JSON.stringify(readPending().filter(x=>!(x.kind==="budget"&&x.id===id))))}catch{setMessage("تم الحذف محلياً وأضيف الحذف إلى قائمة انتظار المزامنة.")}else setMessage("تم الحذف محلياً وسيزامن عند عودة الاتصال.")};
 const printBudget=()=>printTable("الموازنة السنوية",String(year),["البند","التصنيف","المعدة","الصنف","الكمية التقديرية","سعر تقديري","الكمية الفعلية","سعر فعلي","فرق التكلفة"],budgets.filter(x=>x.year===year).map(x=>[x.title,x.category,equipment.find(e=>e.id===x.equipmentId)?.name||"",parts.find(p=>p.id===x.partId)?.name||"",String(x.estimatedQty),String(x.estimatedUnitPrice),String(x.actualQty),String(x.actualUnitPrice),String(x.actualQty*x.actualUnitPrice-x.estimatedQty*x.estimatedUnitPrice)]));

 const meterValue=(id:string)=>{const m=meters.find(x=>x.id===id);return m?delta(m):null};
 const sumMeterValues=(items:Meter[])=>{const values=items.map(m=>meterValue(m.id));return values.some(v=>v===null||v<0)?null:values.reduce<number>((s,v)=>s+(v??0),0)};
 const metricText=(value:number|null)=>value===null?"غير مكتمل / يحتاج مراجعة":value.toLocaleString("en");
 const meterDisplay=(id:string)=>{const value=meterValue(id);return value===null?"غير متاح / يحتاج مراجعة":value.toLocaleString("en")};
 const productionMeters=meters.filter(m=>["solar_energy","gen_volvo","gen_cat","gen_cat_big"].includes(m.id));
 const totalGenerated=sumMeterValues(productionMeters);
 const solarGenerated=meterValue("solar_energy");
 const generatorGenerated=sumMeterValues(productionMeters.filter(m=>m.id!=="solar_energy"));
 const gridImported=meterValue("grid");
 const dieselMeters=meters.filter(m=>m.group==="ديزل"&&m.id!=="pump");
 const runningHoursMeters=meters.filter(m=>m.group==="زمن تشغيل");
 const consumptionMeters=meters.filter(m=>["factory","arabia","admin"].includes(m.id));
 const exportPowerBackup=async()=>{if(busy)return;setBusy(true);try{let allMonths=months,allHistory=history,allBudgets=budgets,allSolar=solarLogs,cloudIncluded=false;if(online){try{const [m,h,b,s]=await Promise.all([getDocs(collection(db,"powerStationMonths")),getDocs(collection(db,"powerStationMonthHistory")),getDocs(collection(db,"annualBudgets")),getDocs(collection(db,"solarStationLogs"))]);const merge=(local:any[],docs:any[])=>{const map=new Map(local.map(x=>[String(x.id),x]));docs.forEach(d=>map.set(d.id,{...d.data(),id:d.id}));return [...map.values()]};allMonths=merge(months,m.docs) as MonthRecord[];allHistory=merge(history,h.docs) as MonthArchive[];allBudgets=merge(budgets,b.docs) as BudgetLine[];allSolar=merge(solarLogs,s.docs);cloudIncluded=true;setMonths(allMonths);setHistory(allHistory);setBudgets(allBudgets);setSolarLogs(allSolar)}catch(error){console.warn("تعذر تحميل كل السجلات السحابية قبل النسخ الاحتياطي",error)}}const payload={application:"Aljazeera Maintenance",backupType:"power-budget-complete",schemaVersion:1,exportedAt:new Date().toISOString(),cloudIncluded,months:allMonths,monthHistory:allHistory,annualBudgets:allBudgets,solarStationLogs:allSolar};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json;charset=utf-8"});const fileName="Aljazeera-Power-Backup-"+new Date().toISOString().slice(0,10)+".json";if(Capacitor.isNativePlatform()){const data=await pdfBase64(blob);const saved=await Filesystem.writeFile({path:fileName,data,directory:Directory.Documents,recursive:true});await Share.share({title:"نسخة احتياطية لسجلات محطة القوى",text:"نسخة احتياطية تشمل الشهور والأرشيف والموازنة وسجلات الطاقة الشمسية.",files:[saved.uri]})}else{const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}setMessage("تم تجهيز نسخة احتياطية تضم "+allMonths.length+" سجلات شهرية و"+allHistory.length+" نسخة أرشيفية و"+allSolar.length+" سجل طاقة شمسية و"+allBudgets.length+" بند موازنة."+(cloudIncluded?" وتم تحديثها من السحابة.":" تنبيه: تعذر تأكيد اكتمال بيانات السحابة؛ النسخة تشمل البيانات المتاحة محلياً."))}catch(error){console.error("Power backup export failed",error);setMessage("تعذر إنشاء النسخة الاحتياطية. لم يتم حذف أو تعديل أي سجل.")}finally{setBusy(false)}};
 const printPowerStationReport=()=>{
  const energy=(id:string)=>meterValue(id);
  const capacity:Record<string,number>={gen_volvo:320,gen_cat:300,gen_cat_big:486};
  const n=(v:number|null,d=0)=>v===null?"—":v.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
  const pct=(v:number|null)=>v===null?"—":n(v,1)+"%";
  const generators=[
   {id:"gen_volvo",name:"الفولفو",hoursId:"hours_volvo",dieselId:"diesel_volvo"},
   {id:"gen_cat",name:"الكتربلر",hoursId:"hours_cat",dieselId:"diesel_cat"},
   {id:"gen_cat_big",name:"الكتربلر الكبير",hoursId:"hours_cat_big",dieselId:"diesel_cat_big"}
  ].map(g=>{
   const kw=capacity[g.id],runRaw=meterValue(g.hoursId),actualRaw=energy(g.id),fuelRaw=energy(g.dieselId);
   const run=runRaw!==null&&runRaw>=0?runRaw:null,actual=actualRaw!==null&&actualRaw>=0?actualRaw:null,fuel=fuelRaw!==null&&fuelRaw>=0?fuelRaw:null;
   const monthExpected=kw*monthHours,operatingExpected=run===null?null:kw*run,offHours=run===null?null:Math.max(0,monthHours-run);
   const lost=offHours===null?null:kw*offHours,load=operatingExpected!==null&&operatingExpected>0&&actual!==null?actual/operatingExpected*100:null;
   const fuelRate=actual!==null&&actual>0&&fuel!==null?fuel/actual:null;
   return {...g,kw,run,actual,fuel,monthExpected,operatingExpected,offHours,lost,load,fuelRate,lossPct:lost===null?null:monthExpected?lost/monthExpected*100:0};
  });
  const sumKnown=(key:"actual"|"run"|"fuel"|"operatingExpected"|"offHours"|"lost")=>{
   const values=generators.map(g=>g[key]);return values.some(v=>v===null)?null:values.reduce<number>((s,v)=>s+(v??0),0);
  };
  const solar=solarGenerated!==null&&solarGenerated>=0?solarGenerated:null;
  const generatorTotal=sumKnown("actual"),totalProduced=solar===null||generatorTotal===null?null:solar+generatorTotal;
  const totalOperating=sumKnown("operatingExpected"),totalRun=sumKnown("run"),totalFuel=sumKnown("fuel"),totalOff=sumKnown("offHours"),totalLost=sumKnown("lost");
  const totalLoad=totalOperating!==null&&totalOperating>0&&generatorTotal!==null?generatorTotal/totalOperating*100:null;
  const totalFuelRate=generatorTotal!==null&&generatorTotal>0&&totalFuel!==null?totalFuel/generatorTotal:null;
  const headers=["رقم المولد","القدرة التصميمية<br>KW","الطاقة المتوقعة<br>شهر كامل<br>KWh","الطاقة المنتجة فعلياً<br>KWh","زمن التشغيل الفعلي<br>hrs","المتوقع حسب التشغيل<br>KWh","التحميل الشهري<br>%","استهلاك الديزل<br>Ltr","الديزل لكل كيلووات<br>Ltr/KWh","زيت إضافة<br>Ltr","زيت تغيير<br>Ltr","الزيت لكل كيلووات<br>Ltr/KWh","ساعات عدم التشغيل<br>hrs","الطاقة الضائعة<br>KWh","نسبة الطاقة الضائعة<br>%"];
  const rows=generators.map(g=>[g.name,n(g.kw),n(g.monthExpected),n(g.actual),n(g.run),n(g.operatingExpected),pct(g.load),n(g.fuel),n(g.fuelRate,3),"—","—","—",n(g.offHours),n(g.lost),pct(g.lossPct)]);
  rows.push(["Total",n(1106),n(1106*monthHours),n(generatorTotal),n(totalRun),n(totalOperating),pct(totalLoad),n(totalFuel),n(totalFuelRate,3),"—","—","—",n(totalOff),n(totalLost),pct(totalLost===null?null:(1106*monthHours?totalLost/(1106*monthHours)*100:0))]);
  const summary=[
   ["الطاقة الشمسية",solar===null?"مراجعة العداد":n(solar)+" kWh","إجمالي الطاقة المنتجة",totalProduced===null?"غير مكتمل / مراجعة العدادات":n(totalProduced)+" kWh"],
   ["كهرباء مشتراة",gridImported===null?"مراجعة العداد":n(gridImported)+" kWh","منها المولدات",generatorTotal===null?"غير مكتمل / مراجعة العدادات":n(generatorTotal)+" kWh"]
  ];
  const subtitle="Month: "+monthLabel+"  |  No. of Hours / Per Month: "+monthHours;
  printTable("تقرير محطة القوى الشهري",subtitle,headers,rows,"landscape",summary);
 };
 const printEnergyProductionReport=()=>{
  const solarValue=solarGenerated!==null&&solarGenerated>=0?solarGenerated:null;
  const generatorValue=generatorGenerated!==null&&generatorGenerated>=0?generatorGenerated:null;
  const totalValue=totalGenerated!==null&&totalGenerated>=0?totalGenerated:null;
  const energyRows=productionMeters.map(m=>{
   const value=delta(m),valid=value!==null&&value>=0;
   return [m.name,m.start||"—",m.end||"—",`${m.end||"—"} − ${m.start||"—"}`,valid?value.toLocaleString("en-US"):"مراجعة العداد",value!==null&&value<0?"فرق سالب؛ مراجعة قراءة العداد":"فرق قراءة العداد التراكمي"];
  });
  const display=(v:number|null)=>v===null?"غير مكتمل / مراجعة العدادات":v.toLocaleString("en-US");
  energyRows.push(["الإجمالي","—","—","—",display(totalValue),"إجمالي إنتاج المولدات والطاقة الشمسية"]);
  energyRows.push(["منها الطاقة الشمسية","—","—","—",display(solarValue),"عداد الطاقة المنتجة من الطاقة الشمسية"]);
  energyRows.push(["منها المولدات","—","—","—",display(generatorValue),"مولد الفولفو والكتربلر والكتربلر الكبير"]);
  printTable("تقرير الطاقة المنتجة",`${month} · الشهر السابق للترحيل: ${previous?.month||"لا يوجد"}`,["مصدر الإنتاج","قراءة بداية الشهر","قراءة نهاية الشهر","معادلة الاحتساب","الطاقة المنتجة (kWh)","ملاحظات"],energyRows,"landscape");
 };

 const roleCanManage=["admin","مدير عام","delegatedAdmin","مدير مفوض","GeneralManager","generalManager","general_manager","general manager"].includes(userRole);
 return <section className="panel">
 <div className="panel-head"><div><h2>مركز التقارير ومحطة القوى والموازنة</h2><p>تقارير زمنية مترابطة · حسابات عدادات تلقائية · متابعة التكاليف</p></div><span className={online?"status good":"status warn"}>{online?"متصل":"حفظ محلي"}</span></div>
 <div className="backup-actions no-print"><button className={tab==="reports"?"primary":"secondary"} onClick={()=>setTab("reports")}>التقارير والطباعة</button><button className={tab==="power"?"primary":"secondary"} onClick={()=>setTab("power")}>محطة القوى والطاقة</button><button className={tab==="budget"?"primary":"secondary"} onClick={()=>setTab("budget")}>الموازنة السنوية</button></div>
 {message&&<p className="hint">{message}</p>}
 {tab==="reports"&&<><h3>تقارير حسب الفترة</h3><div className="user-create-form no-print"><label className="field">من تاريخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="field">إلى تاريخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label className="field">من وقت<input type="time" value={fromTime} onChange={e=>setFromTime(e.target.value)}/></label><label className="field">إلى وقت<input type="time" value={toTime} onChange={e=>setToTime(e.target.value)}/></label></div><div className="report-grid"><div><b>{visibleTx.length}</b><span>حركة مخزن</span></div><div><b>{visibleTasks.length}</b><span>مهمة صيانة</span></div><div><b>{visibleExpenses.length}</b><span>مصروف معدة</span></div><div><b>{visibleTx.filter(x=>x.type==="صرف").reduce((s,x)=>s+x.quantity,0)}</b><span>كمية منصرفة</span></div><div><b>{solarDailyTotal.toLocaleString("en-US")}</b><span>إنتاج شمسي مسجل بالورديات (kWh)</span></div></div><div className="backup-actions no-print"><button className="primary" onClick={printStock}>طباعة حركة المخازن PDF</button><button className="secondary" onClick={()=>printMaint("preventive")}>تقرير الوقائية</button><button className="secondary" onClick={()=>printMaint("breakdown")}>تقرير الفجائية</button><button className="secondary" onClick={()=>printMaint("all")}>الأعمال المنفذة</button><button className="secondary" onClick={()=>printTable("مصروفات المعدات",`من ${from} إلى ${to}`,["التاريخ","المعدة","البيان","القيمة","العملة","بواسطة"],visibleExpenses.map(x=>[x.date,x.equipmentName,x.description,String(x.amount),x.currency,x.by]))}>صرفية المعدات</button><button className="secondary" onClick={printDaily}>سجلات العمل اليومي</button><button className="secondary" onClick={printHours}>ساعات تشغيل المجمدة 3</button></div><p className="hint">يعرض تقرير الصيانة الأعمال التي تاريخ استحقاقها ضمن الفترة. راجع النتائج قبل اعتماد التقرير النهائي.</p></>}
 {tab==="power"&&<><div className="subpanel no-print"><h3>أرشيف سجلات محطة القوى لكل الشهور والسنين</h3><div className="user-create-form"><label className="field">البحث عن شهر<input type="month" value={historyMonth} onChange={e=>setHistoryMonth(e.target.value)}/></label><span className="hint">عدد النسخ المؤرشفة: {history.length}</span></div><div className="table-wrap"><table><thead><tr><th>الشهر</th><th>النسخة</th><th>تاريخ الحفظ</th><th>حفظ بواسطة</th><th>الإجراء</th></tr></thead><tbody>{history.filter(x=>!historyMonth||x.month===historyMonth).sort((a,b)=>b.savedAt.localeCompare(a.savedAt)).map(x=><tr key={x.id}><td>{x.month}</td><td>{x.revision}</td><td>{new Date(x.savedAt).toLocaleString("ar-YE")}</td><td>{x.savedBy}</td><td><button className="small-btn" onClick={()=>printTable("نسخة أرشيفية محفوظة - محطة القوى",`${x.month} · النسخة رقم ${x.revision} · حفظ بتاريخ ${new Date(x.savedAt).toLocaleString("ar-YE")}`,["المجموعة","العداد","بداية الشهر","نهاية الشهر","الفارق المحسوب","الوحدة","السعر"],x.record.meters.map(m=>[m.group,m.name,m.start||"—",m.end||"—",delta(m)===null?"غير مكتمل":delta(m)!<0?"مراجعة العداد":String(delta(m)),m.unit,m.price||"—"]),"landscape")}>فتح الشهر للطباعة</button></td></tr>)}</tbody></table></div></div><div className="user-create-form no-print"><label className="field">الشهر<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><label className="field">الشهر السابق المستخدم للترحيل<span>{previous?.month||"لا يوجد سجل سابق"}</span></label><button className="primary" onClick={saveMonth} disabled={busy||!roleCanManage}>حفظ سجل الشهر</button></div><div className="backup-actions no-print"><button className="secondary" onClick={()=>void exportPowerBackup()} disabled={busy}>تنزيل / مشاركة نسخة احتياطية كاملة لسجلات محطة القوى</button></div><div className="report-grid"><div><b>{metricText(sumMeterValues(meters.filter(x=>x.group==="طاقة كهربائية")))}</b><span>إجمالي فروق الطاقة kWh</span></div><div><b>{metricText(sumMeterValues(meters.filter(x=>x.group==="ديزل")))}</b><span>فروق عدادات الديزل (لتر)</span></div><div><b>{metricText(sumMeterValues(meters.filter(x=>x.group==="طاقة شمسية")))}</b><span>الطاقة الشمسية المنتجة (kWh)</span></div><div><b>{metricText(sumMeterValues(meters.filter(x=>x.group==="زمن تشغيل")))}</b><span>ساعات تشغيل المولدات</span></div><div><b>{meters.filter(x=>x.group==="طاقة كهربائية").some(m=>delta(m)===null||delta(m)!<0)?"مراجعة القراءة":meters.filter(x=>x.group==="طاقة كهربائية").reduce((s,m)=>s+delta(m)!*Number(m.price||0),0).toLocaleString("en")}</b><span>قيمة الكهرباء حسب السعر المدخل</span></div><div><b>{solarMonthTotal.toLocaleString("en-US")}</b><span>إنتاج الورديات الشمسية خلال الشهر (kWh)</span></div></div>{groups.map(g=><div className="subpanel" key={g}><h3>{g==="ديزل"?"عدادات الديزل":g==="طاقة كهربائية"?"عدادات الطاقة الكهربائية":g==="طاقة شمسية"?"عداد الطاقة الشمسية":g==="زمن تشغيل"?"عدادات زمن تشغيل الآلات":"خزانات الديزل"}</h3><div className="table-wrap"><table><thead><tr><th>العداد / الصنف</th><th>بداية الشهر</th><th>نهاية الشهر</th><th>الفارق المحسوب</th><th>الوحدة</th><th>السعر</th></tr></thead><tbody>{meters.filter(m=>m.group===g).map(m=><tr key={m.id}><td>{m.name}</td><td><input className="table-input" type="number" value={m.start} readOnly={!roleCanManage} onChange={e=>updateMeter(m.id,"start",e.target.value)}/></td><td><input className="table-input" type="number" value={m.end} readOnly={!roleCanManage} onChange={e=>updateMeter(m.id,"end",e.target.value)}/></td><td><b>{delta(m)===null?"—":delta(m)!<0?"مراجعة تصفير العداد":delta(m)!.toLocaleString("en")}</b></td><td>{m.unit}</td><td><input className="table-input" type="number" value={m.price} readOnly={!roleCanManage} onChange={e=>updateMeter(m.id,"price",e.target.value)}/></td></tr>)}</tbody></table></div></div>)}<div className="backup-actions no-print"><button className="primary" onClick={printPowerStationReport}>طباعة تقرير محطة القوى PDF</button><button className="secondary" onClick={printEnergyProductionReport}>طباعة تقرير الطاقة المنتجة PDF</button></div><p className="hint">ترحيل تلقائي: قراءة نهاية كل شهر تُستخدم كبداية للشهر التالي، بما في ذلك ديسمبر إلى يناير. عند تغيير قراءة نهاية شهر سابق، تتحدث بداية الشهر التالي تلقائياً عند فتحه. تقارير محطة القوى والطاقة تسحب الفروق من سجل العدادات نفسه دون إعادة إدخال. إذا كانت القراءة ناقصة أو النهاية أقل من البداية، تظهر للمراجعة ولا تُعامل كقيمة صفرية صحيحة. ساعات الشهر التقويمية = عدد الأيام × 24.</p></>}
 {tab==="budget"&&<><div className="user-create-form no-print"><label className="field">السنة<input type="number" value={year} onChange={e=>setYear(Number(e.target.value))}/></label><button className="primary" onClick={()=>{setDraft(d=>({...d,year}));setBudgetForm(true)}} disabled={!roleCanManage}>إضافة بند للموازنة</button><button className="secondary" onClick={printBudget}>طباعة الموازنة PDF</button></div><div className="report-grid"><div><b>{sumEstimated.toLocaleString("en")}</b><span>إجمالي تقديري</span></div><div><b>{sumActual.toLocaleString("en")}</b><span>إجمالي فعلي</span></div><div><b>{(sumEstimated-sumActual).toLocaleString("en")}</b><span>المتبقي مقابل التقدير</span></div><div><b>{budgets.filter(x=>x.year===year).length}</b><span>بنود الموازنة</span></div></div><div className="table-wrap"><table><thead><tr><th>البند</th><th>التصنيف</th><th>المعدة</th><th>قطعة الغيار</th><th>كمية تقديرية</th><th>سعر تقديري</th><th>كمية فعلية</th><th>سعر فعلي</th><th>الإجمالي الفعلي</th><th>إدارة</th></tr></thead><tbody>{budgets.filter(x=>x.year===year).map(x=><tr key={x.id}><td>{x.title}</td><td>{x.category}</td><td>{equipment.find(e=>e.id===x.equipmentId)?.name||"—"}</td><td>{parts.find(p=>p.id===x.partId)?.name||"—"}</td><td>{x.estimatedQty}</td><td>{x.estimatedUnitPrice}</td><td>{x.actualQty}</td><td>{x.actualUnitPrice}</td><td>{(x.actualQty*x.actualUnitPrice).toLocaleString("en")}</td><td>{roleCanManage&&<div className="stock-actions"><button className="small-btn" onClick={()=>{setDraft(x);setBudgetForm(true)}}>تعديل</button><button className="small-btn danger-btn" onClick={()=>void deleteBudget(x.id)}>حذف</button></div>}</td></tr>)}</tbody></table></div>{budgetForm&&<div className="modal-backdrop" onClick={()=>setBudgetForm(false)}><form className="modal" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();void saveBudget()}}><div className="panel-head"><h3>بند الموازنة السنوية</h3><button type="button" className="icon-btn" onClick={()=>setBudgetForm(false)}>×</button></div><label className="field">اسم البند<input required value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))}/></label><label className="field">التصنيف<select value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}><option>قطع غيار</option><option>وقود</option><option>كهرباء</option><option>صيانة خارجية</option><option>تشغيل</option><option>أخرى</option></select></label><label className="field">المعدة<select value={draft.equipmentId} onChange={e=>setDraft(d=>({...d,equipmentId:e.target.value}))}><option value="">عام / غير محدد</option>{equipment.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label><label className="field">قطعة الغيار<select value={draft.partId} onChange={e=>setDraft(d=>({...d,partId:e.target.value}))}><option value="">غير مرتبط</option>{parts.map(x=><option value={x.id} key={x.id}>{x.name} ({x.code})</option>)}</select></label><div className="user-create-form"><label className="field">الكمية التقديرية<input type="number" min="0" value={draft.estimatedQty} onChange={e=>setDraft(d=>({...d,estimatedQty:Number(e.target.value)}))}/></label><label className="field">السعر التقديري<input type="number" min="0" value={draft.estimatedUnitPrice} onChange={e=>setDraft(d=>({...d,estimatedUnitPrice:Number(e.target.value)}))}/></label><label className="field">الكمية الفعلية<input type="number" min="0" value={draft.actualQty} onChange={e=>setDraft(d=>({...d,actualQty:Number(e.target.value)}))}/></label><label className="field">السعر الفعلي<input type="number" min="0" value={draft.actualUnitPrice} onChange={e=>setDraft(d=>({...d,actualUnitPrice:Number(e.target.value)}))}/></label></div><label className="field">ملاحظات<textarea value={draft.note} onChange={e=>setDraft(d=>({...d,note:e.target.value}))}/></label><button className="primary full" type="submit">حفظ البند</button></form></div>}</>}
 </section>
}
