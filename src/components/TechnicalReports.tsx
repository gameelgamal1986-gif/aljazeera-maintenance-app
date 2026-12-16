import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, doc, getDocs, query, where, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { printCurrentPage } from "../print";

type TechnicalReport = {
  id:string; title:string; reportDate:string; equipment:string; problem:string; findings:string;
  actions:string; spareParts:string; recommendation:string; author:string; authorRole:string;
  authorUid:string; recipient:string; status:"submitted"|"reviewed"|"returned";
  createdAt?:any; updatedAt?:any; lastEditedBy?:string; reviewedBy?:string; reviewedAt?:any; adminNotes?:string; repliedBy?:string; repliedAt?:any;
};
const allowedRoles=["admin","مدير عام","delegatedAdmin","مدير مفوض","technician","فني"];
const roleLabel=(role:string)=>({admin:"مدير النظام","مدير عام":"مدير النظام",delegatedAdmin:"مدير مفوض","مدير مفوض":"مدير مفوض",technician:"فني","فني":"فني"} as Record<string,string>)[role]||role;
const blank={title:"",reportDate:"",equipment:"",problem:"",findings:"",actions:"",spareParts:"",recommendation:""};
const REPORTS_CACHE="aljazeera-technical-reports-v1", REPORTS_OUTBOX="aljazeera-technical-reports-outbox-v1";
const readReports=():TechnicalReport[]=>{try{return JSON.parse(localStorage.getItem(REPORTS_CACHE)||"[]")}catch{return []}};
const readReportQueue=():any[]=>{try{return JSON.parse(localStorage.getItem(REPORTS_OUTBOX)||"[]")}catch{return []}};

