import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";

type TechnicalReport = {
  id: string;
  title: string;
  reportDate: string;
  equipment: string;
  problem: string;
  findings: string;
  actions: string;
  spareParts: string;
  recommendation: string;
  author: string;
  authorRole: string;
  authorUid: string;
  recipient: string;
  status: "submitted" | "reviewed";
  createdAt?: any;
  adminNotes?: string;
};

const allowedRoles = ["admin", "مدير عام", "delegatedAdmin", "مدير مفوض", "technician", "فني"];
const roleLabel = (role: string) => ({
  admin: "مدير النظام", "مدير عام": "مدير النظام",
  delegatedAdmin: "مدير مفوض", "مدير مفوض": "مدير مفوض",
  technician: "فني", "فني": "فني"
} as Record<string,string>)[role] || role;

export default function TechnicalReports({ userRole, userEmail, userUid, online }:{
  userRole:string; userEmail:string; userUid:string; online:boolean;
}) {
  const canWrite = allowedRoles.includes(userRole);
  const isSystemAdmin = ["admin", "مدير عام"].includes(userRole);
  const [reports,setReports] = useState<TechnicalReport[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [printingId,setPrintingId] = useState("");
  const today = new Date().toISOString().slice(0,10);

  const load = async () => {
    try {
      const snap = await getDocs(collection(db,"technicalReports"));
      const rows = snap.docs.map(d => ({id:d.id,...d.data()} as TechnicalReport));
      setReports(rows.filter(r => isSystemAdmin || r.authorUid === userUid).sort((a,b) => String(b.reportDate||"").localeCompare(String(a.reportDate||"")) || String(b.id).localeCompare(String(a.id))));
      setError("");
    } catch {
      setError("تعذر تحميل التقارير الفنية. تحقق من الاتصال وصلاحيات الحساب.");
    }
  };
  useEffect(()=>{ void load(); },[userUid,userRole]);

  const submit = async (e:FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(!canWrite){setError("هذا القسم متاح للفني ومدير النظام والمدير المفوض فقط.");return;}
    if(!online){setError("إرسال التقرير إلى مدير النظام يتطلب اتصالاً بالإنترنت. لم يتم إرسال التقرير.");return;}
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title")||"").trim();
    const equipment = String(form.get("equipment")||"").trim();
    const problem = String(form.get("problem")||"").trim();
    const findings = String(form.get("findings")||"").trim();
    const actions = String(form.get("actions")||"").trim();
    const spareParts = String(form.get("spareParts")||"").trim();
    const recommendation = String(form.get("recommendation")||"").trim();
    const reportDate = String(form.get("reportDate")||today);
    if(!title||!equipment||!problem||!findings||!actions){setError("أكمل عنوان التقرير والمعدة ووصف المشكلة والفحص والإجراءات.");return;}
    const id = "TR-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
    const report:TechnicalReport = {id,title,equipment,problem,findings,actions,spareParts,recommendation,reportDate,author:userEmail,authorRole:roleLabel(userRole),authorUid:userUid,recipient:"مدير النظام",status:"submitted"};
    setBusy(true);setError("");setNotice("");
    try {
      await setDoc(doc(db,"technicalReports",id),{...report,createdAt:serverTimestamp()});
      setReports(v=>[report,...v]);
      e.currentTarget.reset();
      setNotice("تم إرسال التقرير الفني إلى صندوق وارد مدير النظام بنجاح.");
    } catch {
      setError("لم يتم تأكيد الإرسال إلى مدير النظام. لم يُسجل التقرير كمرسل؛ تحقق من الاتصال وحاول مجدداً.");
    } finally {setBusy(false);}
  };

  const markReviewed = async (report:TechnicalReport) => {
    if(!isSystemAdmin || !online) return;
    try {
      await setDoc(doc(db,"technicalReports",report.id),{status:"reviewed",reviewedBy:userEmail,reviewedAt:serverTimestamp()},{merge:true});
      setReports(v=>v.map(x=>x.id===report.id?{...x,status:"reviewed"}:x));
    } catch { setError("تعذر تحديث حالة مراجعة التقرير."); }
  };

  const printOne = (id:string) => {
    setPrintingId(id);
    window.setTimeout(()=>window.print(),120);
  };
  useEffect(()=>{
    const after = ()=>setPrintingId("");
    window.addEventListener("afterprint",after);
    return ()=>window.removeEventListener("afterprint",after);
  },[]);

  const sorted = useMemo(()=>reports,[reports]);
  return <section className="technical-reports">
    <section className="subpanel technical-form no-print">
      <div className="panel-head"><div><h3>إعداد تقرير فني</h3><p>يُرسل التقرير بعد الحفظ إلى مدير النظام للمراجعة والمتابعة.</p></div><span className="status info">المستلم: مدير النظام</span></div>
      {!canWrite && <p className="login-error">إنشاء التقارير متاح للفني ومدير النظام والمدير المفوض.</p>}
      <form className="technical-report-form" onSubmit={submit}>
        <label className="field">عنوان التقرير<input name="title" required placeholder="مثال: تقرير فحص ضاغط المجمدة رقم 3" disabled={!canWrite}/></label>
        <label className="field">تاريخ التقرير<input name="reportDate" type="date" defaultValue={today} required disabled={!canWrite}/></label>
        <label className="field">المعدة / الموقع<input name="equipment" required placeholder="اسم المعدة أو رقمها" disabled={!canWrite}/></label>
        <label className="field">وصف العطل أو موضوع التقرير<textarea name="problem" rows={3} required placeholder="اشرح سبب إعداد التقرير..." disabled={!canWrite}/></label>
        <label className="field">الفحص والنتائج<textarea name="findings" rows={3} required placeholder="القراءات والملاحظات ونتائج الفحص..." disabled={!canWrite}/></label>
        <label className="field">الأعمال والإجراءات المنفذة<textarea name="actions" rows={3} required placeholder="الأعمال التي قام بها الفني..." disabled={!canWrite}/></label>
        <label className="field">قطع الغيار والمواد المستخدمة<textarea name="spareParts" rows={2} placeholder="اسم القطعة والكمية، إن وجدت" disabled={!canWrite}/></label>
        <label className="field">التوصيات والملاحظات<textarea name="recommendation" rows={3} placeholder="التوصيات المطلوبة من الإدارة..." disabled={!canWrite}/></label>
        <div className="technical-submit-row"><small>معد التقرير: {userEmail} · {roleLabel(userRole)}</small><button className="primary" type="submit" disabled={!canWrite||busy||!online}>{busy?"جارٍ الإرسال...":"إرسال إلى مدير النظام"}</button></div>
      </form>
      {!online&&<p className="muted">أنت غير متصل؛ الإرسال متوقف حتى لا يظهر تقرير غير مستلم على أنه وصل للمدير.</p>}
      {error&&<p className="login-error">{error}</p>}{notice&&<p className="status good">{notice}</p>}
    </section>
    <section className="subpanel">
      <div className="panel-head"><div><h3>{isSystemAdmin?"صندوق وارد التقارير الفنية":"تقاريري الفنية"}</h3><p>{isSystemAdmin?"التقارير المرسلة من الفنيين والمدير المفوض":"التقارير التي أنشأتها وأرسلتها إلى مدير النظام"}</p></div><button type="button" className="secondary no-print" onClick={()=>void load()}>تحديث القائمة</button></div>
      {sorted.map(r=><article key={r.id} className={"technical-report-card"+(printingId===r.id?" printing":"")}>
        <div className="technical-report-title"><div><h4>{r.title}</h4><small>{r.reportDate} · {r.equipment}</small></div><span className={r.status==="reviewed"?"status good":"status info"}>{r.status==="reviewed"?"تمت المراجعة":"مرسل إلى مدير النظام"}</span></div>
        <div className="technical-report-meta"><span>إعداد: {r.author}</span><span>الصفة: {r.authorRole}</span><span>المستلم: مدير النظام</span></div>
        <div className="technical-report-body">
          <div><b>موضوع التقرير / العطل</b><p>{r.problem}</p></div>
          <div><b>الفحص والنتائج</b><p>{r.findings}</p></div>
          <div><b>الإجراءات المنفذة</b><p>{r.actions}</p></div>
          {r.spareParts&&<div><b>قطع الغيار والمواد</b><p>{r.spareParts}</p></div>}
          {r.recommendation&&<div><b>التوصيات</b><p>{r.recommendation}</p></div>}
        </div>
        <div className="technical-report-actions no-print"><button className="secondary" type="button" onClick={()=>printOne(r.id)}>طباعة التقرير</button>{isSystemAdmin&&r.status!=="reviewed"&&<button className="small-btn" type="button" disabled={!online} onClick={()=>void markReviewed(r)}>تأكيد المراجعة</button>}</div>
      </article>)}
      {!sorted.length&&<div className="empty">لا توجد تقارير فنية مسجلة حتى الآن.</div>}
    </section>
  </section>;
}
