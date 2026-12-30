import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, doc, getDocs, query, where, serverTimestamp, setDoc, updateDoc, arrayUnion, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { MessageCircle, Send, RefreshCw, Search } from "lucide-react";

type Contact={id:string;email:string;username:string;role:string;status:string};
type Message={id:string;senderUid:string;recipientUid:string;senderName:string;recipientName:string;senderRole:string;recipientRole:string;text:string;participants:string[];createdAt?:any;readBy?:string[];kind?:"text"|"image"|"audio";category?:"ملاحظة"|"اقتراح"|"بلاغ";deliveryStatus?:"pending"|"sent"};
const adminRoles=["admin","مدير عام","delegatedAdmin","مدير مفوض","GeneralManager","generalManager","general_manager","general manager"], storeRoles=["storekeeper","أمين المخزن"];
const isAdminRole=(r:string)=>adminRoles.includes(r);
const isStoreRole=(r:string)=>storeRoles.includes(r);
const roleName=(r:string)=>isAdminRole(r)?"مدير النظام":isStoreRole(r)?"أمين المخزن":r;

export default function CompanyChat({userUid,userEmail,userRole,online}:{userUid:string;userEmail:string;userRole:string;online:boolean}){
 const [contacts,setContacts]=useState<Contact[]>([]);
 const [messages,setMessages]=useState<Message[]>([]);
 const [selected,setSelected]=useState("");
 const [draft,setDraft]=useState("");
 const [category,setCategory]=useState<"ملاحظة"|"اقتراح"|"بلاغ">("ملاحظة");
 const [search,setSearch]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [mobileContacts,setMobileContacts]=useState(true);
 const activeContact=contacts.find(c=>c.id===selected);
 const myName=userEmail;

 const cacheKey="aljazeera-chat-cache-"+userUid;
 const loadContacts=async()=>{
  try{
   const snap=await getDocs(query(collection(db,"users"),where("status","==","active")));
   const all=snap.docs.map(d=>({id:d.id,...d.data()} as Contact)).filter(c=>c.status==="active"&&c.id!==userUid);
   const sorted=all.sort((a,b)=>(isAdminRole(a.role)?-1:isStoreRole(a.role)?1:2)-(isAdminRole(b.role)?-1:isStoreRole(b.role)?1:2)||String(a.username||a.email).localeCompare(String(b.username||b.email)));
   setContacts(sorted);try{localStorage.setItem("aljazeera-chat-contacts-"+userUid,JSON.stringify(sorted))}catch{}
   if(!selected&&all.length)setSelected((all.find(c=>isAdminRole(c.role))||all[0]).id);
   setError("");
  }catch{try{const cached=JSON.parse(localStorage.getItem("aljazeera-chat-contacts-"+userUid)||"[]");if(Array.isArray(cached)){setContacts(cached);if(!selected&&cached.length)setSelected((cached.find((c:any)=>isAdminRole(c.role))||cached[0]).id)}else throw new Error("no cache")}catch{setError("تعذر تحميل جهات التواصل المحفوظة. اتصل بالإنترنت مرة واحدة لتحديث دليل الموظفين.")}}
 };
 useEffect(()=>{try{const cached=JSON.parse(localStorage.getItem(cacheKey)||"[]");if(Array.isArray(cached))setMessages(cached)}catch{}void loadContacts();},[userUid,userRole]);
 useEffect(()=>{
  if(!online||!userUid)return;
  const q=query(collection(db,"companyMessages"),where("participants","array-contains",userUid));
  const unsub=onSnapshot(q,snap=>{
   const rows=snap.docs.map(d=>({id:d.id,...d.data()} as Message));
   rows.sort((a,b)=>{const av=a.createdAt?.toMillis?a.createdAt.toMillis():0;const bv=b.createdAt?.toMillis?b.createdAt.toMillis():0;return av-bv;});
   setMessages(rows);
   try{localStorage.setItem(cacheKey,JSON.stringify(rows))}catch{}
   const unread=rows.filter(m=>m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid));
   void Promise.all(unread.map(m=>updateDoc(doc(db,"companyMessages",m.id),{readBy:arrayUnion(userUid)}).catch(()=>undefined)));
  },()=>setError("تعذر تحديث الرسائل. تحقق من الاتصال وصلاحيات الحساب."));
  return()=>unsub();
 },[userUid,online]);
 useEffect(()=>{if(!online||!userUid)return;let queue:any[]=[];try{queue=JSON.parse(localStorage.getItem("aljazeera-chat-outbox-v1")||"[]")}catch{}if(!queue.length)return;(async()=>{const left:any[]=[];for(const item of queue){try{await setDoc(doc(db,"companyMessages",item.id),{...item.data,createdAt:serverTimestamp()},{merge:true});setMessages(v=>v.map(m=>m.id===item.id?{...m,deliveryStatus:"sent"}:m))}catch{left.push(item)}}localStorage.setItem("aljazeera-chat-outbox-v1",JSON.stringify(left))})()},[online,userUid]);
 const visibleMessages=useMemo(()=>messages.filter(m=>(m.senderUid===userUid&&m.recipientUid===selected)||(m.senderUid===selected&&m.recipientUid===userUid)),[messages,userUid,selected]);
 const filteredContacts=contacts.filter(c=>(c.username+" "+c.email+" "+roleName(c.role)).toLowerCase().includes(search.toLowerCase()));
 const unreadFor=(id:string)=>messages.filter(m=>m.senderUid===id&&m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid)).length;

 const sendText=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const value=draft.trim();
  if(!value||!activeContact||busy)return;
  setBusy(true);setError("");setNotice("");
  const id="MSG-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);
  const msg:Message={id,senderUid:userUid,recipientUid:activeContact.id,senderName:myName,recipientName:activeContact.username||activeContact.email,senderRole:userRole,recipientRole:activeContact.role,text:value,participants:[userUid,activeContact.id],readBy:[userUid],kind:"text",category,deliveryStatus:online?"sent":"pending"};
  try{
   if(online){await setDoc(doc(db,"companyMessages",id),{...msg,createdAt:serverTimestamp()});}
   else{const q=JSON.parse(localStorage.getItem("aljazeera-chat-outbox-v1")||"[]");q.push({id,data:msg});localStorage.setItem("aljazeera-chat-outbox-v1",JSON.stringify(q));}
   setMessages(v=>{const next=[...v.filter(x=>x.id!==id),{...msg,createdAt:new Date()}];try{localStorage.setItem(cacheKey,JSON.stringify(next))}catch{}return next});
   setDraft("");setNotice(online?"تم إرسال الرسالة النصية.":"حُفظت الملاحظة على الجهاز وستُرسل تلقائياً عند عودة الإنترنت.");
  }catch{setError("لم يتم تأكيد إرسال الرسالة. تحقق من الاتصال وحاول مجدداً.");}
  finally{setBusy(false);}
 };

 return <section className="company-chat panel">
  <div className="panel-head"><div><h3><MessageCircle size={19}/> الدردشة النصية للشركة</h3><p>ملاحظات وبلاغات واقتراحات متبادلة بين الموظفين ومدير النظام</p></div><button className="secondary no-print" type="button" onClick={()=>{void loadContacts();}}><RefreshCw size={15}/> تحديث</button></div>
  {!online&&<div className="chat-offline">وضع دون اتصال: يمكنك كتابة الملاحظات وحفظها، وستُرسل عند عودة الإنترنت. الرسائل الجديدة من الآخرين تظهر بعد المزامنة.</div>}
  {error&&<p className="login-error">{error}</p>}
  {notice&&<p className="status good">{notice}</p>}
  <div className="chat-layout">
   <aside className={"chat-contacts"+(mobileContacts?" mobile-show":"")}>
    <label className="chat-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن جهة التواصل"/></label>
    {filteredContacts.map(c=><button key={c.id} type="button" className={"chat-contact"+(selected===c.id?" active":"")} onClick={()=>{setSelected(c.id);setMobileContacts(false);}}>
     <span className="chat-avatar">{isAdminRole(c.role)?"م":isStoreRole(c.role)?"خ":(c.username||c.email).slice(0,1).toUpperCase()}</span>
     <span className="chat-contact-info"><b>{c.username||c.email}</b><small>{roleName(c.role)}</small></span>
     {unreadFor(c.id)>0&&<i className="chat-unread">{unreadFor(c.id)}</i>}
    </button>)}
    {!filteredContacts.length&&<p className="empty">لا توجد جهات تواصل متاحة.</p>}
   </aside>
   <div className="chat-conversation">
    {activeContact?<><div className="chat-conversation-head"><button className="secondary chat-back" type="button" onClick={()=>setMobileContacts(true)}>جهات التواصل</button><span className="chat-avatar">{isAdminRole(activeContact.role)?"م":isStoreRole(activeContact.role)?"خ":"•"}</span><div><b>{activeContact.username||activeContact.email}</b><small>{roleName(activeContact.role)}</small></div></div>
     <div className="chat-messages">{visibleMessages.map(m=><div key={m.id} className={"chat-bubble"+(m.senderUid===userUid?" mine":"")}><p><b>{m.category||"رسالة"}</b> · {m.kind==="image"||m.kind==="audio"?"مرفق سابق غير متاح في الدردشة النصية.":m.text}</p><small>{m.senderUid===userUid?"أنت":m.senderName} · {m.createdAt?.toDate?m.createdAt.toDate().toLocaleString("ar"):m.createdAt?new Date(m.createdAt).toLocaleString("ar"):"الآن"} {m.senderUid===userUid&&<span>{m.deliveryStatus==="pending"?"بانتظار المزامنة":(m.readBy||[]).includes(m.recipientUid)?"مقروءة":"مرسلة"}</span>}</small></div>)}{!visibleMessages.length&&<div className="empty">ابدأ المحادثة بإرسال أول رسالة نصية.</div>}</div>
     <form className="chat-compose" onSubmit={sendText}><select value={category} onChange={e=>setCategory(e.target.value as typeof category)}><option value="ملاحظة">ملاحظة</option><option value="اقتراح">اقتراح</option><option value="بلاغ">بلاغ</option></select><textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={2} maxLength={3000} placeholder="اكتب رسالتك هنا..." disabled={busy}/><div className="chat-media-actions"><button className="primary" type="submit" disabled={busy||!draft.trim()}><Send size={17}/> إرسال</button></div></form>
    </>:<div className="empty">اختر جهة تواصل لبدء المحادثة.</div>}
   </div>
  </div>
 </section>;
}