export default function TechnicalReports({userRole,userEmail,userUid,online}:{userRole:string;userEmail:string;userUid:string;online:boolean}){
 const canWrite=allowedRoles.includes(userRole);
 const isSystemAdmin=["admin","مدير عام"].includes(userRole);
 const canReviewReports=isSystemAdmin||["delegatedAdmin","مدير مفوض"].includes(userRole);
 const [reports,setReports]=useState<TechnicalReport[]>(readReports);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [printingId,setPrintingId]=useState("");
 const [editing,setEditing]=useState<TechnicalReport|null>(null);
 const [draft,setDraft]=useState(blank);
 const [replies,setReplies]=useState<Record<string,string>>({});
 const today=new Date().toISOString().slice(0,10);

 useEffect(()=>{localStorage.setItem(REPORTS_CACHE,JSON.stringify(reports))},[reports]);
 useEffect(()=>{if(!online)return;let live=true;(async()=>{const remaining:any[]=[];for(const item of readReportQueue()){try{await setDoc(doc(db,"technicalReports",item.id),{...item.data,updatedAt:serverTimestamp()},{merge:true})}catch{remaining.push(item)}}if(live)localStorage.setItem(REPORTS_OUTBOX,JSON.stringify(remaining))})();return()=>{live=false}},[online]);
 const load=async()=>{
  try{
   const reportsRef=collection(db,"technicalReports");
    const snap=await getDocs(canReviewReports?reportsRef:query(reportsRef,where("authorUid","==",userUid)));
   const rows=snap.docs.map(d=>({id:d.id,...d.data()} as TechnicalReport));
   setReports(rows.filter(r=>canReviewReports||r.authorUid===userUid).sort((a,b)=>String(b.reportDate||"").localeCompare(String(a.reportDate||""))||String(b.id).localeCompare(String(a.id))));
   setError("");
  }catch{setError("تعذر تحميل التقارير الفنية. تحقق من الاتصال وصلاحيات الحساب.");}
 };
 useEffect(()=>{if(online)void load();},[userUid,userRole,online]);

 const startEdit=(r?:TechnicalReport)=>{
  if(r&&!canReviewReports&&!(r.authorUid===userUid&&r.status==="returned"))return;
  setEditing(r||null);
  setDraft(r?{title:r.title,reportDate:r.reportDate,equipment:r.equipment,problem:r.problem,findings:r.findings,actions:r.actions,spareParts:r.spareParts||"",recommendation:r.recommendation||""}:{...blank,reportDate:today});
  setError("");setNotice("");
  document.querySelector(".technical-form")?.scrollIntoView({behavior:"smooth",block:"start"});
 };
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(!canWrite){setError("هذا الحساب غير مخول لإرسال تقرير فني.");return;}
  if(editing&&!canReviewReports&&!(editing.authorUid===userUid&&editing.status==="returned")){setError("يمكن للفني تعديل التقرير بعد إرجاعه إليه فقط.");return;}
  if(!draft.title.trim()||!draft.equipment.trim()||!draft.problem.trim()||!draft.findings.trim()||!draft.actions.trim()){setError("أكمل عنوان التقرير والمعدة ووصف المشكلة والفحص والإجراءات.");return;}
  const id=editing?.id||"TR-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
  const report:TechnicalReport={
   ...(editing||{} as TechnicalReport),id,...draft,title:draft.title.trim(),equipment:draft.equipment.trim(),
   author:editing?.author||userEmail,authorRole:editing?.authorRole||roleLabel(userRole),authorUid:editing?.authorUid||userUid,
   recipient:"مدير النظام",status:"submitted",lastEditedBy:userEmail,updatedAt:serverTimestamp()
  };
  setBusy(true);setError("");setNotice("");
  try{
   if(online)await setDoc(doc(db,"technicalReports",id),editing?report:{...report,createdAt:serverTimestamp()},{merge:!!editing});else{const q=readReportQueue();q.push({id,data:{...report,createdAt:new Date().toISOString()}});localStorage.setItem(REPORTS_OUTBOX,JSON.stringify(q));}
   setReports(v=>editing?v.map(x=>x.id===id?{...report,status:"submitted"}:x):[report,...v]);
   setEditing(null);setDraft({...blank,reportDate:today});
   setNotice(online?(editing?"تم تحديث التقرير وإعادة إرساله إلى مدير النظام.":"تم إرسال التقرير الفني إلى مدير النظام بنجاح."):"حُفظ التقرير على هذا الجهاز وسيُرسل إلى مدير النظام عند عودة الإنترنت.");
  }catch{setError("لم يتم تأكيد الحفظ أو الإرسال. تحقق من الاتصال والصلاحيات ثم حاول مجدداً.");}
  finally{setBusy(false);}
 };
 const reply=async(r:TechnicalReport,decision:"returned"|"reviewed")=>{
  if(!canReviewReports)return;
  const note=(replies[r.id]||"").trim();
  if(decision==="returned"&&!note){setError("اكتب ملاحظة توضح سبب إرجاع التقرير للفني.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const update={status:decision,adminNotes:note,repliedBy:userEmail,repliedAt:serverTimestamp(),reviewedBy:decision==="reviewed"?userEmail:"",reviewedAt:decision==="reviewed"?serverTimestamp():null};
   if(online)await setDoc(doc(db,"technicalReports",r.id),update,{merge:true});else{const q=readReportQueue();q.push({id:r.id,data:{...update,repliedAt:new Date().toISOString(),reviewedAt:decision==="reviewed"?new Date().toISOString():null}});localStorage.setItem(REPORTS_OUTBOX,JSON.stringify(q));}
   setReports(v=>v.map(x=>x.id===r.id?{...x,...update,status:decision,adminNotes:note,repliedBy:userEmail}:x));
   setNotice(decision==="returned"?"تم إرجاع التقرير إلى الفني مع الملاحظة.":"تم اعتماد مراجعة التقرير.");
  }catch{setError("تعذر إرسال الرد أو تحديث حالة التقرير.");}
  finally{setBusy(false);}
 };
 const printOne=(id:string)=>{setPrintingId(id);window.setTimeout(()=>void printCurrentPage("التقرير الفني",".technical-report-card.printing"),120);};
 useEffect(()=>{const after=()=>setPrintingId("");window.addEventListener("afterprint",after);return()=>window.removeEventListener("afterprint",after);},[]);
 const sorted=useMemo(()=>reports,[reports]);
 return <section className="technical-reports">
  <section className="subpanel technical-form no-print">
   <div className="panel-head"><div><h3>{editing?(canReviewReports?"تعديل التقرير الفني":"تعديل التقرير المُعاد"):"إعداد تقرير فني"}</h3><p>يُرسل إلى مدير النظام، ويمكنه الرد أو إرجاعه للفني لاستكماله.</p></div><span className="status info">المستلم: مدير النظام</span></div>
   {!canWrite&&<p className="login-error">إنشاء التقارير متاح للفني ومدير النظام والمدير المفوض.</p>}
   {editing&&!canReviewReports&&<p className="status warn">هذا التقرير أُعيد إليك للتعديل؛ بعد الحفظ سيعود إلى مدير النظام.</p>}
   <form className="technical-report-form" onSubmit={submit}>
    <label className="field">عنوان التقرير<input value={draft.title} onChange={e=>setDraft(v=>({...v,title:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">تاريخ التقرير<input type="date" value={draft.reportDate} onChange={e=>setDraft(v=>({...v,reportDate:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">المعدة / الموقع<input value={draft.equipment} onChange={e=>setDraft(v=>({...v,equipment:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">وصف العطل أو موضوع التقرير<textarea rows={3} value={draft.problem} onChange={e=>setDraft(v=>({...v,problem:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">الفحص والنتائج<textarea rows={3} value={draft.findings} onChange={e=>setDraft(v=>({...v,findings:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">الأعمال والإجراءات المنفذة<textarea rows={3} value={draft.actions} onChange={e=>setDraft(v=>({...v,actions:e.target.value}))} required disabled={!canWrite}/></label>
    <label className="field">قطع الغيار والمواد المستخدمة<textarea rows={2} value={draft.spareParts} onChange={e=>setDraft(v=>({...v,spareParts:e.target.value}))} disabled={!canWrite}/></label>
    <label className="field">التوصيات والملاحظات<textarea rows={3} value={draft.recommendation} onChange={e=>setDraft(v=>({...v,recommendation:e.target.value}))} disabled={!canWrite}/></label>
    <div className="technical-submit-row"><small>معد التقرير: {editing?.author||userEmail} · {editing?.authorRole||roleLabel(userRole)}</small><div className="technical-report-actions"><button className="primary" type="submit" disabled={!canWrite||busy}>{busy?"جارٍ الحفظ...":editing?"حفظ التعديلات وإعادة الإرسال":"إرسال إلى مدير النظام"}</button>{editing&&<button className="secondary" type="button" onClick={()=>startEdit()}>إلغاء</button>}</div></div>
   </form>
   {!online&&<p className="muted">أنت دون اتصال: سيُحفظ التقرير ورد الإدارة محلياً في هذا الجهاز، وتتم مزامنتهما عند عودة الإنترنت.</p>}
   {error&&<p className="login-error">{error}</p>}{notice&&<p className="status good">{notice}</p>}
  </section>
  <section className="subpanel">
   <div className="panel-head"><div><h3>{canReviewReports?"صندوق وارد التقارير الفنية":"تقاريري الفنية"}</h3><p>{canReviewReports?"راجع التقارير، اكتب ردك، أو أعد التقرير للفني لاستكماله.":"تابع حالة تقاريرك ورد الإدارة، وعدّل التقارير التي أُعيدت إليك."}</p></div><button type="button" className="secondary no-print" onClick={()=>void load()}>تحديث القائمة</button></div>
   {sorted.map(r=><article key={r.id} className={"technical-report-card"+(printingId===r.id?" printing":"")}>
    <div className="technical-report-title"><div><h4>{r.title}</h4><small>{r.reportDate} · {r.equipment}</small></div><span className={r.status==="reviewed"?"status good":r.status==="returned"?"status warn":"status info"}>{r.status==="reviewed"?"تمت المراجعة":r.status==="returned"?"مُعاد إلى الفني":"بانتظار مراجعة المدير"}</span></div>
    <div className="technical-report-meta"><span>إعداد: {r.author}</span><span>الصفة: {r.authorRole}</span><span>المستلم: مدير النظام</span></div>
    <div className="technical-report-body">
     <div><b>موضوع التقرير / العطل</b><p>{r.problem}</p></div><div><b>الفحص والنتائج</b><p>{r.findings}</p></div><div><b>الإجراءات المنفذة</b><p>{r.actions}</p></div>
     {r.spareParts&&<div><b>قطع الغيار والمواد</b><p>{r.spareParts}</p></div>}{r.recommendation&&<div><b>التوصيات</b><p>{r.recommendation}</p></div>}
     {r.adminNotes&&<div className="technical-admin-reply"><b>رد مدير النظام / ملاحظات المراجعة</b><p>{r.adminNotes}</p><small>الرد بواسطة: {r.repliedBy||"مدير النظام"}</small></div>}
    </div>
    <div className="technical-report-actions no-print">
     <button className="secondary" type="button" onClick={()=>printOne(r.id)}>طباعة التقرير</button>
     {(canReviewReports||(r.authorUid===userUid&&r.status==="returned"))&&<button className="secondary" type="button" onClick={()=>startEdit(r)}>تعديل التقرير</button>}
    </div>
    {canReviewReports&&r.status==="submitted"&&<div className="technical-admin-controls no-print">
     <label className="field">رد المدير / سبب الإرجاع<textarea rows={2} value={replies[r.id]||""} onChange={e=>setReplies(v=>({...v,[r.id]:e.target.value}))} placeholder="اكتب الملاحظات أو المطلوب من الفني..."/></label>
     <div className="technical-report-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>void reply(r,"returned")}>إرجاع إلى الفني مع الرد</button><button type="button" className="primary" disabled={!online||busy} onClick={()=>void reply(r,"reviewed")}>اعتماد المراجعة</button></div>
    </div>}
   </article>)}
   {!sorted.length&&<div className="empty">لا توجد تقارير فنية مسجلة حتى الآن.</div>}
  </section>
 </section>;
}
