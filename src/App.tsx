// Local-first company maintenance application with Firebase authentication and Firestore sync.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Activity, Boxes, ClipboardList, LayoutDashboard, Plus, Search, Wrench, Wifi, WifiOff, CheckCircle2, AlertTriangle, Download, Upload, Menu, X, LogOut } from "lucide-react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocs, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";

type Equipment = { id:string; name:string; code:string; model:string; refrigerant:string; location:string; status:"يعمل"|"متوقف"|"تحت الصيانة" };
type Task = { id:string; title:string; equipment:string; due:string; status:"مجدولة"|"قيد التنفيذ"|"مكتملة"|"متأخرة"; result?:string };
type Part = { id:string; name:string; code:string; quantity:number; min:number; unit:string };
type InventoryTransaction = {id:string;partId:string;partName:string;type:"استلام"|"صرف"|"جرد";quantity:number;before:number;after:number;by:string;date:string};
type Store = { equipment:Equipment[]; tasks:Task[]; parts:Part[]; transactions:InventoryTransaction[] };

const initial:Store = {
 equipment:[
  {id:"ICE-01",name:"مصنع الثلج",code:"ICE-01",model:"SABROE CMO-24",refrigerant:"R717 - الأمونيا",location:"مصنع الثلج",status:"يعمل"},
  {id:"FREEZER-02",name:"المجمدة رقم 2",code:"FREEZER-02",model:"SABROE TSMC 108E",refrigerant:"R717 - الأمونيا",location:"عنبر التجميد",status:"يعمل"},
  {id:"STORE-08",name:"مخزن التبريد رقم 8",code:"STORE-08",model:"Frascold S15-56Y",refrigerant:"R22",location:"مخازن التبريد",status:"يعمل"},
  {id:"STORE-16",name:"مخزن التبريد رقم 16",code:"STORE-16",model:"Frascold S15-56Y / V15-71Y",refrigerant:"R22",location:"مخازن التبريد",status:"يعمل"},
  {id:"STORE-17",name:"مخزن التبريد رقم 17",code:"STORE-17",model:"BITZER 4GE-23Y-40P",refrigerant:"R22",location:"مخازن التبريد",status:"يعمل"}
 ],
 tasks:[
  {id:"T-001",title:"فحص الضاغط ومستوى الزيت",equipment:"مصنع الثلج - ICE-01",due:new Date().toISOString().slice(0,10),status:"مجدولة"},
  {id:"T-002",title:"فحص التسربات وضغوط التشغيل",equipment:"المجمدة رقم 2",due:new Date().toISOString().slice(0,10),status:"مجدولة"},
  {id:"T-003",title:"تنظيف وفحص الوحدة",equipment:"مخزن التبريد رقم 8",due:new Date().toISOString().slice(0,10),status:"قيد التنفيذ"}
 ],
 parts:[
  {id:"SP-001",name:"زيت تبريد",code:"OIL-POE",quantity:0,min:2,unit:"عبوة"},
  {id:"SP-002",name:"فلتر زيت",code:"FILTER-OIL",quantity:0,min:2,unit:"قطعة"},
  {id:"SP-003",name:"جلدة وصلة",code:"GASKET",quantity:0,min:5,unit:"قطعة"}
 ],
 transactions:[]
};
const readStore=():Store=>{try{const raw=localStorage.getItem("aljazeera-store-v1");if(!raw)return initial;const saved=JSON.parse(raw);return {...initial,...saved,transactions:saved.transactions||[]}}catch{return initial}};
const nav=[["الرئيسية",LayoutDashboard],["المعدات",Wrench],["مهام الصيانة",ClipboardList],["المخزن المركزي",Boxes],["التقارير",Activity]] as const;
export default function App(){
 const [store,setStore]=useState<Store>(readStore);
 const [page,setPage]=useState("الرئيسية"); const [query,setQuery]=useState(""); const [online,setOnline]=useState(navigator.onLine); const [showAdd,setShowAdd]=useState(false); const [menu,setMenu]=useState(false);
 const [authReady,setAuthReady]=useState(false); const [userEmail,setUserEmail]=useState(""); const [userRole,setUserRole]=useState(""); const [loginEmail,setLoginEmail]=useState(""); const [loginPassword,setLoginPassword]=useState(""); const [loginError,setLoginError]=useState(""); const [loginBusy,setLoginBusy]=useState(false);
 useEffect(()=>{localStorage.setItem("aljazeera-store-v1",JSON.stringify(store))},[store]);
 useEffect(()=>{
  const unsubscribe=onAuthStateChanged(auth,async current=>{
   if(!current){setUserEmail("");setUserRole("");setAuthReady(true);return}
   setUserEmail(current.email||"");
   try{
    const profileSnap=await getDoc(doc(db,"users",current.uid));
    if(!profileSnap.exists()||profileSnap.data().status!=="active"){
     await signOut(auth);setLoginError("الحساب غير مفعل في نظام الشركة. راجع المدير العام.");setAuthReady(true);return;
    }
    const profile=profileSnap.data();setUserRole(String(profile.role||"user"));
    const equipmentSnap=await getDocs(collection(db,"equipment"));
    const plansSnap=await getDocs(collection(db,"maintenancePlans"));
    const partsSnap=await getDocs(collection(db,"spareParts"));
    if(!partsSnap.empty){const cloudParts=partsSnap.docs.map(d=>{const p=d.data();return{id:d.id,name:String(p.name||p.partName||d.id),code:String(p.code||p.partNumber||d.id),quantity:Number(p.quantity||p.balance||0),min:Number(p.min||p.minimumQuantity||0),unit:String(p.unit||"قطعة")} as Part});setStore(s=>({...s,parts:cloudParts}))}
    const planDocs=plansSnap.docs.filter(d=>d.data().planName);
    const generatedTasks:Task[]=[];
    for(const planDoc of planDocs){
     const plan=planDoc.data();let taskItems:any[]=Array.isArray(plan.tasks)?plan.tasks:[];
     if(plan.tasksDocumentId){try{const taskSnap=await getDoc(doc(db,"maintenancePlans",String(plan.tasksDocumentId)));if(taskSnap.exists()&&Array.isArray(taskSnap.data().tasks))taskItems=taskSnap.data().tasks}catch{}}
     taskItems.forEach((item,index)=>{
      const title=typeof item==="string"?item:String(item?.tasks||item?.description||item?.title||"مهمة صيانة");
      generatedTasks.push({id:String(item?.id||planDoc.id+"-"+index),title,equipment:String(plan.equipmentName||plan.equipmentId||"معدة"),due:String(plan.nextDueDate||plan.dueDate||new Date().toISOString().slice(0,10)),status:item?.status==="مكتملة"?"مكتملة":"مجدولة",result:String(item?.result||"")});
     });
    }
    if(generatedTasks.length)setStore(s=>({...s,tasks:generatedTasks}));
    if(!equipmentSnap.empty){
     const remote=equipmentSnap.docs.map(d=>{
      const x=d.data();const id=d.id;
      return {id,code:String(x.equipment_number||x.equipmentNumber||id),name:String(x.equipment_name||x.equipmentName||x.name||id),model:String(x.model||x.compressor_model||x.equipment_model||"—"),refrigerant:String(x.refrigerant||x.gas||x.refrigerant_type||"—"),location:String(x.location||x.section||"—"),status:(x.status==="متوقف"||x.status==="stopped"?"متوقف":x.status==="تحت الصيانة"?"تحت الصيانة":"يعمل")} as Equipment;
     }).filter(x=>!["FREEZER-01-B","FhB7Ke8id50dAhFQWecx","freezer_1_A","freezer_1_B"].includes(x.id));
     setStore(s=>({...s,equipment:remote}));
    }
   }catch(err){console.warn("تعذر تحميل الملف الشخصي أو المعدات من السحابة",err);setLoginError(navigator.onLine?"تعذر التحقق من صلاحية الحساب أو تحميل المعدات. تحقق من اتصال Firebase وصلاحيات Firestore.":"لا توجد بيانات حساب محفوظة لهذا الجهاز. اتصل بالإنترنت مرة واحدة لتسجيل الدخول.");}
   finally{setAuthReady(true)}
  });
  return()=>unsubscribe();
 },[]);
 useEffect(()=>{const on=()=>setOnline(true),off=()=>setOnline(false);window.addEventListener("online",on);window.addEventListener("offline",off);return()=>{window.removeEventListener("online",on);window.removeEventListener("offline",off)}},[]);
 const counts=useMemo(()=>({equipment:store.equipment.length,tasks:store.tasks.length,done:store.tasks.filter(t=>t.status==="مكتملة").length,late:store.tasks.filter(t=>t.status==="متأخرة").length,low:store.parts.filter(p=>p.quantity<=p.min).length}),[store]);
 const exportData=()=>{const blob=new Blob([JSON.stringify(store,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="aljazeera-backup.json";a.click();URL.revokeObjectURL(url)};
 const importData=(file?:File)=>{if(!file)return;const r=new FileReader();r.onload=()=>{try{const v=JSON.parse(String(r.result));if(v.equipment&&v.tasks&&v.parts)setStore({...v,transactions:v.transactions||[]});else alert("ملف النسخة الاحتياطية غير صحيح")}catch{alert("تعذر قراءة الملف")}};r.readAsText(file)};
 const filtered=store.equipment.filter(e=>(e.name+" "+e.code+" "+e.model).toLowerCase().includes(query.toLowerCase()));
 const addEquipment=async(f:FormData)=>{const item:Equipment={id:String(f.get("code")||Date.now()),code:String(f.get("code")||""),name:String(f.get("name")||""),model:String(f.get("model")||""),refrigerant:String(f.get("refrigerant")||""),location:String(f.get("location")||""),status:"يعمل"};setStore(s=>({...s,equipment:[item,...s.equipment]}));setShowAdd(false);try{await setDoc(doc(db,"equipment",item.id),{equipment_number:item.code,equipment_name:item.name,model:item.model,refrigerant:item.refrigerant,location:item.location,status:item.status,updatedAt:serverTimestamp()},{merge:true})}catch(err){console.warn("تم حفظ المعدة محلياً وتعذرت مزامنتها حالياً",err)}};
 const adjustStock=(part:Part,kind:InventoryTransaction["type"])=>{const promptLabel=kind==="جرد"?"أدخل الرصيد الفعلي بعد الجرد":kind==="استلام"?"أدخل كمية الاستلام":"أدخل كمية الصرف";const raw=prompt(promptLabel);if(raw===null)return;const amount=Number(raw);if(!Number.isFinite(amount)||amount<0||(kind!=="جرد"&&amount<=0)){alert("أدخل كمية صحيحة أكبر من صفر.");return}const after=kind==="جرد"?amount:kind==="استلام"?part.quantity+amount:part.quantity-amount;if(after<0){alert("الرصيد غير كافٍ للصرف.");return}const tx:InventoryTransaction={id:"TX-"+Date.now(),partId:part.id,partName:part.name,type:kind,quantity:kind==="جرد"?Math.abs(after-part.quantity):amount,before:part.quantity,after,by:userEmail,date:new Date().toISOString()};setStore(s=>({...s,parts:s.parts.map(p=>p.id===part.id?{...p,quantity:after}:p),transactions:[tx,...s.transactions]}));setDoc(doc(db,"spareParts",part.id),{quantity:after,updatedAt:serverTimestamp()},{merge:true}).catch(err=>console.warn("الرصيد محفوظ محلياً؛ تعذرت مزامنته",err));setDoc(doc(db,"inventoryTransactions",tx.id),{...tx,createdAt:serverTimestamp()},{merge:true}).catch(err=>console.warn("حركة المخزن محفوظة محلياً؛ تعذرت مزامنتها",err))};
 const updateTask=(id:string,status:Task["status"])=>{const result=status==="مكتملة"?prompt("اكتب نتيجة تنفيذ الصيانة قبل اعتماد الإكمال:"):undefined;if(status==="مكتملة"&&!result?.trim()){alert("لا يمكن إكمال المهمة دون تسجيل نتيجة التنفيذ.");return}setStore(s=>({...s,tasks:s.tasks.map(t=>t.id===id?{...t,status,result}:t)}));const task=store.tasks.find(t=>t.id===id);if(task){setDoc(doc(db,"maintenanceTasks",id),{...task,status,result:result||task.result||"",updatedBy:userEmail,updatedAt:serverTimestamp()},{merge:true}).catch(err=>console.warn("حفظ المهمة محلياً؛ ستحتاج مزامنة لاحقاً",err))}};
 const login=async(e:FormEvent)=>{e.preventDefault();setLoginBusy(true);setLoginError("");try{await signInWithEmailAndPassword(auth,loginEmail.trim(),loginPassword)}catch(err){setLoginError("تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور واتصال الإنترنت.")}finally{setLoginBusy(false)}};
 if(!authReady)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">AJ</div><h2>الجزيرة للصيانة</h2><p>جارٍ التحقق من جلسة الدخول...</p></div></div>;
 if(!auth.currentUser)return <div className="auth-screen"><form className="auth-card" onSubmit={login}><div className="brand-mark">AJ</div><h2>الجزيرة للصيانة</h2><p>نظام الشركة - الدخول للمصرح لهم فقط</p><label className="field">البريد الإلكتروني<input type="email" autoComplete="username" required value={loginEmail} onChange={e=>setLoginEmail(e.target.value)}/></label><label className="field">كلمة المرور<input type="password" autoComplete="current-password" required value={loginPassword} onChange={e=>setLoginPassword(e.target.value)}/></label>{loginError&&<p className="login-error">{loginError}</p>}<button className="primary full" disabled={loginBusy}>{loginBusy?"جارٍ تسجيل الدخول...":"تسجيل الدخول"}</button><small>يلزم تفعيل حسابك من إدارة الشركة. لا تنشئ حساباً عاماً.</small></form></div>;
 return <div className="app-shell"><aside className={menu?"sidebar open":"sidebar"}><div className="brand"><div className="brand-mark">AJ</div><div><b>الجزيرة</b><small>إدارة الصيانة والمخزون</small></div><button className="close-menu" onClick={()=>setMenu(false)}><X/></button></div><div className="company">شركة الجزيرة للموارد البحرية<br/>الحديدة - اليمن</div><nav>{nav.map(([label,Icon])=><button key={label} className={page===label?"nav-item active":"nav-item"} onClick={()=>{setPage(label);setMenu(false)}}><Icon size={19}/><span>{label}</span></button>)}</nav><div className="sidebar-foot"><span className={online?"dot":"dot off"}></span>{online?"متصل بالإنترنت":"وضع العمل دون إنترنت"}<small>{userEmail} · {userRole}</small><button className="logout-btn" onClick={()=>signOut(auth)}><LogOut size={14}/> تسجيل الخروج</button><small>الإصدار الأولي 1.0</small></div></aside><main className="main"><header className="topbar"><button className="menu-btn" onClick={()=>setMenu(true)}><Menu/></button><div><h1>{page}</h1><p>نظام متابعة أعمال الصيانة وإدارة قطع الغيار</p></div><div className="top-status">{online?<Wifi size={17}/>:<WifiOff size={17}/>}<span>{online?"متصل":"غير متصل"}</span></div></header>
 {page==="الرئيسية"&&<><section className="welcome"><div><span className="eyebrow">لوحة متابعة التشغيل</span><h2>مرحباً بك في نظام الجزيرة للصيانة</h2><p>تابع المعدات والمهام ومخزون قطع الغيار من مكان واحد.</p></div><div className="welcome-icon"><Wrench size={42}/></div></section><section className="stats"><Stat icon={<Wrench/>} label="المعدات المسجلة" value={counts.equipment}/><Stat icon={<ClipboardList/>} label="مهام الصيانة" value={counts.tasks}/><Stat icon={<CheckCircle2/>} label="المهام المكتملة" value={counts.done}/><Stat icon={<AlertTriangle/>} label="أصناف تحتاج متابعة" value={counts.low}/></section><section className="panel"><div className="panel-head"><div><h3>مهام الصيانة القادمة</h3><p>سجل التنفيذ عند إتمام العمل</p></div><button className="text-btn" onClick={()=>setPage("مهام الصيانة")}>عرض الكل</button></div><TaskTable tasks={store.tasks.slice(0,5)} onUpdate={updateTask}/></section><section className="offline-note"><div className="note-icon"><WifiOff/></div><div><b>العمل المحلي محفوظ على الجهاز</b><p>تُحفظ التغييرات محلياً حتى عند انقطاع الإنترنت. تُحفظ البيانات محلياً، وتُرسل تغييرات المعدات والمهام إلى Firebase عند توفر الاتصال والصلاحيات.</p></div></section></>}
 {page==="المعدات"&&<section className="panel"><div className="panel-head"><div><h3>سجل المعدات</h3><p>المعدات وأجهزة التبريد والتجميد والتكييف</p></div><button className="primary" onClick={()=>setShowAdd(true)}><Plus size={17}/> إضافة معدة</button></div><div className="search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث باسم المعدة أو الرقم أو الموديل"/></div><div className="table-wrap"><table><thead><tr><th>رقم المعدة</th><th>اسم المعدة</th><th>الموديل</th><th>غاز التبريد</th><th>الموقع</th><th>الحالة</th></tr></thead><tbody>{filtered.map(e=><tr key={e.id}><td className="code">{e.code}</td><td><b>{e.name}</b></td><td>{e.model}</td><td>{e.refrigerant}</td><td>{e.location}</td><td><span className="status good">{e.status}</span></td></tr>)}</tbody></table>{!filtered.length&&<div className="empty">لا توجد نتائج مطابقة</div>}</div></section>}
 {page==="مهام الصيانة"&&<section className="panel"><div className="panel-head"><div><h3>جدول مهام الصيانة</h3><p>لا تُحتسب المهمة مكتملة إلا بعد تسجيل نتيجة التنفيذ</p></div><span className="status info">{store.tasks.length} مهام</span></div><TaskTable tasks={store.tasks} onUpdate={updateTask}/></section>}
 {page==="المخزن المركزي"&&<section className="panel"><div className="panel-head"><div><h3>المخزن المركزي لقطع الغيار</h3><p>الأرصدة والاستلام والصرف والجرد</p></div><button className="primary" onClick={()=>{const name=prompt("اسم الصنف الجديد");if(name){const part={id:"P-"+Date.now(),name,code:"NEW-"+Date.now().toString().slice(-4),quantity:0,min:1,unit:"قطعة"};setStore(s=>({...s,parts:[...s.parts,part]}));setDoc(doc(db,"spareParts",part.id),{name:part.name,code:part.code,quantity:part.quantity,min:part.min,unit:part.unit,updatedAt:serverTimestamp()},{merge:true}).catch(err=>console.warn("الصنف محفوظ محلياً فقط حالياً",err))}}}><Plus size={17}/> إضافة صنف</button></div><div className="table-wrap"><table><thead><tr><th>رمز الصنف</th><th>اسم الصنف</th><th>الرصيد</th><th>الحد الأدنى</th><th>الوحدة</th><th>الحالة</th><th>حركة المخزن</th></tr></thead><tbody>{store.parts.map(p=><tr key={p.id}><td className="code">{p.code}</td><td><b>{p.name}</b></td><td>{p.quantity}</td><td>{p.min}</td><td>{p.unit}</td><td><span className={p.quantity<=p.min?"status warn":"status good"}>{p.quantity<=p.min?"يحتاج إعادة طلب":"متوفر"}</span></td><td><div className="stock-actions"><button className="small-btn" onClick={()=>adjustStock(p,"استلام")}>استلام</button><button className="small-btn" onClick={()=>adjustStock(p,"صرف")}>صرف</button><button className="small-btn" onClick={()=>adjustStock(p,"جرد")}>جرد</button></div></td></tr>)}</tbody></table></div><h3 className="section-title">آخر حركات المخزن</h3><div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>الصنف</th><th>الحركة</th><th>الكمية</th><th>قبل</th><th>بعد</th><th>بواسطة</th></tr></thead><tbody>{store.transactions.slice(0,20).map(t=><tr key={t.id}><td>{new Date(t.date).toLocaleString("ar")}</td><td>{t.partName}</td><td>{t.type}</td><td>{t.quantity}</td><td>{t.before}</td><td>{t.after}</td><td>{t.by}</td></tr>)}</tbody></table>{!store.transactions.length&&<div className="empty">لا توجد حركات مسجلة بعد</div>}</div></section>}
 {page==="التقارير"&&<section className="panel"><div className="panel-head"><div><h3>التقارير والنسخ الاحتياطي</h3><p>احفظ نسخة من بيانات هذا الجهاز أو استعد نسخة سابقة</p></div><Download/></div><div className="backup-actions"><button className="primary" onClick={exportData}><Download size={17}/> تصدير نسخة احتياطية</button><label className="secondary"><Upload size={17}/> استيراد نسخة<input type="file" accept="application/json" hidden onChange={e=>importData(e.target.files?.[0])}/></label></div><div className="report-grid"><div><b>{counts.equipment}</b><span>معدة</span></div><div><b>{counts.tasks}</b><span>مهمة</span></div><div><b>{counts.done}</b><span>مكتملة</span></div><div><b>{counts.late}</b><span>متأخرة</span></div></div></section>}
 <footer>© شركة الجزيرة للموارد البحرية - نظام الجزيرة للصيانة</footer></main>
 {showAdd&&<div className="modal-backdrop" onClick={()=>setShowAdd(false)}><form className="modal" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();addEquipment(new FormData(e.currentTarget))}}><div className="panel-head"><h3>إضافة معدة جديدة</h3><button type="button" className="icon-btn" onClick={()=>setShowAdd(false)}><X/></button></div>{[["name","اسم المعدة"],["code","رقم المعدة"],["model","الموديل"],["refrigerant","غاز التبريد"],["location","الموقع"]].map(([n,l])=><label className="field" key={n}>{l}<input name={n} required placeholder={l}/></label>)}<button className="primary full" type="submit">حفظ المعدة</button></form></div>}
 </div>
}
function Stat({icon,label,value}:{icon:React.ReactNode;label:string;value:number}){return <div className="stat-card"><div className="stat-icon">{icon}</div><div><b>{value}</b><span>{label}</span></div></div>}
function TaskTable({tasks,onUpdate}:{tasks:Task[];onUpdate:(id:string,status:Task["status"])=>void}){return <div className="table-wrap"><table><thead><tr><th>المهمة</th><th>المعدة</th><th>تاريخ الاستحقاق</th><th>الحالة</th><th>تحديث</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id}><td><b>{t.title}</b></td><td>{t.equipment}</td><td>{t.due}</td><td><span className={t.status==="مكتملة"?"status good":t.status==="متأخرة"?"status warn":"status info"}>{t.status}</span></td><td><select value={t.status} onChange={e=>onUpdate(t.id,e.target.value as Task["status"])}><option>مجدولة</option><option>قيد التنفيذ</option><option>مكتملة</option><option>متأخرة</option></select></td></tr>)}</tbody></table>{!tasks.length&&<div className="empty">لا توجد مهام حالياً</div>}</div>}
