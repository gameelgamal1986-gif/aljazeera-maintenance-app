import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDocs, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";

type Task={id:string;title:string;equipment:string;due:string;assignedTo?:string;status:string;result?:string;planId?:string;intervalDays?:number;maintenanceType?:string;frequency?:string};
type Report={taskId:string;equipment?:string;taskTitle?:string;maintenanceType?:string;dueDate?:string;technician:string;completedAt:string;checklist:string[];notes:string;parts:string;recommendation:string;status:"pending"|"returned"|"approved";managerNote?:string;approvedBy?:string;approvedAt?:string};
type Props={tasks:Task[];userRole:string;userEmail:string;online:boolean;canManage?:boolean;canDelete?:boolean;onTaskChange?:(id:string,status:string,result:string)=>void;onEdit?:(id:string)=>void;onDelete?:(id:string)=>void;onTaskAdd?:(task:Task)=>void;onPlanCycleComplete?:(planId:string,nextDueDate:string,lastCompletedAt:string)=>void;initialSelectedTaskId?:string};
const CHECKS=["فحص الحالة التشغيلية العامة","فحص النظافة وإزالة الأوساخ والترسبات","فحص المحركات والمراوح والسيور","فحص المضخات وخطوط المياه والرش","فحص التوصيلات الكهربائية وأجهزة الحماية","تسجيل درجات الحرارة والضغوط والقراءات","فحص التسربات والاهتزازات والأصوات غير الطبيعية"];
const checksFor=(equipment:string,title:string)=>{const v=(equipment+" "+title).toLowerCase();if(v.includes("كندنسر")||v.includes("condenser"))return ["فحص جسم الكندنسر والحوض وإزالة الترسبات","فحص مستوى مياه الحوض والعوامة والتغذية","فحص مضخة الرش وخطوط المياه والفوهات","فحص المروحة والمحرك والسيور والاهتزاز","قياس TDS و pH وتسجيل النتائج","تسجيل درجات حرارة الدخول والخروج والضغط"];if(v.includes("ضاغط")||v.includes("compressor")||v.includes("sabroe")||v.includes("bitzer"))return ["فحص مستوى الزيت وحالته","فحص ضغط السحب والطرد","فحص درجات حرارة السحب والطرد والزيت","فحص التسربات والاهتزازات والأصوات","فحص نظام التبريد والتزييت والحماية","تسجيل ساعات التشغيل والأمبير"];if(v.includes("مضخة")||v.includes("pump"))return ["فحص التسربات في جسم المضخة والأختام","فحص ضغط السحب والطرد والتدفق","فحص المحرك والأمبير والحرارة","فحص المحامل والاهتزازات والأصوات","فحص القواعد والوصلات","تنظيف المصفاة وتسجيل القراءات"];return CHECKS;};
const localYmd=(date=new Date())=>date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
const today=()=>localYmd();
function printOrder(t:Task,r?:Report){
 const esc=(v:unknown)=>String(v??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
 const rows=[["رقم أمر العمل",t.id],["المعدة",t.equipment],["المهمة",t.title],["نوع الصيانة",r?.maintenanceType||t.maintenanceType||t.frequency||"غير محدد"],["تاريخ الاستحقاق",t.due],["الفني المسؤول",t.assignedTo||"يحدد من الإدارة"],["الحالة",t.status],["قائمة الفحص القياسية للمعدة",checksFor(t.equipment,t.title).join(" • ")],["قائمة الأعمال المحددة",checksFor(t.equipment,t.title).join(" • ")],["عدد الأعمال المنفذة",r?.checklist.length??0],["الأعمال المنفذة",r?.checklist.join(" • ")||"تُستكمل بواسطة الفني"],["تاريخ الإنجاز",r?.completedAt||"—"],["الفني",r?.technician||"—"],["ملاحظات الفني",r?.notes||"—"],["قطع الغيار",r?.parts||"—"],["التوصيات",r?.recommendation||"—"],["حالة التقرير","مكتمل تلقائياً"],["تم الإغلاق بواسطة",r?.approvedBy||"النظام تلقائياً"]];
 const w=window.open("","_blank","width=900,height=700");if(!w){alert("اسمح بفتح النوافذ المنبثقة لطباعة أمر الصيانة.");return}
 w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>أمر صيانة ${esc(t.id)}</title><style>body{font-family:Arial,Tahoma;padding:24px;color:#17212b}header{text-align:center;border-bottom:3px double #234;padding-bottom:12px}h1{font-size:20px;margin:5px}h2{font-size:19px}table{width:100%;border-collapse:collapse;margin-top:18px}td{border:1px solid #777;padding:9px;vertical-align:top}td:first-child{font-weight:bold;width:28%;background:#f1f4f7}.sign{display:flex;justify-content:space-between;margin-top:55px}.foot{text-align:center;margin-top:28px;font-size:11px}@media print{body{padding:8mm}}</style></head><body><header><h1>Al-Jazira Marine Resources Company</h1><b>AL-JAZIRA MARINE RESOURSE CO. LTD.</b><div>KILO 4 - HODEIDAH - R.Y · MAINT DEPT. 2</div><div>شركة الجزيرة للموارد البحرية · الحديدة - اليمن</div></header><h2>أمر عمل صيانة / MAINTENANCE WORK ORDER</h2><table>${rows.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table><div class="sign"><span>الفني: ........................</span><span>سجل النظام: ........................</span><span>إغلاق النظام: ........................</span></div><div class="foot">نظام الجزيرة للصيانة والمخزون · نسخة رسمية للطباعة أو الحفظ PDF</div><script>window.onload=()=>window.print()</script></body></html>`);w.document.close();
}
export default function MaintenanceWorkflow({tasks,userRole,userEmail,online,canManage=false,canDelete=false,onTaskChange,onEdit,onDelete,onTaskAdd,onPlanCycleComplete,initialSelectedTaskId}:Props){
 const [reports,setReports]=useState<Record<string,Report>>(()=>{try{return JSON.parse(localStorage.getItem("aljazeera-maintenance-reports-v1")||"{}")}catch{return {}}});
 const [selected,setSelected]=useState("");const [notes,setNotes]=useState("");const [parts,setParts]=useState("");const [recommendation,setRecommendation]=useState("");const [checked,setChecked]=useState<string[]>([]);const [busy,setBusy]=useState(false);
 const [search,setSearch]=useState("");const [from,setFrom]=useState("");const [to,setTo]=useState("");const [equipmentFilter,setEquipmentFilter]=useState("");
 useEffect(()=>{localStorage.setItem("aljazeera-maintenance-reports-v1",JSON.stringify(reports))},[reports]);
 useEffect(()=>{if(initialSelectedTaskId&&tasks.some(t=>t.id===initialSelectedTaskId&&t.status!=="مكتملة"&&reports[initialSelectedTaskId]?.status!=="approved"))setSelected(initialSelectedTaskId)},[initialSelectedTaskId,tasks,reports]);
 useEffect(()=>{if(!online)return;let q:any[]=[];try{q=JSON.parse(localStorage.getItem("aljazeera-maintenance-outbox-v1")||"[]")}catch{}if(!q.length)return;(async()=>{const left=[];for(const x of q){try{await setDoc(doc(db,x.collection||"maintenanceTasks",x.id),x.data,{merge:true})}catch{left.push(x)}}localStorage.setItem("aljazeera-maintenance-outbox-v1",JSON.stringify(left))})()},[online]);
 useEffect(()=>{if(!online)return;Promise.allSettled([getDocs(collection(db,"maintenanceTasks")),getDocs(collection(db,"maintenanceReports"))]).then(results=>{const next={...reports};for(const result of results)if(result.status==="fulfilled")result.value.docs.forEach(d=>{const x=d.data();const report=(x.completionReport||x) as Report;if(report?.taskId||report?.technician)next[d.id]=report});setReports(next)}).catch(()=>{})},[online]);
 const pending=useMemo(()=>tasks.filter(t=>reports[t.id]?.status==="pending"),[tasks,reports]);
 const dueSoon=useMemo(()=>tasks.filter(t=>{const d=new Date(t.due+"T00:00:00");const delta=Math.ceil((d.getTime()-new Date(today()+"T00:00:00").getTime())/86400000);return delta>=0&&delta<=2&&reports[t.id]?.status!=="approved"&&t.status!=="مكتملة"}),[tasks,reports]);
 const history=useMemo(()=>{const byId=new Map(tasks.map(t=>[t.id,t]));Object.values(reports).forEach(r=>{if(!byId.has(r.taskId))byId.set(r.taskId,{id:r.taskId,title:r.taskTitle||"تقرير صيانة مؤرشف",equipment:r.equipment||"غير محدد",due:r.dueDate||r.completedAt,assignedTo:r.technician,status:r.status==="approved"?"مكتملة":"قيد التنفيذ"})});return [...byId.values()].filter(t=>{const r=reports[t.id];if(!r)return false;const hay=(t.id+" "+t.equipment+" "+t.title+" "+(r?.technician||"")+" "+(r?.notes||"")+" "+(r?.maintenanceType||"")).toLowerCase();const d=r?.completedAt||t.due;return (!search||hay.includes(search.toLowerCase()))&&(!from||d>=from)&&(!to||d<=to)&&(!equipmentFilter||t.equipment===equipmentFilter)}).sort((a,b)=>(reports[b.id]?.completedAt||b.due).localeCompare(reports[a.id]?.completedAt||a.due))},[tasks,reports,search,from,to,equipmentFilter]);
 const persist=async(id:string,data:any,collectionName="maintenanceTasks")=>{if(online){await setDoc(doc(db,collectionName,id),data,{merge:true})}else{const q=JSON.parse(localStorage.getItem("aljazeera-maintenance-outbox-v1")||"[]");q.push({collection:collectionName,id,data:{...data,updatedAt:new Date().toISOString()}});localStorage.setItem("aljazeera-maintenance-outbox-v1",JSON.stringify(q))}};
 const submit=async()=>{
  const task=tasks.find(t=>t.id===selected);
  if(!task||!checked.length||!notes.trim()){alert("حدد الأعمال المنفذة واكتب ملاحظات التنفيذ.");return}
  setBusy(true);
  const completedAt=today(),lastCompletedAt=new Date().toISOString();
  const report:Report={taskId:task.id,equipment:task.equipment,taskTitle:task.title,maintenanceType:task.maintenanceType||task.frequency||"غير محدد",dueDate:task.due,technician:userEmail,completedAt,checklist:checked,notes:notes.trim(),parts:parts.trim(),recommendation:recommendation.trim(),status:"approved",approvedBy:"النظام تلقائياً",approvedAt:completedAt};
  try{
   const taskCompletion={status:"مكتملة",result:report.notes,completionReport:report,completedBy:userEmail,completedAt:online?serverTimestamp():lastCompletedAt,closedBy:"النظام تلقائياً",closedAt:online?serverTimestamp():lastCompletedAt};
   if(online){
    const batch=writeBatch(db);
    batch.set(doc(db,"maintenanceTasks",task.id),taskCompletion,{merge:true});
    batch.set(doc(db,"maintenanceReports",task.id),report,{merge:true});
    await batch.commit();
   }else{
    await persist(task.id,taskCompletion);
    await persist(task.id,report,"maintenanceReports");
   }
   setReports(v=>({...v,[task.id]:report}));onTaskChange?.(task.id,"مكتملة",report.notes);
   if(task.planId){
    const siblings=tasks.filter(x=>x.planId===task.planId&&x.due===task.due),allDone=siblings.every(x=>x.id===task.id||reports[x.id]?.status==="approved"||x.status==="مكتملة");
    if(allDone){
     const base=new Date(Math.max(Date.parse(task.due+"T00:00:00"),Date.parse(completedAt+"T00:00:00")));base.setDate(base.getDate()+(task.intervalDays||30));const nextDueDate=localYmd(base);
     const planData={lastCompletedAt:online?serverTimestamp():lastCompletedAt,nextDueDate,updatedAt:online?serverTimestamp():lastCompletedAt};
     const ordered=[...siblings].sort((a,b)=>a.id.localeCompare(b.id));
     const nextTasks:Task[]=[];
     const outbox:any[]=[];
     if(online){
      const cycleBatch=writeBatch(db);
      cycleBatch.set(doc(db,"maintenancePlans",task.planId),planData,{merge:true});
      for(let i=0;i<ordered.length;i++){
       const source=ordered[i],nextId=task.planId+"-"+nextDueDate+"-"+i;
       if(tasks.some(x=>x.id===nextId))continue;
       const nextTask:Task={...source,id:nextId,due:nextDueDate,status:"مجدولة",result:""};
       nextTasks.push(nextTask);
       cycleBatch.set(doc(db,"maintenanceTasks",nextId),{title:nextTask.title,equipment:nextTask.equipment,due:nextTask.due,assignedTo:nextTask.assignedTo||"",status:"مجدولة",planId:task.planId,intervalDays:task.intervalDays||30,maintenanceType:task.maintenanceType||"وقائية",frequency:task.frequency||"monthly",createdBy:userEmail,createdAt:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true});
      }
      await cycleBatch.commit();
     }else{
      outbox.push({collection:"maintenancePlans",id:task.planId,data:planData});
      for(let i=0;i<ordered.length;i++){
       const source=ordered[i],nextId=task.planId+"-"+nextDueDate+"-"+i;
       if(tasks.some(x=>x.id===nextId))continue;
       const nextTask:Task={...source,id:nextId,due:nextDueDate,status:"مجدولة",result:""};
       nextTasks.push(nextTask);
       outbox.push({collection:"maintenanceTasks",id:nextId,data:{title:nextTask.title,equipment:nextTask.equipment,due:nextTask.due,assignedTo:nextTask.assignedTo||"",status:"مجدولة",planId:task.planId,intervalDays:task.intervalDays||30,maintenanceType:task.maintenanceType||"وقائية",frequency:task.frequency||"monthly",createdBy:userEmail,createdAt:lastCompletedAt,updatedAt:lastCompletedAt}});
      }
      const queue=JSON.parse(localStorage.getItem("aljazeera-maintenance-outbox-v1")||"[]");
      queue.push(...outbox);
      localStorage.setItem("aljazeera-maintenance-outbox-v1",JSON.stringify(queue));
     }
     onPlanCycleComplete?.(task.planId,nextDueDate,lastCompletedAt);
     nextTasks.forEach(nextTask=>onTaskAdd?.(nextTask));
    }
   }
   setSelected("");setNotes("");setParts("");setRecommendation("");setChecked([]);
   alert(online?"تم إغلاق مهمة الصيانة تلقائياً وحفظ التقرير وتحديث دورة الخطة.":"تم حفظ التنفيذ محلياً وسيُزامن تلقائياً عند عودة الإنترنت.");
  }catch(e){alert("تعذر حفظ التنفيذ: "+(e instanceof Error?e.message:"خطأ غير معروف"))}
  finally{setBusy(false)}
 };
 const addTask=()=>{if(!canManage||!onTaskAdd)return;const title=prompt("وصف مهمة الصيانة الجديدة:");if(!title?.trim())return;const equipment=prompt("اسم المعدة أو رقمها:");if(!equipment?.trim())return;const due=prompt("تاريخ الاستحقاق YYYY-MM-DD:",today());if(!due||!/^\d{4}-\d{2}-\d{2}$/.test(due)){alert("التاريخ غير صحيح.");return}const assignedTo=prompt("الفني المسؤول (اختياري):")||"";onTaskAdd({id:"WO-"+Date.now(),title:title.trim(),equipment:equipment.trim(),due,assignedTo,status:"مجدولة"});};
 return <section className="subpanel maintenance-workflow">
 <div className="panel-head"><div><h3>أوامر الصيانة والتنفيذ التلقائي</h3><p>إغلاق المهمة وتحديث الخطة وحفظ التقرير تلقائياً بعد تسجيل التنفيذ</p></div></div>
 {canManage&&<div className="stock-actions"><button className="primary" type="button" onClick={addTask}>＋ إضافة أمر صيانة</button></div>}
 {dueSoon.length>0&&<div className="offline-note"><div className="note-icon">🔔</div><div><b>تنبيه صيانة مسبق</b><p>توجد {dueSoon.length} مهمة تستحق خلال اليومين القادمين.</p></div></div>}
 {dueSoon.map(t=><div className="stock-actions" key={"due-"+t.id}><b>{t.equipment} · {t.title} · {t.due}</b><button className="small-btn" type="button" onClick={()=>printOrder(t,reports[t.id])}>أمر صيانة PDF</button></div>)}
 <div className="table-wrap"><table><thead><tr><th>رقم الأمر</th><th>المعدة / المهمة</th><th>الموعد</th><th>الفني</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id}><td>{t.id}</td><td><b>{t.equipment}</b><br/>{t.title}</td><td>{t.due}</td><td>{t.assignedTo||"غير محدد"}</td><td>{reports[t.id]?.status==="pending"?"سجل قديم غير مكتمل":reports[t.id]?.status==="approved"?"مكتملة تلقائياً":reports[t.id]?.status==="returned"?"معادة للفني":t.status}</td><td><div className="stock-actions"><button className="small-btn" type="button" onClick={()=>printOrder(t,reports[t.id])}>طباعة PDF</button>{canManage&&<button className="small-btn" type="button" onClick={()=>onEdit?.(t.id)}>تعديل</button>}{canDelete&&<button className="small-btn danger-btn" type="button" onClick={()=>onDelete?.(t.id)}>حذف</button>}</div></td></tr>)}</tbody></table>{!tasks.length&&<div className="empty">لا توجد مهام حالياً</div>}</div>
 <div className="subpanel"><h3>تقرير إنجاز الفني</h3><label className="field">اختر المهمة<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">اختر مهمة صيانة</option>{tasks.filter(t=>reports[t.id]?.status!=="approved").map(t=><option key={t.id} value={t.id}>{t.equipment} · {t.title} · {t.due}</option>)}</select></label>
 {selected&&<><div className="field"><b>قائمة الفحص الخاصة بالمعدة (حدد ما تم تنفيذه)</b><p>عدد الأعمال المحددة: {checksFor(tasks.find(t=>t.id===selected)?.equipment||"",tasks.find(t=>t.id===selected)?.title||"").length}</p>{checksFor(tasks.find(t=>t.id===selected)?.equipment||"",tasks.find(t=>t.id===selected)?.title||"").map(x=><label key={x} style={{display:"flex",gap:8,margin:"8px 0"}}><input type="checkbox" checked={checked.includes(x)} onChange={e=>setChecked(v=>e.target.checked?[...v,x]:v.filter(y=>y!==x))}/>{x}</label>)}</div><label className="field">ملاحظات الفني *<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="الأعمال المنفذة، القراءات، حالة المعدة والملاحظات..."/></label><label className="field">قطع الغيار المستخدمة<input value={parts} onChange={e=>setParts(e.target.value)} placeholder="اسم القطعة والكمية، إن وجدت"/></label><label className="field">التوصيات والمتابعة<input value={recommendation} onChange={e=>setRecommendation(e.target.value)} placeholder="أعمال إضافية مطلوبة أو موعد متابعة"/></label><button className="primary" type="button" disabled={busy} onClick={submit}>تسجيل التنفيذ وإغلاق المهمة تلقائياً</button></>}
 </div>
 <div className="subpanel"><h3>أرشيف الصيانة والبحث</h3><div className="search"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث برقم الأمر أو الخطة أو المعدة أو نوع الصيانة أو الفني أو الملاحظات"/></div><div className="stock-actions"><label className="field">من تاريخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="field">إلى تاريخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label className="field">المعدة<select value={equipmentFilter} onChange={e=>setEquipmentFilter(e.target.value)}><option value="">كل المعدات</option>{Array.from(new Set([...tasks.map(t=>t.equipment),...Object.values(reports).map(r=>r.equipment||"").filter(Boolean)])).map(x=><option key={x}>{x}</option>)}</select></label></div><div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>المعدة</th><th>المهمة</th><th>الفني</th><th>الحالة</th><th>التقرير</th></tr></thead><tbody>{history.filter(t=>reports[t.id]).map(t=><tr key={t.id}><td>{reports[t.id].completedAt}</td><td>{t.equipment}</td><td>{t.title}</td><td>{reports[t.id].technician}</td><td>{reports[t.id].status==="approved"?"مكتملة تلقائياً":reports[t.id].status==="pending"?"سجل قديم":"معدلة"}</td><td><button className="small-btn" type="button" onClick={()=>printOrder(t,reports[t.id])}>طباعة PDF</button></td></tr>)}</tbody></table>{!history.some(t=>reports[t.id])&&<div className="empty">لا توجد تقارير مطابقة لخيارات البحث.</div>}</div></div>
 </section>;
}
