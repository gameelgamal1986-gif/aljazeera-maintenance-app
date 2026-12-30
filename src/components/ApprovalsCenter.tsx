import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDocs, onSnapshot, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { CheckCircle2, RefreshCw, Search, XCircle } from "lucide-react";
import { db } from "../firebase";

type ApprovalItem = { id:string; source:string; sourceLabel:string; targetPage:string; title:string; subtitle:string; date:string; by:string; status:string; data:Record<string,any> };
type Props = { userRole:string; userEmail:string; online:boolean; onNavigate:(page:string)=>void; onPendingCount?:(count:number)=>void; onApproveIssue:(id:string)=>Promise<void>; onRejectIssue:(id:string)=>Promise<void>; onApprovePurchase:(id:string)=>Promise<void> };
const MANAGERS = ["admin","مدير عام","delegatedAdmin","مدير مفوض","GeneralManager","generalManager","general_manager","general manager"];
const SOURCES:[string,string,string][] = [
 ["inventoryRequests","طلبات الصرف","إدارة المخازن"],["purchaseRequests","طلبات الشراء اليدوية والآلية","إدارة المخازن"],
 ["maintenanceReports","تقارير تنفيذ الصيانة","أوامر الصيانة"],["workOrders","أوامر العمل","أوامر الصيانة"],["maintenanceTasks","مهام الصيانة المنفذة","مهام الصيانة"],
 ["faultLogs","سجلات الأعطال","سجل الأعطال"],["freezerShiftLogs","سجلات الورديات","ورديات المجمدات"],
 ["coolingStationLogs","سجل محطة التبريد","العمل اليومي"],["freezer3DailyLogs","سجل المجمدة رقم 3","العمل اليومي"],
 ["powerStationMonths","تقارير الطاقة والموازنات الشهرية","مركز التقارير والموازنة"],["annualBudgets","الموازنات السنوية","مركز التقارير والموازنة"],
 ["equipmentExpenses","مصروفات المعدات","مصروفات المعدات"],["maintenancePeriodClosings","محاضر إقفال الصيانة","إقفال الصيانة"],["reportNotes","التقارير والملاحظات الإدارية","التقارير"],
 ["equipment","تحديثات وسجلات المعدات","المعدات"],["maintenancePlans","خطط الصيانة","خطط الصيانة"],["spareParts","الأصناف وتحديثات المخزون","إدارة المخازن"],
 ["inventoryTransactions","حركات المخزون","إدارة المخازن"],["users","حسابات المستخدمين","إدارة المستخدمين"],["auditLogs","سجل تدقيق عمليات المستخدمين","سجل التدقيق"]
];
const dateText=(v:any)=>{if(!v)return "";if(typeof v==="string")return v.slice(0,19).replace("T"," ");if(v?.toDate)return v.toDate().toLocaleString("ar");return ""};
const versionText=(d:any)=>dateText(d.updatedAt||d.createdAt||d.date||d.occurredAt||d.completedAt)||JSON.stringify(d);
const isApproved=(d:any)=>d.approvalStatus==="approved"||d.managerApproval==="approved"||d.approved===true||["approved","معتمد","ordered","received"].includes(String(d.status||"").toLowerCase());
const isRejected=(d:any)=>["rejected","returned","مرفوض","معاد للتعديل"].includes(String(d.approvalStatus||d.status||"").toLowerCase());
const needsApproval=(source:string,d:any)=>{
 if(isApproved(d)||isRejected(d)||d.deleted===true)return false;
 if(d.approvalStatus==="pending"||d.managerApproval==="pending")return true;
 if(source==="inventoryRequests")return d.status==="pending";
 if(source==="purchaseRequests")return d.status==="pending";
 if(source==="maintenanceReports")return ["pending","submitted","بانتظار الاعتماد"].includes(String(d.status||""));
 if(source==="maintenanceTasks")return ["مكتملة","completed","منفذة","بانتظار الاعتماد"].includes(String(d.status||""))&&d.completionReport?.status!=="approved";
 if(source==="workOrders")return ["pending","submitted","completed","مكتملة","بانتظار الاعتماد"].includes(String(d.status||""));
 return false;
};
const summary=(d:any)=>String(d.description||d.title||d.taskTitle||d.equipmentName||d.partName||d.planName||d.month||d.year||d.category||d.notes||"مستند يحتاج مراجعة").slice(0,180);
const details=(d:any)=>JSON.stringify(d,(key,value)=>["createdAt","updatedAt","approvedAt","rejectedAt"].includes(key)&&value?.toDate?value.toDate().toLocaleString("ar"):value,2);
const loadInboxCache=():ApprovalItem[]=>{
 const map=new Map<string,ApprovalItem>();
 try{const saved=JSON.parse(localStorage.getItem("aljazeera-approvals-cache-v1")||"[]");saved.forEach((x:ApprovalItem)=>map.set(x.source+":"+x.id,x))}catch{}
 const labels:Record<string,[string,string]>={inventoryRequests:["طلبات الصرف","إدارة المخازن"],purchaseRequests:["طلبات الشراء اليدوية والآلية","إدارة المخازن"],maintenanceTasks:["مهام الصيانة","مهام الصيانة"]};
 const add=(source:string,id:string,data:any)=>{const [sourceLabel,targetPage]=labels[source]||["تحديث محلي","التقارير"];const key=source+":"+id;map.set(key,{id,source,sourceLabel,targetPage,title:summary(data),subtitle:String(data.equipmentName||data.partName||data.taskTitle||data.requestedBy||data.createdBy||""),date:dateText(data.createdAt||data.date||data.updatedAt),by:String(data.requestedBy||data.createdBy||""),status:needsApproval(source,data)?"pending":"new",data:{...data,offlinePending:true}})};
 try{const q=JSON.parse(localStorage.getItem("aljazeera-offline-outbox-v1")||"[]");q.forEach((x:any)=>{if(x?.collection&&x?.id&&x?.data)add(x.collection,x.id,x.data)})}catch{}
 try{const q=JSON.parse(localStorage.getItem("aljazeera-maintenance-outbox-v1")||"[]");q.forEach((x:any)=>{if(x?.id&&x?.data)add("maintenanceTasks",x.id,x.data)})}catch{}
 return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
};
export default function ApprovalsCenter(p:Props){
 const [items,setItems]=useState<ApprovalItem[]>(loadInboxCache);
 const [filter,setFilter]=useState<"pending"|"new"|"approved"|"returned"|"all">("pending"),[query,setQuery]=useState(""),[fromDate,setFromDate]=useState(""),[toDate,setToDate]=useState(""),[busy,setBusy]=useState(""),[selected,setSelected]=useState<ApprovalItem|null>(null),[error,setError]=useState("");
 const [readKeys,setReadKeys]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("aljazeera-approval-read-v1")||"[]")}catch{return []}});
 const readKeysRef=useRef(readKeys);
 useEffect(()=>{readKeysRef.current=readKeys},[readKeys]);
 const markRead=(x:ApprovalItem)=>{const key=x.source+":"+x.id;setReadKeys(old=>{const next=old.includes(key)?old:[...old,key];localStorage.setItem("aljazeera-approval-read-v1",JSON.stringify(next));return next});try{const seen=JSON.parse(localStorage.getItem("aljazeera-approval-seen-v1")||"{}");seen[key]=versionText(x.data);localStorage.setItem("aljazeera-approval-seen-v1",JSON.stringify(seen))}catch{}setSelected(x)};
 const manager=MANAGERS.includes(p.userRole);
 const refresh=useCallback(async()=>{
  if(!manager)return;
  if(!p.online){setItems(loadInboxCache());return;}
  setError("");
  const collected:ApprovalItem[]=[];
  const successfulSources:string[]=[];
  const failures:string[]=[];
  for(const [source,sourceLabel,targetPage] of SOURCES){
   try{
    const snap=await getDocs(collection(db,source));
    successfulSources.push(source);
    snap.docs.forEach(s=>{
     const d=s.data(),key=source+":"+s.id,version=versionText(d);let seen:any={};try{seen=JSON.parse(localStorage.getItem("aljazeera-approval-seen-v1")||"{}")}catch{}
     const approved=isApproved(d), rejected=isRejected(d), pending=needsApproval(source,d), read=seen[key]!==undefined?seen[key]===version:readKeysRef.current.includes(key);
     collected.push({id:s.id,source,sourceLabel,targetPage,title:summary(d),subtitle:String(d.equipmentName||d.partName||d.taskTitle||d.requestedBy||d.technician||d.by||d.createdBy||d.email||""),date:dateText(d.createdAt||d.date||d.occurredAt||d.completedAt||d.updatedAt),by:String(d.requestedBy||d.technician||d.by||d.createdBy||d.email||""),status:approved?"approved":rejected?"returned":pending?"pending":read?"read":"new",data:d});
    });
   }catch(e){const reason=e instanceof Error?e.message:String(e);failures.push(source+" ("+reason+")");console.warn("تعذر قراءة صندوق الاعتمادات: "+source,e)}
  }
  collected.sort((a,b)=>b.date.localeCompare(a.date));
  setError(failures.length?"تعذر تحميل بعض مصادر الاعتمادات: "+failures.join("، "):"");
  setItems(old=>{const map=new Map(old.filter(x=>!successfulSources.includes(x.source)).map(x=>[x.source+":"+x.id,x]));collected.forEach(x=>map.set(x.source+":"+x.id,x));const next=[...map.values()].sort((a,b)=>b.date.localeCompare(a.date));p.onPendingCount?.(next.filter(x=>x.status==="pending"||x.status==="new").length);localStorage.setItem("aljazeera-approvals-cache-v1",JSON.stringify(next));return next});
 },[p.online,manager,p.onPendingCount]);
 useEffect(()=>{void refresh()},[refresh]);
 useEffect(()=>{
  if(!p.online||!manager)return;
  const stops= SOURCES.map(([source,sourceLabel,targetPage])=>onSnapshot(collection(db,source),snap=>{
   const baselineKey="aljazeera-approval-baseline-v1:"+source,firstSync=!localStorage.getItem(baselineKey);
   if(firstSync){localStorage.setItem(baselineKey,"1");const existingKeys=snap.docs.filter(s=>{const d=s.data();return !needsApproval(source,d)&&!isApproved(d)&&!isRejected(d)}).map(s=>source+":"+s.id);try{const seen=JSON.parse(localStorage.getItem("aljazeera-approval-seen-v1")||"{}");snap.docs.forEach(s=>{seen[source+":"+s.id]=versionText(s.data())});localStorage.setItem("aljazeera-approval-seen-v1",JSON.stringify(seen))}catch{}setReadKeys(old=>{const next=[...new Set([...old,...existingKeys])];localStorage.setItem("aljazeera-approval-read-v1",JSON.stringify(next));return next})}
   const incoming:ApprovalItem[]=snap.docs.map(s=>{
    const d=s.data(),approved=isApproved(d),rejected=isRejected(d),pending=needsApproval(source,d),key=source+":"+s.id,version=versionText(d);let seen:any={};try{seen=JSON.parse(localStorage.getItem("aljazeera-approval-seen-v1")||"{}")}catch{}const read=seen[key]!==undefined?seen[key]===version:readKeysRef.current.includes(key)||(firstSync&&!pending&&!approved&&!rejected);
    return {id:s.id,source,sourceLabel,targetPage,title:summary(d),subtitle:String(d.equipmentName||d.partName||d.taskTitle||d.requestedBy||d.technician||d.by||d.createdBy||d.email||""),date:dateText(d.createdAt||d.date||d.occurredAt||d.completedAt||d.updatedAt),by:String(d.requestedBy||d.technician||d.by||d.createdBy||d.email||""),status:approved?"approved":rejected?"returned":pending?"pending":read?"read":"new",data:d};
   });
   setItems(old=>{const map=new Map(old.filter(x=>x.source!==source).map(x=>[x.source+":"+x.id,x]));incoming.forEach(x=>map.set(x.source+":"+x.id,x));const next=[...map.values()].sort((a,b)=>b.date.localeCompare(a.date));localStorage.setItem("aljazeera-approvals-cache-v1",JSON.stringify(next));p.onPendingCount?.(next.filter(x=>x.status==="pending"||x.status==="new").length);return next});
  },err=>{const reason=err instanceof Error?err.message:String(err);setError(old=>[old,source+": "+reason].filter(Boolean).join(" | "));console.warn("تعذر تحديث إشعارات "+source,err)}));
  return ()=>stops.forEach(stop=>stop());
 },[p.online,manager,p.onPendingCount]);
 useEffect(()=>{if(!p.online||!manager)return;let q:any[]=[];try{q=JSON.parse(localStorage.getItem("aljazeera-approvals-outbox-v1")||"[]")}catch{}if(!q.length)return;(async()=>{const rest=[];for(const x of q){try{await setDoc(doc(db,x.source,x.id),{...x.data,approvalSyncedAt:serverTimestamp()},{merge:true})}catch{rest.push(x)}}localStorage.setItem("aljazeera-approvals-outbox-v1",JSON.stringify(rest));if(rest.length===0)void refresh()})()},[p.online,manager,refresh]);
 const visible=useMemo(()=>items.filter(x=>(filter==="all"||x.status===filter)&&(!fromDate||x.date.slice(0,10)>=fromDate)&&(!toDate||x.date.slice(0,10)<=toDate)&&(x.title+" "+x.subtitle+" "+x.sourceLabel+" "+x.id+" "+String(x.data.managerNote||"")).toLowerCase().includes(query.toLowerCase())),[items,filter,fromDate,toDate,query]);
 const counts=useMemo(()=>({pending:items.filter(x=>x.status==="pending").length,new:items.filter(x=>x.status==="new").length,approved:items.filter(x=>x.status==="approved").length,returned:items.filter(x=>x.status==="returned").length,total:items.length}),[items]);
 const act=async(item:ApprovalItem,decision:"approved"|"returned")=>{
  if(!manager||busy)return;
  setBusy(item.source+item.id);setError("");
  try{
   if(item.source==="inventoryRequests"){
    if(!p.online)throw new Error("اعتماد أو رفض الصرف يتطلب اتصالاً لحماية رصيد المخزون.");
    if(decision==="approved")await p.onApproveIssue(item.id);else await p.onRejectIssue(item.id);
   }else if(item.source==="purchaseRequests"&&decision==="approved"){
    if(!p.online)throw new Error("اعتماد أمر الشراء يتطلب اتصالاً بالإنترنت.");
    await p.onApprovePurchase(item.id);await setDoc(doc(db,"purchaseRequests",item.id),{approvalStatus:"approved",managerApproval:"approved",approvedBy:p.userEmail,approvalAt:serverTimestamp()},{merge:true});
   }else{
    const reason=decision==="returned"?(window.prompt("اكتب سبب إعادة المستند للتعديل ليظهر لمقدم الطلب:")||"يرجى المراجعة والتعديل"):"";
    const stamp=p.online?serverTimestamp():new Date().toISOString();
    const patch:any={approvalStatus:decision,managerApproval:decision,approvalBy:p.userEmail,approvalAt:stamp,updatedAt:stamp};
    if(decision==="returned")patch.managerNote=reason;else patch.approvedBy=p.userEmail;
    if(item.source==="maintenanceReports"||item.source==="workOrders")patch.status=decision==="approved"?"approved":"returned";
    const maintenanceSource=item.source==="maintenanceTasks"||item.source==="maintenanceReports";
    const taskId=item.source==="maintenanceTasks"?item.id:String(item.data.taskId||item.id);
    const reportData=item.source==="maintenanceTasks"?(item.data.completionReport||{}):item.data;
    if(maintenanceSource){
     const reportPatch={...reportData,...patch,status:decision==="approved"?"approved":"returned",managerNote:decision==="returned"?reason:(reportData.managerNote||""),...(decision==="approved"?{approvedBy:p.userEmail,approvedAt:stamp}:{})};
     const taskPatch={status:decision==="approved"?"مكتملة":"قيد التنفيذ",completionReport:reportPatch,managerNote:decision==="returned"?reason:(item.data.managerNote||""),...(decision==="approved"?{closedBy:p.userEmail,closedAt:stamp}:{returnedBy:p.userEmail,returnedAt:stamp}),approvalStatus:decision,managerApproval:decision,updatedAt:stamp};
     if(p.online){const batch=writeBatch(db);batch.set(doc(db,item.source,item.id),{...patch,status:decision==="approved"?"approved":"returned"},{merge:true});batch.set(doc(db,"maintenanceTasks",taskId),taskPatch,{merge:true});batch.set(doc(db,"maintenanceReports",taskId),reportPatch,{merge:true});await batch.commit();}
     else{const q=JSON.parse(localStorage.getItem("aljazeera-approvals-outbox-v1")||"[]");q.push({source:item.source,id:item.id,data:{...patch,status:decision==="approved"?"approved":"returned"}});q.push({source:"maintenanceTasks",id:taskId,data:taskPatch});q.push({source:"maintenanceReports",id:taskId,data:reportPatch});localStorage.setItem("aljazeera-approvals-outbox-v1",JSON.stringify(q))}
    }else if(p.online)await setDoc(doc(db,item.source,item.id),{...patch,updatedAt:serverTimestamp()},{merge:true});
    else{const q=JSON.parse(localStorage.getItem("aljazeera-approvals-outbox-v1")||"[]");q.push({source:item.source,id:item.id,data:patch});localStorage.setItem("aljazeera-approvals-outbox-v1",JSON.stringify(q))}
   }
   setItems(old=>{const next=old.map(x=>x.id===item.id&&x.source===item.source?{...x,status:decision,data:{...x.data,approvalStatus:decision,managerApproval:decision,...(decision==="approved"?{approvedBy:p.userEmail}:{managerNote:(x.data.managerNote||"يرجى المراجعة والتعديل")})}}:x);p.onPendingCount?.(next.filter(x=>x.status==="pending").length);localStorage.setItem("aljazeera-approvals-cache-v1",JSON.stringify(next));return next});
   if(selected?.id===item.id&&selected.source===item.source)setSelected(null);
  }catch(e){setError(e instanceof Error?e.message:"تعذر تنفيذ الاعتماد. لم يتم تغيير المستند.");}
  finally{setBusy("")}
 };
 const shareItem=async(x:ApprovalItem)=>{const text=`${x.sourceLabel} - ${x.id}\n${x.title}\n${details(x.data)}`;try{if(navigator.share)await navigator.share({title:x.sourceLabel,text});else{await navigator.clipboard.writeText(text);alert("تم نسخ تفاصيل المستند للمشاركة.")}}catch(e){if(e instanceof Error&&e.name!=="AbortError")alert("تعذرت المشاركة من الجهاز.")}};
 const targetPage=(x:ApprovalItem)=>["inventoryRequests","purchaseRequests","spareParts","inventoryTransactions"].includes(x.source)?"إدارة المخازن":x.source==="equipment"?"المعدات":x.source==="maintenancePlans"?"خطط الصيانة":x.source==="users"?"المستخدمون":x.source==="auditLogs"?"التقارير":x.source==="faultLogs"?"سجل الأعطال":x.source==="freezerShiftLogs"?"ورديات المجمدات":x.source==="coolingStationLogs"||x.source==="freezer3DailyLogs"?"العمل اليومي":x.source==="equipmentExpenses"?"مصروفات المعدات":x.source==="powerStationMonths"||x.source==="annualBudgets"?"مركز التقارير والموازنة":x.source==="maintenancePeriodClosings"?"إقفال الصيانة":x.source==="reportNotes"?"التقارير":x.source==="maintenanceTasks"?"مهام الصيانة":"أوامر الصيانة";
 const printItem=(x:ApprovalItem)=>{const w=window.open("","_blank","width=900,height=700");if(!w){alert("اسمح بفتح نافذة الطباعة");return}const esc=(v:string)=>v.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));w.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>'+esc(x.title)+'</title><style>body{font-family:Arial,Tahoma;padding:25px}header{text-align:center;border-bottom:3px double #345;padding:10px}pre{white-space:pre-wrap;font-family:inherit;border:1px solid #bbb;padding:15px}footer{margin-top:50px;display:flex;justify-content:space-around}</style><body><header><h2>Al-Jazira Marine Resources Company</h2><b>AL-JAZIRA MARINE RESOURSE CO. LTD.</b><p>KILO 4 - HODEIDAH - R.Y · MAINT DEPT. 2</p>شركة الجزيرة للموارد البحرية · الحديدة - اليمن</header><h2>'+esc(x.sourceLabel)+' - '+esc(x.id)+'</h2><pre>'+esc(details(x.data))+'</pre><p>الحالة: '+esc(x.status==="approved"?"معتمد":x.status==="returned"?"معاد للتعديل":x.status==="new"?"إشعار جديد":x.status==="read"?"تمت القراءة":"بانتظار الاعتماد")+'</p><footer><span>إعداد: ............</span><span>مراجعة: ............</span><span>اعتماد المدير: ............</span></footer><script>window.onload=()=>window.print()</script></body></html>');w.document.close()};
 if(!manager)return <section className="panel"><h3>مركز الاعتمادات</h3><p>هذا القسم متاح لمدير النظام أو المفوض عنه فقط.</p></section>;
 return <section className="panel">
  <div className="panel-head"><div><h3>مركز الاعتمادات المركزي</h3><p>الوارد الكامل من المستخدمين: التقارير والسجلات والطلبات وحركات المخزون والمعدات والخطط والمستخدمون، مع فتح تفاصيل كل سجل في قسمه</p></div><button className="secondary" onClick={()=>void refresh()}><RefreshCw size={16}/> تحديث القائمة</button></div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(115px,1fr))",gap:10,marginBottom:16}}>
   <div style={{padding:14,borderRadius:12,background:"#eef5ff",border:"1px solid #c5d8f3",color:"#174a80"}}><b>{counts.total}</b><div>إجمالي الوارد</div></div>
   <div style={{padding:14,borderRadius:12,background:"#fff0f0",border:"1px solid #efb3b3",color:"#a11"}}><b>{counts.pending}</b><div>بانتظار الاعتماد</div></div>
   <div style={{padding:14,borderRadius:12,background:"#eef5ff",border:"1px solid #c5d8f3",color:"#174a80"}}><b>{counts.new}</b><div>إشعارات جديدة</div></div>
   <div style={{padding:14,borderRadius:12,background:"#effaf1",border:"1px solid #b8dfc0",color:"#176b32"}}><b>{counts.approved}</b><div>معتمد</div></div>
   <div style={{padding:14,borderRadius:12,background:"#fff8e9",border:"1px solid #ecd7a3",color:"#805500"}}><b>{counts.returned}</b><div>معاد للمراجعة</div></div>
  </div>
  <div className="search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث برقم السند أو المعدة أو القسم أو مقدم الطلب"/></div><div className="filters no-print" style={{marginTop:10}}><label className="field">من تاريخ<input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/></label><label className="field">إلى تاريخ<input type="date" value={toDate} onChange={e=>setToDate(e.target.value)}/></label><button className="secondary" onClick={()=>{setFromDate("");setToDate("");setQuery("")}}>مسح البحث والتاريخ</button></div>
  <div className="stock-actions" style={{margin:"12px 0"}}><button className={filter==="pending"?"primary":"secondary"} onClick={()=>setFilter("pending")}>بانتظار الاعتماد ({counts.pending})</button><button className={filter==="new"?"primary":"secondary"} onClick={()=>setFilter("new")}>إشعارات جديدة ({counts.new})</button><button className={filter==="approved"?"primary":"secondary"} onClick={()=>setFilter("approved")}>المعتمدة ({counts.approved})</button><button className={filter==="returned"?"primary":"secondary"} onClick={()=>setFilter("returned")}>المعادة للتعديل ({counts.returned})</button><button className={filter==="all"?"primary":"secondary"} onClick={()=>setFilter("all")}>الكل</button></div>
  {error&&<p className="login-error">{error}</p>}
  {!p.online&&<p className="offline-note">وضع دون إنترنت: تظهر آخر قائمة محفوظة. تعتمد بعض العمليات المالية بعد عودة الاتصال فقط.</p>}
  <div className="table-wrap"><table><thead><tr><th>الحالة</th><th>القسم / نوع المستند</th><th>المستند والتفاصيل</th><th>التاريخ / مقدم المستند</th><th>الإجراءات</th></tr></thead><tbody>
   {visible.map(x=><tr key={x.source+":"+x.id} style={{background:x.status==="pending"?"#fff4f4":x.status==="approved"?"#f0fbf2":x.status==="new"?"#eef5ff":"#fffaf0"}}><td><span className={x.status==="pending"?"status warn":x.status==="approved"?"status good":x.status==="new"?"status warn":"status info"}>{x.status==="pending"?"بانتظار الاعتماد":x.status==="approved"?"معتمد":x.status==="returned"?"معاد للتعديل":x.status==="new"?"إشعار جديد":"تمت القراءة"}</span></td><td>{x.sourceLabel}</td><td><b>{x.title}</b><small style={{display:"block",color:"#667",marginTop:4}}>{x.subtitle} · {x.id}</small></td><td>{x.date||"—"}<small style={{display:"block",color:"#667"}}>{x.by}</small></td><td><div className="stock-actions"><button className="small-btn" onClick={()=>markRead(x)}>التفاصيل</button><button className="small-btn" onClick={()=>{markRead(x);p.onNavigate(targetPage(x))}}>فتح السجل في قسمه</button><button className="small-btn" onClick={()=>printItem(x)}>طباعة PDF</button><button className="small-btn" onClick={()=>void shareItem(x)}>مشاركة</button>{x.status==="pending"&&<><button className="small-btn" disabled={!!busy} onClick={()=>void act(x,"approved")}><CheckCircle2 size={14}/> اعتماد</button><button className="small-btn danger-btn" disabled={!!busy} onClick={()=>void act(x,"returned")}><XCircle size={14}/> إعادة</button></>}</div></td></tr>)}
  </tbody></table>{!visible.length&&<div className="empty">{p.online?"لا توجد مستندات مطابقة لهذا العرض.":"لا توجد بيانات محفوظة محلياً بعد."}</div>}</div>
  {selected&&<div className="subpanel" style={{marginTop:18}}><div className="panel-head"><div><h3>تفاصيل المستند: {selected.id}</h3><p>{selected.sourceLabel} · {selected.title}</p></div><button className="secondary" onClick={()=>setSelected(null)}>إغلاق</button></div><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:340,overflow:"auto",padding:14,background:"#f7f9fb",borderRadius:8}}>{details(selected.data)}</pre><div className="stock-actions"><button className="primary" onClick={()=>p.onNavigate(targetPage(selected))}>الانتقال إلى القسم الأصلي</button><button className="secondary" onClick={()=>printItem(selected)}>طباعة PDF</button><button className="secondary" onClick={()=>void shareItem(selected)}>مشاركة التفاصيل</button></div></div>}
 </section>;
}
