import { openElementReport } from "../utils/reportActions";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";

type Equipment = {id:string;name:string;code:string};
type LogRow = {id:string;date:string;shift:string;time:string;by:string;values:Record<string,string>;notes:string};
type Props = {equipment:Equipment[];userRole:string;userEmail:string;online:boolean};
const KEY_STATION="aljazeera-cooling-station-daily-v1", KEY_FREEZER3="aljazeera-freezer3-daily-v1", OUTBOX="aljazeera-daily-work-outbox-v1";
const read=(key:string):LogRow[]=>{try{return JSON.parse(localStorage.getItem(key)||"[]")}catch{return []}};
const readQueue=():any[]=>{try{return JSON.parse(localStorage.getItem(OUTBOX)||"[]")}catch{return []}};
const fieldsStation=[
 ["cold1","Cold Store 1 °C"],["cold2","Cold Store 2 °C"],["cold3a","Cold Store 3-1 °C"],["cold3b","Cold Store 3-2 °C"],["cold8a","Cold Store 8-1 °C"],["cold8b","Cold Store 8-2 °C"],["cold16a","Cold Store 16-1 °C"],["cold16b","Cold Store 16-2 °C"],["cold17a","Cold Store 17-1 °C"],["cold17b","Cold Store 17-2 °C"],
 ["suctPress1","Compressor 1 Suction Press"],["intermediate1","Compressor 1 Intermediate Press"],["oilPress1","Compressor 1 Oil Press"],["dischPress1","Compressor 1 Discharge Press"],["oilLevel1","Compressor 1 Oil Level"],["motorAmp1","Compressor 1 Motor Amp"],["capacity1","Compressor 1 Capacity %"],
 ["suctPress2","Compressor 2 Suction Press"],["intermediate2","Compressor 2 Intermediate Press"],["oilPress2","Compressor 2 Oil Press"],["dischPress2","Compressor 2 Discharge Press"],["oilLevel2","Compressor 2 Oil Level"],["motorAmp2","Compressor 2 Motor Amp"],["capacity2","Compressor 2 Capacity %"],
 ["flakeSuction","Flake Ice Maker Suction Press"],["flakeDischarge","Flake Ice Maker Discharge Press"],["flakeOil","Flake Ice Maker Oil Press"],["flakeOilLevel","Flake Ice Maker Oil Level"],["flakeAmp","Flake Ice Maker Motor Amp"],["flakeCapacity","Flake Ice Maker Capacity %"],["plateSuction1","Plate Freezer 1 Suction Press"],["plateDischarge1","Plate Freezer 1 Discharge Press"],["plateOil1","Plate Freezer 1 Oil Level"],["plateSuction2","Plate Freezer 2 Suction Press"],["plateDischarge2","Plate Freezer 2 Discharge Press"],["plateOil2","Plate Freezer 2 Oil Level"],["roomTemp","Room Temperature °C"],["oilAdded","Oil Added"],["maintenance","Maintenance Remark"]
] as const;
const fieldsFreezer=[
 ["suctionPress","Suction Pressure (bar)"],["suctionTemp","Suction Temperature (°C)"],["suctionGasTemp","Suction Gas Temperature (°C)"],
 ["dischargePress","Discharge Pressure (bar)"],["dischargeTemp","Discharge Temperature (°C)"],
 ["oilPress","Oil Pressure (bar)"],["oilPressTemp","Oil Pressure Temperature (°C)"],["oilTemp","Oil Temperature (°C)"],["oilLevel","Oil Level"],
 ["interPressure","Intermediate Cooler Pressure (bar)"],["interTemp","Intermediate Cooler Temperature (°C)"],
 ["capacity","Capacity (%)"],["current","Motor Current (A)"],["hours","Running Hours (h)"],["roomTemp","Freezing Room Temperature (°C)"]
] as const;
const shifts=["08:00–16:00","16:00–00:00","00:00–08:00"];
const canWrite=(r:string)=>["admin","مدير عام","delegatedAdmin","مدير مفوض","supervisor","maintenanceSupervisor","technician","مشرف الصيانة","فني","GeneralManager","generalManager","general_manager","general manager"].includes(r);
const canManage=(r:string)=>["admin","مدير عام","delegatedAdmin","مدير مفوض","GeneralManager","generalManager","general_manager","general manager"].includes(r);
const today=()=>new Date().toISOString().slice(0,10);
export default function DailyWorkLogs({equipment,userRole,userEmail,online}:Props){
 const [search,setSearch]=useState(""),[tab,setTab]=useState<"station"|"freezer3">("station");
 const [station,setStation]=useState<LogRow[]>(()=>read(KEY_STATION));
 const [freezer,setFreezer]=useState<LogRow[]>(()=>read(KEY_FREEZER3));
 const [date,setDate]=useState(today()),[shift,setShift]=useState(shifts[0]),[time,setTime]=useState("08:00"),[notes,setNotes]=useState(""),[values,setValues]=useState<Record<string,string>>({}),[error,setError]=useState(""),[editingId,setEditingId]=useState("");
 const freezer3=useMemo(()=>equipment.find(e=>e.id==="freezer_3"||/المجمدة رقم 3|freezer\s*3/i.test(e.name+" "+e.code)),[equipment]);
 useEffect(()=>{localStorage.setItem(KEY_STATION,JSON.stringify(station))},[station]);
 useEffect(()=>{localStorage.setItem(KEY_FREEZER3,JSON.stringify(freezer))},[freezer]);
 useEffect(()=>{if(!online)return;let active=true;(async()=>{for(const [name,setter,key] of [["coolingStationLogs",setStation,KEY_STATION],["freezer3DailyLogs",setFreezer,KEY_FREEZER3]] as const){try{const snap=await getDocs(collection(db,name));if(!active) return;setter(old=>{const map=new Map(old.map(x=>[x.id,x]));snap.docs.forEach(d=>{const v=d.data();map.set(d.id,{id:d.id,date:String(v.date||""),shift:String(v.shift||""),time:String(v.time||""),by:String(v.by||""),values:(v.values||{}) as Record<string,string>,notes:String(v.notes||"")})});return [...map.values()].sort((a,b)=>(b.date+b.shift).localeCompare(a.date+a.shift))})}catch(e){console.warn("تعذر تحميل "+name,e)}}})();return()=>{active=false}},[online]);
 useEffect(()=>{if(!online)return;let active=true;(async()=>{let queue:any[]=[];try{queue=JSON.parse(localStorage.getItem(OUTBOX)||"[]")}catch{queue=[]}const remaining:any[]=[];for(const item of queue){try{if(item.operation==="delete"){await deleteDoc(doc(db,item.collection,item.id));if(item.collection==="coolingStationLogs")setStation(v=>v.filter(x=>x.id!==item.id));if(item.collection==="freezer3DailyLogs")setFreezer(v=>v.filter(x=>x.id!==item.id));}else await setDoc(doc(db,item.collection,item.id),{...item.data,updatedAt:serverTimestamp()},{merge:true})}catch{remaining.push(item)}}if(active)localStorage.setItem(OUTBOX,JSON.stringify(remaining))})();return()=>{active=false}},[online]);
 const rows=tab==="station"?station:freezer;
 const save=(e:FormEvent)=>{e.preventDefault();if(!canWrite(userRole))return;const id=editingId||date+"_"+shift.replace(/[^0-9]/g,"");const item:LogRow={id,date,shift,time,by:userEmail,values:{...values},notes};const old=rows.find(x=>x.id===id);if(old&&!canManage(userRole)&&!editingId){setError("تم تسجيل هذه الوردية مسبقاً. راجع مدير النظام لتعديلها.");return}const coll=tab==="station"?"coolingStationLogs":"freezer3DailyLogs";const setter=tab==="station"?setStation:setFreezer;setter(list=>[item,...list.filter(x=>x.id!==id)].sort((a,b)=>(b.date+b.shift).localeCompare(a.date+a.shift)));const payload={...item};if(online){setDoc(doc(db,coll,id),{...payload,updatedAt:serverTimestamp()},{merge:true}).catch(()=>{const q=readQueue();q.push({collection:coll,id,data:payload});localStorage.setItem(OUTBOX,JSON.stringify(q));setError("حُفظ السجل على الجهاز وسيُزامن تلقائياً عند عودة الإنترنت.")})}else{const q=readQueue();q.push({collection:coll,id,data:payload});localStorage.setItem(OUTBOX,JSON.stringify(q));setError("حُفظ السجل دون إنترنت وسيُزامن تلقائياً عند عودة الاتصال.")}setValues({});setNotes("");setEditingId("");};
 const remove=async(item:LogRow)=>{if(!canManage(userRole)||!confirm("تأكيد حذف سجل الوردية؟"))return;const coll=tab==="station"?"coolingStationLogs":"freezer3DailyLogs";(tab==="station"?setStation:setFreezer)(v=>v.filter(x=>x.id!==item.id));if(!online){const q=readQueue();q.push({operation:"delete",collection:coll,id:item.id});localStorage.setItem(OUTBOX,JSON.stringify(q));setError("حُذف السجل من هذا الجهاز، وسيُزامن الحذف عند عودة الإنترنت.");return}try{await deleteDoc(doc(db,coll,item.id));setError("")}catch{const q=readQueue();q.push({operation:"delete",collection:coll,id:item.id});localStorage.setItem(OUTBOX,JSON.stringify(q));setError("حُذف السجل محلياً وتعذرت مزامنة الحذف؛ سيُعاد تلقائياً عند الاتصال.")}};
 const labels=tab==="station"?fieldsStation:fieldsFreezer;
 return <section className="panel">
  <div className="panel-head"><div><h3>العمل اليومي · DAILY LOG BOOK</h3><p>سجل محطة التبريد وسجل المجمدة رقم 3 TSMC 108E — ثلاث ورديات يومياً</p></div><div className="print-actions"><button type="button" className="secondary no-print" onClick={e=>openElementReport(e.currentTarget.closest(".panel") as HTMLElement|null,tab==="station"?"سجل محطة التبريد":"سجل المجمدة رقم 3","landscape")}>طباعة / PDF</button><span className={online?"status good":"status warn"}>{online?"متصل":"دون إنترنت"}</span></div></div>
  <div className="backup-actions no-print"><button type="button" className={tab==="station"?"primary":"secondary"} onClick={()=>{setTab("station");setValues({});setEditingId("");setError("")}}>سجل محطة التبريد</button><button type="button" className={tab==="freezer3"?"primary":"secondary"} onClick={()=>{setTab("freezer3");setValues({});setEditingId("");setError("")}}>📘 سجل المجمدة رقم 3 · TSMC 108E</button></div>
  <div className="subpanel"><h3>{tab==="station"?"محطة التبريد والتجميد":"المجمدة رقم 3 · SABROE TSMC 108E · R717"}</h3>{tab==="freezer3"&&<p>المعدة: {freezer3?freezer3.name+" ("+freezer3.code+")":"Freezer 3"} · ضاغط ترددي TSMC 108E · أمونيا R717 · سجل مطابق للنموذج الورقي</p>}
   {canWrite(userRole)&&<form className="user-create-form no-print" onSubmit={save}>
    <label className="field">التاريخ<input type="date" value={date} onChange={e=>setDate(e.target.value)} required/></label>
    <label className="field">الوردية<select value={shift} onChange={e=>setShift(e.target.value)}>{shifts.map(s=><option key={s}>{s}</option>)}</select></label>
    <label className="field">وقت القراءة<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
    <div className="design-grid">{labels.map(([key,label])=><label className="field" key={key}>{label}<input value={values[key]||""} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))} placeholder="أدخل القراءة والوحدة"/></label>)}</div>
    <label className="field">ملاحظات / الإجراء المتخذ<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <button className="primary" type="submit">{editingId?"حفظ تعديل السجل":"حفظ قراءة الوردية"}</button>{editingId&&<button type="button" className="secondary" onClick={()=>{setEditingId("");setValues({});setNotes("");}}>إلغاء التعديل</button>}{error&&<p className="login-error">{error}</p>}
   </form>}
  </div>
  <h3 className="section-title">السجلات المحفوظة ({rows.length})</h3><label className="field no-print">بحث في السجلات اليومية<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="التاريخ، الوردية، المسؤول، القراءة أو الملاحظات..."/></label>
  <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>الوردية</th><th>الوقت</th><th>المسؤول</th><th>القراءات</th><th>ملاحظات</th><th>الإجراء</th></tr></thead><tbody>{rows.filter(x=>!search.trim()||(x.id+" "+x.date+" "+x.shift+" "+x.time+" "+x.by+" "+x.notes+" "+JSON.stringify(x.values)).toLowerCase().includes(search.trim().toLowerCase())).map(x=><tr key={x.id}><td>{x.date}</td><td>{x.shift}</td><td>{x.time}</td><td>{x.by}</td><td>{Object.entries(x.values).filter(([,v])=>v).map(([k,v])=>{const f=labels.find(([key])=>key===k);return (f?.[1]||k)+": "+v}).join(" · ")||"—"}</td><td>{x.notes||"—"}</td><td>{canManage(userRole)&&<div className="stock-actions no-print"><button type="button" className="small-btn" onClick={()=>{setEditingId(x.id);setDate(x.date);setShift(x.shift);setTime(x.time);setValues({...x.values});setNotes(x.notes);setError("");}}>تعديل</button><button type="button" className="small-btn danger-btn" onClick={()=>remove(x)}>حذف</button></div>}</td></tr>)}</tbody></table>{!rows.length&&<div className="empty">لا توجد سجلات لهذه النافذة حتى الآن.</div>}</div>
 </section>;
}
