import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";

type Equipment = { id:string; name:string; code:string; model:string; refrigerant:string; location:string; status:string };
type Fault = { id:string; equipmentId:string; equipmentName:string; equipmentCode:string; occurredAt:string; severity:string; description:string; action:string; technician:string; stoppedAt:string; restoredAt:string; notes:string; status:string; createdBy:string };
type Shift = { id:string; equipmentId:string; equipmentName:string; equipmentCode:string; date:string; shift:string; responsible:string; suctionPressure:string; dischargePressure:string; suctionTemp:string; dischargeTemp:string; oilLevel:string; refrigerant:string; compressorCondition:string; operatingStatus:string; notes:string; createdBy:string };
type CondenserCheck = {id:string;date:string;shift:string;operator:string;condenser:string;time:string;tds:string;ph:string;basinLevel:string;inletTemp:string;outletTemp:string;pressure:string;fan:string;sprayPump:string;notes:string;createdBy:string};
type Props = { equipment:Equipment[]; userRole:string; userEmail:string; online:boolean };
const FAULTS_KEY="aljazeera-fault-logs-v1", SHIFTS_KEY="aljazeera-freezer-shifts-v1", CONDENSER_KEY="aljazeera-condenser-checks-v1", OUTBOX_KEY="aljazeera-fault-shift-outbox-v1";
const read=(key:string)=>{try{return JSON.parse(localStorage.getItem(key)||"[]")}catch{return []}};
const canWrite=(role:string)=>["admin","مدير عام","supervisor","maintenanceSupervisor","مشرف الصيانة","technician","فني"].includes(role);
const isAdmin=(role:string)=>["admin","مدير عام"].includes(role);
const nowLocal=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
export default function FaultsAndShifts({equipment,userRole,userEmail,online}:Props){
 const [tab,setTab]=useState<"faults"|"shifts"|"condensers">("faults");
 const [faults,setFaults]=useState<Fault[]>(()=>read(FAULTS_KEY));
 const [shifts,setShifts]=useState<Shift[]>(()=>read(SHIFTS_KEY));
 const [condenserChecks,setCondenserChecks]=useState<CondenserCheck[]>(()=>read(CONDENSER_KEY));
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const freezers=useMemo(()=>equipment.filter(e=>/مجمد|تجميد|freezer/i.test(e.name+" "+e.location+" "+e.code)),[equipment]);
 useEffect(()=>{localStorage.setItem(FAULTS_KEY,JSON.stringify(faults))},[faults]);
 useEffect(()=>{localStorage.setItem(SHIFTS_KEY,JSON.stringify(shifts))},[shifts]);
 useEffect(()=>{localStorage.setItem(CONDENSER_KEY,JSON.stringify(condenserChecks))},[condenserChecks]);
 useEffect(()=>{if(!online)return;let active=true;(async()=>{try{const [f,s]=await Promise.all([getDocs(collection(db,"faultLogs")),getDocs(collection(db,"freezerShiftLogs"))]);let c:any=null;try{c=await getDocs(collection(db,"dailyCondenserChecks"))}catch(err){console.warn("قواعد سجل الكندنسرات لم تُنشر بعد أو تعذر تحميله؛ بقية السجلات ستعمل بشكل مستقل",err)}if(!active)return;setFaults(old=>{const m=new Map(old.map(x=>[x.id,x]));f.docs.forEach(d=>m.set(d.id,{...d.data(),id:d.id} as Fault));return [...m.values()].sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt))});setShifts(old=>{const m=new Map(old.map(x=>[x.id,x]));s.docs.forEach(d=>m.set(d.id,{...d.data(),id:d.id} as Shift));return [...m.values()].sort((a,b)=>(b.date+b.shift).localeCompare(a.date+a.shift))});if(c)setCondenserChecks(old=>{const m=new Map(old.map(x=>[x.id,x]));c.docs.forEach((d:any)=>m.set(d.id,{...d.data(),id:d.id} as CondenserCheck));return [...m.values()].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))})}catch(e){console.warn("تعذر تحميل سجل الأعطال والورديات",e)}})();return()=>{active=false}},[online]);
 useEffect(()=>{if(!online)return;const q=read(OUTBOX_KEY);if(!q.length)return;(async()=>{const rest=[];for(const item of q){try{await setDoc(doc(db,item.collection,item.id),{...item.data,syncedAt:serverTimestamp()},{merge:true})}catch{rest.push(item)}}localStorage.setItem(OUTBOX_KEY,JSON.stringify(rest))})()},[online]);
 const save=(collectionName:string,id:string,data:any)=>{const next=collectionName==="faultLogs"?{...data,id}:collectionName==="freezerShiftLogs"?{...data,id}:null;if(collectionName==="faultLogs"&&next)setFaults(v=>[next as Fault,...v.filter(x=>x.id!==id)]);if(collectionName==="freezerShiftLogs"&&next)setShifts(v=>[next as Shift,...v.filter(x=>x.id!==id)]);setDoc(doc(db,collectionName,id),{...data,updatedAt:serverTimestamp()},{merge:true}).catch(()=>{const q=read(OUTBOX_KEY);q.push({collection:collectionName,id,data});localStorage.setItem(OUTBOX_KEY,JSON.stringify(q))})};
 const remove=async(collectionName:string,id:string)=>{if(!isAdmin(userRole)||!confirm("هل تؤكد حذف هذا السجل نهائياً؟"))return;try{await deleteDoc(doc(db,collectionName,id));if(collectionName==="faultLogs")setFaults(v=>v.filter(x=>x.id!==id));else setShifts(v=>v.filter(x=>x.id!==id))}catch{alert("تعذر تأكيد الحذف من السحابة. لم يُحذف السجل من القائمة.")}};
 const submitFault=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!canWrite(userRole))return;const f=new FormData(e.currentTarget);const equipmentId=String(f.get("equipmentId")||"");const item=equipment.find(x=>x.id===equipmentId);if(!item){setError("اختر المعدة أولاً.");return}const id="FLT-"+Date.now();const data:Fault={id,equipmentId,equipmentName:item.name,equipmentCode:item.code,occurredAt:String(f.get("occurredAt")||nowLocal()),severity:String(f.get("severity")||"متوسط"),description:String(f.get("description")||"").trim(),action:String(f.get("action")||"").trim(),technician:String(f.get("technician")||userEmail),stoppedAt:String(f.get("stoppedAt")||""),restoredAt:String(f.get("restoredAt")||""),notes:String(f.get("notes")||""),status:String(f.get("status")||"مفتوح"),createdBy:userEmail};if(!data.description){setError("اكتب وصف العطل.");return}save("faultLogs",id,data);recordOk();e.currentTarget.reset()};
 const submitShift=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!canWrite(userRole))return;const f=new FormData(e.currentTarget);const equipmentId=String(f.get("equipmentId")||"");const item=equipment.find(x=>x.id===equipmentId);if(!item){setError("اختر المجمدة.");return}const id="SHF-"+Date.now();const data:Shift={id,equipmentId,equipmentName:item.name,equipmentCode:item.code,date:String(f.get("date")||new Date().toISOString().slice(0,10)),shift:String(f.get("shift")||"صباحية"),responsible:String(f.get("responsible")||userEmail),suctionPressure:String(f.get("suctionPressure")||""),dischargePressure:String(f.get("dischargePressure")||""),suctionTemp:String(f.get("suctionTemp")||""),dischargeTemp:String(f.get("dischargeTemp")||""),oilLevel:String(f.get("oilLevel")||""),refrigerant:String(f.get("refrigerant")||""),compressorCondition:String(f.get("compressorCondition")||"طبيعي"),operatingStatus:String(f.get("operatingStatus")||"يعمل"),notes:String(f.get("notes")||""),createdBy:userEmail};save("freezerShiftLogs",id,data);recordOk();e.currentTarget.reset()};
 const submitCondenser=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!canWrite(userRole))return;const f=new FormData(e.currentTarget);const id="COND-"+Date.now();const data:CondenserCheck={id,date:String(f.get("date")||new Date().toISOString().slice(0,10)),shift:String(f.get("shift")||"الأولى"),operator:String(f.get("operator")||userEmail),condenser:String(f.get("condenser")||"1"),time:String(f.get("time")||""),tds:String(f.get("tds")||""),ph:String(f.get("ph")||""),basinLevel:String(f.get("basinLevel")||""),inletTemp:String(f.get("inletTemp")||""),outletTemp:String(f.get("outletTemp")||""),pressure:String(f.get("pressure")||""),fan:String(f.get("fan")||"يعمل"),sprayPump:String(f.get("sprayPump")||"يعمل"),notes:String(f.get("notes")||""),createdBy:userEmail};if(!data.time||!data.operator){setError("أدخل وقت الفحص واسم المشغل.");return}setCondenserChecks(v=>[data,...v]);setBusy(true);setDoc(doc(db,"dailyCondenserChecks",id),{...data,createdAt:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true}).catch(()=>{const q=read(OUTBOX_KEY);q.push({collection:"dailyCondenserChecks",id,data});localStorage.setItem(OUTBOX_KEY,JSON.stringify(q))}).finally(()=>setBusy(false));recordOk();e.currentTarget.reset()};
 const recordOk=()=>{setError("");setBusy(false)};
 return <section className="panel">
  <div className="panel-head"><div><h3>سجلات التشغيل والأعطال</h3><p>تُحفظ محلياً وتُزامن مع Firebase عند توفر الاتصال</p></div><span className={online?"status good":"status warn"}>{online?"متصل":"دون إنترنت"}</span></div>
  <div className="backup-actions"><button type="button" className={tab==="faults"?"primary":"secondary"} onClick={()=>setTab("faults")}>سجل الأعطال المفاجئة ({faults.length})</button><button type="button" className={tab==="shifts"?"primary":"secondary"} onClick={()=>setTab("shifts")}>سجل ورديات المجمدات ({shifts.length})</button><button type="button" className={tab==="condensers"?"primary":"secondary"} onClick={()=>setTab("condensers")}>فحص الكندنسرات اليومي ({condenserChecks.length})</button></div>
  {error&&<p className="login-error">{error}</p>}
  {tab==="faults"?<>
   <h3 className="section-title">تسجيل عطل مفاجئ</h3>
   {canWrite(userRole)&&<form className="user-create-form" onSubmit={submitFault}>
    <label className="field">المعدة<select name="equipmentId" required defaultValue=""><option value="" disabled>اختر المعدة</option>{equipment.map(x=><option key={x.id} value={x.id}>{x.name} - {x.code}</option>)}</select></label>
    <label className="field">تاريخ ووقت العطل<input name="occurredAt" type="datetime-local" defaultValue={nowLocal()} required/></label>
    <label className="field">درجة الخطورة<select name="severity"><option>متوسط</option><option>منخفض</option><option>مرتفع</option><option>حرج</option></select></label>
    <label className="field">حالة العطل<select name="status"><option>مفتوح</option><option>قيد المعالجة</option><option>تم الإصلاح</option><option>متوقف بانتظار قطع الغيار</option></select></label>
    <label className="field">وصف العطل<textarea name="description" rows={3} required placeholder="اشرح العطل والأعراض الظاهرة"/></label>
    <label className="field">الإجراء المتخذ<textarea name="action" rows={2} placeholder="الفحص والإصلاح أو الإجراء المؤقت"/></label>
    <label className="field">الفني المسؤول<input name="technician" defaultValue={userEmail}/></label>
    <label className="field">وقت التوقف<input name="stoppedAt" type="datetime-local"/></label>
    <label className="field">وقت إعادة التشغيل<input name="restoredAt" type="datetime-local"/></label>
    <label className="field">ملاحظات إضافية<textarea name="notes" rows={2}/></label>
    <button className="primary" disabled={busy}>حفظ سجل العطل</button>
   </form>}
   <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>المعدة</th><th>الخطورة</th><th>وصف العطل</th><th>الإجراء</th><th>الفني</th><th>الحالة</th><th>إدارة</th></tr></thead><tbody>{faults.map(x=><tr key={x.id}><td>{x.occurredAt?.replace("T"," ")}</td><td>{x.equipmentName} ({x.equipmentCode})</td><td>{x.severity}</td><td>{x.description}</td><td>{x.action||"—"}</td><td>{x.technician}</td><td>{x.status}</td><td>{isAdmin(userRole)&&<button className="small-btn danger-btn" onClick={()=>remove("faultLogs",x.id)}>حذف</button>}</td></tr>)}</tbody></table>{!faults.length&&<div className="empty">لا توجد أعطال مسجلة.</div>}</div>
  </>:tab==="shifts"?<>
   <h3 className="section-title">تسجيل وردية مجمدة</h3>
   {canWrite(userRole)&&<form className="user-create-form" onSubmit={submitShift}>
    <label className="field">المجمدة<select name="equipmentId" required defaultValue=""><option value="" disabled>اختر المجمدة</option>{(freezers.length?freezers:equipment).map(x=><option key={x.id} value={x.id}>{x.name} - {x.code}</option>)}</select></label>
    <label className="field">التاريخ<input name="date" type="date" defaultValue={new Date().toISOString().slice(0,10)} required/></label>
    <label className="field">الوردية<select name="shift"><option>صباحية</option><option>مسائية</option><option>ليلية</option></select></label>
    <label className="field">المسؤول عن الوردية<input name="responsible" defaultValue={userEmail} required/></label>
    <label className="field">ضغط السحب<input name="suctionPressure" placeholder="القيمة والوحدة"/></label>
    <label className="field">ضغط الطرد<input name="dischargePressure" placeholder="القيمة والوحدة"/></label>
    <label className="field">درجة حرارة السحب<input name="suctionTemp" placeholder="°C"/></label>
    <label className="field">درجة حرارة الطرد<input name="dischargeTemp" placeholder="°C"/></label>
    <label className="field">مستوى الزيت<input name="oilLevel" placeholder="طبيعي / منخفض / ملاحظة"/></label>
    <label className="field">غاز التبريد<input name="refrigerant" placeholder="R717 / R22 / R404A"/></label>
    <label className="field">حالة الضاغط<select name="compressorCondition"><option>طبيعي</option><option>صوت غير طبيعي</option><option>اهتزاز</option><option>ارتفاع حرارة</option><option>يحتاج فحص</option></select></label>
    <label className="field">حالة التشغيل<select name="operatingStatus"><option>يعمل</option><option>متوقف</option><option>تحت الصيانة</option></select></label>
    <label className="field">ملاحظات الوردية<textarea name="notes" rows={3}/></label>
    <button className="primary" disabled={busy}>حفظ سجل الوردية</button>
   </form>}
   <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>المجمدة</th><th>الوردية</th><th>المسؤول</th><th>ضغط السحب / الطرد</th><th>حرارة السحب / الطرد</th><th>الزيت</th><th>التشغيل</th><th>ملاحظات</th><th>إدارة</th></tr></thead><tbody>{shifts.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.equipmentName} ({x.equipmentCode})</td><td>{x.shift}</td><td>{x.responsible}</td><td>{x.suctionPressure||"—"} / {x.dischargePressure||"—"}</td><td>{x.suctionTemp||"—"} / {x.dischargeTemp||"—"}</td><td>{x.oilLevel||"—"}</td><td>{x.operatingStatus} · {x.compressorCondition}</td><td>{x.notes||"—"}</td><td>{isAdmin(userRole)&&<button className="small-btn danger-btn" onClick={()=>remove("freezerShiftLogs",x.id)}>حذف</button>}</td></tr>)}</tbody></table>{!shifts.length&&<div className="empty">لا توجد ورديات مسجلة.</div>}</div>
  </>:<>
   <h3 className="section-title">فحص الكندنسرات التبخيرية اليومي - TSMC 108E</h3>
   <p className="hint">سجل قراءة مستقلة للكندنسر رقم 1 أو 2 مع التاريخ والوردية واسم المشغل.</p>
   {canWrite(userRole)&&<form className="user-create-form" onSubmit={submitCondenser}>
    <label className="field">التاريخ<input name="date" type="date" defaultValue={new Date().toISOString().slice(0,10)} required/></label>
    <label className="field">رقم الوردية<select name="shift"><option>الأولى</option><option>الثانية</option><option>الثالثة</option></select></label>
    <label className="field">اسم المشغل<input name="operator" defaultValue={userEmail} required/></label>
    <label className="field">الكندنسر<select name="condenser"><option value="1">Evaporative Condenser 1</option><option value="2">Evaporative Condenser 2</option></select></label>
    <label className="field">وقت الفحص<input name="time" type="time" required/></label>
    <label className="field">TDS<input name="tds" type="number" step="any" placeholder="ppm"/></label>
    <label className="field">pH<input name="ph" type="number" step="any" min="0" max="14"/></label>
    <label className="field">مستوى حوض المياه<input name="basinLevel" placeholder="طبيعي / منخفض / مرتفع"/></label>
    <label className="field">حرارة دخول المياه<input name="inletTemp" placeholder="°C"/></label>
    <label className="field">حرارة خروج المياه<input name="outletTemp" placeholder="°C"/></label>
    <label className="field">الضغط<input name="pressure" placeholder="القيمة والوحدة"/></label>
    <label className="field">المروحة<select name="fan"><option>يعمل</option><option>متوقف</option><option>عطل</option></select></label>
    <label className="field">مضخة الرش<select name="sprayPump"><option>يعمل</option><option>متوقف</option><option>عطل</option></select></label>
    <label className="field">ملاحظات<textarea name="notes" rows={2}/></label>
    <button className="primary" disabled={busy}>حفظ قراءة الكندنسر</button>
   </form>}
   <div className="print-actions no-print"><button className="secondary" onClick={()=>window.print()}>طباعة / حفظ سجل الكندنسرات PDF</button></div>
   <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>الوردية</th><th>المشغل</th><th>الكندنسر</th><th>الوقت</th><th>TDS</th><th>pH</th><th>مستوى الحوض</th><th>دخول / خروج °C</th><th>الضغط</th><th>المروحة</th><th>مضخة الرش</th><th>ملاحظات</th></tr></thead><tbody>{condenserChecks.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.shift}</td><td>{x.operator}</td><td>{x.condenser}</td><td>{x.time}</td><td>{x.tds||"—"}</td><td>{x.ph||"—"}</td><td>{x.basinLevel||"—"}</td><td>{x.inletTemp||"—"} / {x.outletTemp||"—"}</td><td>{x.pressure||"—"}</td><td>{x.fan}</td><td>{x.sprayPump}</td><td>{x.notes||"—"}</td></tr>)}</tbody></table>{!condenserChecks.length&&<div className="empty">لا توجد قراءات للكندنسرات مسجلة بعد.</div>}</div>
  </>}
 </section>;
}
