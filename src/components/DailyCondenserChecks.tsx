import { useEffect, useState, type FormEvent } from "react";
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { printCurrentPage } from "../print";

type Reading = { id:string; time:string; c1:Record<string,string>; c2:Record<string,string>; ro:Record<string,string> };
type Check = { id:string; ownerUid?:string; date:string; shift:string; operatorName:string; operatorEmail:string; readings:Reading[]; maintenanceRemark:string; chemicalAdded:string; chemicalQuantity:string; signature:string; createdAt?:unknown };
const COLLECTION="dailyCondenserChecks", CACHE="aljazeera-daily-condenser-checks-v1", OUTBOX="aljazeera-condenser-outbox-v1";
const shiftOptions=[{value:"1",label:"1 · 08:00 - 16:00"},{value:"2",label:"2 · 16:00 - 00:00"},{value:"3",label:"3 · 00:00 - 08:00"}];
const cFields=[["tds","Water TDS"],["ph","Water pH"],["level","Water Level in Basin"],["inlet","Inlet Water Temp (C)"],["outlet","Outlet Water Temp (C)"],["pressure","Condensing Pressure (Bar)"]] as const;
const roFields=[["tds","RO Water TDS"],["roLevel","RO Tank Level"],["rawLevel","Raw Water Tank Level"]] as const;
const blankReading=(time="08:00"):Reading=>({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),time,c1:{},c2:{},ro:{}});
const today=()=>new Date().toISOString().slice(0,10);
const readCache=():Check[]=>{try{return JSON.parse(localStorage.getItem(CACHE)||"[]")}catch{return []}};
const roleIs=(role:string,values:string[])=>values.includes(role.trim().toLowerCase());
export default function DailyCondenserChecks({userRole,userEmail,userUid,online}:{userRole:string;userEmail:string;userUid:string;online:boolean}){
 const admin=roleIs(userRole,["admin","مدير عام","delegatedadmin","مدير مفوض"]);
 const operator=roleIs(userRole,["operator","مشغل"]);
 const supervisor=roleIs(userRole,["supervisor","مشرف الصيانة","maintenanceSupervisor"]);
 const canAdd=admin||operator;
 const [records,setRecords]=useState<Check[]>(readCache);
 const [date,setDate]=useState(today()),[shift,setShift]=useState("1"),[operatorName,setOperatorName]=useState(userEmail),[readings,setReadings]=useState<Reading[]>([blankReading()]),[remark,setRemark]=useState(""),[chemical,setChemical]=useState(""),[chemicalQty,setChemicalQty]=useState(""),[signature,setSignature]=useState(""),[editing,setEditing]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{localStorage.setItem(CACHE,JSON.stringify(records))},[records]);
 useEffect(()=>{if(!online)return;let live=true;(async()=>{let queue:any[]=[];try{queue=JSON.parse(localStorage.getItem(OUTBOX)||"[]")}catch{queue=[]}const remaining:any[]=[];for(const item of queue){try{if(item.operation==="delete")await deleteDoc(doc(db,COLLECTION,item.id));else await setDoc(doc(db,COLLECTION,item.id),{...item.data,updatedAt:serverTimestamp()},{merge:true})}catch{remaining.push(item)}}if(live)localStorage.setItem(OUTBOX,JSON.stringify(remaining))})();return()=>{live=false}},[online]);
 useEffect(()=>{if(!online)return;let live=true;(async()=>{try{const snap=await getDocs(collection(db,COLLECTION));if(!live)return;const remote=snap.docs.map(d=>({...d.data(),id:d.id} as Check));setRecords(old=>{const map=new Map(old.map(x=>[x.id,x]));remote.forEach(x=>map.set(x.id,x));return [...map.values()].sort((a,b)=>(b.date+b.shift).localeCompare(a.date+a.shift))})}catch(e){console.warn("تعذر تحميل فحوصات الكندنسر",e);setMessage("تعذر تحميل السجلات السحابية؛ البيانات المحلية محفوظة.")}})();return()=>{live=false}},[online]);
 const updateReading=(id:string,group:"c1"|"c2"|"ro",key:string,value:string)=>setReadings(old=>old.map(r=>r.id===id?{...r,[group]:{...r[group],[key]:value}}:r));
 const save=async(e:FormEvent)=>{e.preventDefault();if(!canAdd)return;if(!date||!shift||!operatorName.trim()){setMessage("أكمل التاريخ والوردية واسم المشغل.");return}if(operator&&!admin&&records.some(x=>x.date===date&&x.shift===shift&&x.operatorEmail!==userEmail)){setMessage("هذه الوردية مسجلة بالفعل. لا يمكنك إضافة وردية مستخدم آخر.");return}
 const id=editing||date+"_SHIFT_"+shift;const item:Check={id,date,shift,operatorName:operatorName.trim(),operatorEmail:userEmail,ownerUid:userUid,readings,maintenanceRemark:remark,chemicalAdded:chemical,chemicalQuantity:chemicalQty,signature,createdAt:new Date().toISOString()};
 setRecords(old=>[item,...old.filter(x=>x.id!==id)]);setEditing("");
 try{if(online){await setDoc(doc(db,COLLECTION,id),{...item,updatedAt:serverTimestamp()},{merge:true});setMessage("تم حفظ فحص الوردية في السحابة.")}else{const queue=JSON.parse(localStorage.getItem(OUTBOX)||"[]");queue.push({id,data:item});localStorage.setItem(OUTBOX,JSON.stringify(queue));setMessage("حُفظ فحص الوردية محلياً وسيُزامن تلقائياً عند عودة الإنترنت.")}}catch(err){setRecords(old=>old.filter(x=>x.id!==id));setMessage("رفض Firebase حفظ الفحص: "+(err instanceof Error?err.message:"صلاحيات غير كافية"));return}
 setReadings([blankReading()]);setRemark("");setChemical("");setChemicalQty("");setSignature("");
 };
 const edit=(x:Check)=>{if(!admin)return;setEditing(x.id);setDate(x.date);setShift(x.shift);setOperatorName(x.operatorName);setReadings(x.readings?.length?x.readings:[blankReading()]);setRemark(x.maintenanceRemark||"");setChemical(x.chemicalAdded||"");setChemicalQty(x.chemicalQuantity||"");setSignature(x.signature||"");window.scrollTo({top:0,behavior:"smooth"})};
 const remove=async(x:Check)=>{if(!admin||!confirm("تأكيد حذف فحص الوردية؟"))return;setRecords(old=>old.filter(v=>v.id!==x.id));const enqueueDelete=()=>{let queue:any[]=[];try{queue=JSON.parse(localStorage.getItem(OUTBOX)||"[]")}catch{}queue.push({operation:"delete",id:x.id});localStorage.setItem(OUTBOX,JSON.stringify(queue))};if(!online){enqueueDelete();setMessage("حُذف السجل من هذا الجهاز وسيُزامن الحذف عند عودة الإنترنت.");return}try{await deleteDoc(doc(db,COLLECTION,x.id));setMessage("تم حذف السجل.")}catch(err){enqueueDelete();setMessage("حُذف محلياً وتعذرت مزامنة الحذف؛ سيُعاد عند الاتصال.")}};
 const shown=admin||supervisor?records:records.filter(x=>x.operatorEmail===userEmail);
 return <section className="panel" data-print-section="daily-condenser-checks">
 <div className="panel-head"><div><h3>فحص الكندنسرات اليومي</h3><p>AL-JAZIRA MARINE RESOURSE CO. LTD. · Daily Condenser Check</p></div><button type="button" className="secondary no-print" onClick={()=>void printCurrentPage("فحص الكندنسرات اليومي","[data-print-section=\"daily-condenser-checks\"]")}>طباعة</button></div>
 <div className="subpanel"><p><b>الموقع:</b> KILO 4 - HODEIDAH - R.Y · <b>القسم:</b> MAINT DEPT. 2</p><p><b>المعدات:</b> Evaporative Condenser 1 &amp; 2 · مرتبطان بكمبريسورات TSMC 108E</p></div>
 {canAdd&&<form className="user-create-form no-print" onSubmit={save}>
 <div className="design-grid">
 <label className="field">Date<input type="date" value={date} onChange={e=>setDate(e.target.value)} required/></label>
 <label className="field">Shift No.<select value={shift} onChange={e=>setShift(e.target.value)}>{shiftOptions.map(s=><option value={s.value} key={s.value}>{s.label}</option>)}</select></label>
 <label className="field">Operator Name<input value={operatorName} onChange={e=>setOperatorName(e.target.value)} required/></label>
 </div>
 {readings.map((r,index)=><div className="subpanel" key={r.id}><div className="panel-head"><h4>Reading {index+1}</h4><label className="field">Time<input type="time" value={r.time} onChange={e=>setReadings(old=>old.map(v=>v.id===r.id?{...v,time:e.target.value}:v))}/></label>{readings.length>1&&<button type="button" className="small-btn danger-btn" onClick={()=>setReadings(old=>old.filter(v=>v.id!==r.id))}>حذف القراءة</button>}</div>
 <div className="design-grid"><div><h4>Condenser 1</h4>{cFields.map(([k,l])=><label className="field" key={k}>{l}<input value={r.c1[k]||""} onChange={e=>updateReading(r.id,"c1",k,e.target.value)}/></label>)}<label className="field">Fan Running<select value={r.c1.fan||""} onChange={e=>updateReading(r.id,"c1","fan",e.target.value)}><option value="">—</option><option>Yes</option><option>No</option></select></label><label className="field">Spray Pump Running<select value={r.c1.pump||""} onChange={e=>updateReading(r.id,"c1","pump",e.target.value)}><option value="">—</option><option>Yes</option><option>No</option></select></label></div>
 <div><h4>Condenser 2</h4>{cFields.map(([k,l])=><label className="field" key={k}>{l}<input value={r.c2[k]||""} onChange={e=>updateReading(r.id,"c2",k,e.target.value)}/></label>)}<label className="field">Fan Running<select value={r.c2.fan||""} onChange={e=>updateReading(r.id,"c2","fan",e.target.value)}><option value="">—</option><option>Yes</option><option>No</option></select></label><label className="field">Spray Pump Running<select value={r.c2.pump||""} onChange={e=>updateReading(r.id,"c2","pump",e.target.value)}><option value="">—</option><option>Yes</option><option>No</option></select></label></div>
 <div><h4>RO Plant</h4>{roFields.map(([k,l])=><label className="field" key={k}>{l}<input value={r.ro[k]||""} onChange={e=>updateReading(r.id,"ro",k,e.target.value)}/></label>)}</div></div>
 {[["c1",r.c1],["c2",r.c2]].map(([g,v]:any)=>Number(v.tds)>800?<p className="login-error" key={g}>تنبيه: {g==="c1"?"Condenser 1":"Condenser 2"} TDS أعلى من 800 — يجب تصريف جزء من مياه الحوض.</p>:Number(v.tds)>500?<p className="hint" key={g}>{g==="c1"?"Condenser 1":"Condenser 2"} TDS خارج المجال المثالي 300–500.</p>:null)}
 </div>)}
 <button type="button" className="secondary" onClick={()=>setReadings(old=>[...old,blankReading()])}>＋ إضافة قراءة بوقت آخر</button>
 <div className="design-grid"><label className="field">Maintenance Remark<textarea rows={4} value={remark} onChange={e=>setRemark(e.target.value)}/></label><div><label className="field">Chemical Added (Anti-scale / Anti-rust)<input value={chemical} onChange={e=>setChemical(e.target.value)} placeholder="مانع ترسيب / مانع صدأ"/></label><label className="field">Quantity<input value={chemicalQty} onChange={e=>setChemicalQty(e.target.value)}/></label><label className="field">Operator Signature<input value={signature} onChange={e=>setSignature(e.target.value)}/></label></div></div>
 <button className="primary" type="submit">{editing?"حفظ التعديل":"حفظ فحص الوردية"}</button>{editing&&<button type="button" className="secondary" onClick={()=>setEditing("")}>إلغاء التعديل</button>}
 </form>}
 {message&&<p className="hint">{message}</p>}
 <h3 className="section-title">السجلات المحفوظة ({shown.length})</h3>
 <div className="table-wrap"><table><thead><tr><th>Date</th><th>Shift</th><th>Operator</th><th>Readings</th><th>Maintenance Remark</th><th>Actions</th></tr></thead><tbody>{shown.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.shift}</td><td>{x.operatorName}</td><td>{x.readings?.length||0} · {x.readings?.map(v=>v.time).join(", ")}</td><td>{x.maintenanceRemark||"—"}</td><td>{admin&&<><button type="button" className="small-btn" onClick={()=>edit(x)}>تعديل</button> <button type="button" className="small-btn danger-btn" onClick={()=>remove(x)}>حذف</button></>}</td></tr>)}</tbody></table>{!shown.length&&<div className="empty">لا توجد فحوصات مسجلة.</div>}</div>
 <p className="hint">TDS المثالي: 300–500. عند تجاوز 800 يظهر تنبيه بضرورة تصريف جزء من مياه الحوض. Supervisor: عرض فقط.</p>
 </section>;
}
