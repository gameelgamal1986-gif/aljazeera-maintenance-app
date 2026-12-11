import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, doc, getDocs, query, where, limit, serverTimestamp, setDoc, updateDoc, arrayUnion } from "firebase/firestore";
import { db } from "../firebase";
import { MessageCircle, Send, RefreshCw, Search, CheckCheck } from "lucide-react";

type Contact={id:string;email:string;username:string;role:string;status:string};
type Message={id:string;senderUid:string;recipientUid:string;senderName:string;recipientName:string;senderRole:string;recipientRole:string;text:string;participants:string[];createdAt?:any;readBy?:string[]};
const adminRoles=["admin","مدير عام"], storeRoles=["storekeeper","أمين المخزن"];
const isAdminRole=(r:string)=>adminRoles.includes(r);
const isStoreRole=(r:string)=>storeRoles.includes(r);
const roleName=(r:string)=>isAdminRole(r)?"مدير النظام":isStoreRole(r)?"أمين المخزن":r;

export default function CompanyChat({userUid,userEmail,userRole,online}:{userUid:string;userEmail:string;userRole:string;online:boolean}){
 const [contacts,setContacts]=useState<Contact[]>([]);
 const [messages,setMessages]=useState<Message[]>([]);
 const [selected,setSelected]=useState("");
 const [draft,setDraft]=useState("");
 const [search,setSearch]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [mobileContacts,setMobileContacts]=useState(true);
 const meAdmin=isAdminRole(userRole), meStore=isStoreRole(userRole);
 const myName=userEmail;
 const activeContact=contacts.find(c=>c.id===selected);
 const loadContacts=async()=>{
  try{
   const snap=await getDocs(query(collection(db,"users"),where("status","==","active")));
   const all=snap.docs.map(d=>({id:d.id,...d.data()} as Contact)).filter(c=>c.status==="active"&&c.id!==userUid);
   const allowed=all.filter(c=>meAdmin||meStore||isAdminRole(c.role)||isStoreRole(c.role));
   setContacts(allowed.sort((a,b)=>(isAdminRole(a.role)?-1:isStoreRole(a.role)?1:2)-(isAdminRole(b.role)?-1:isStoreRole(b.role)?1:2)||String(a.username||a.email).localeCompare(String(b.username||b.email))));
   if(!selected&&allowed.length)setSelected((allowed.find(c=>isAdminRole(c.role))||allowed.find(c=>isStoreRole(c.role))||allowed[0]).id);
   setError("");
  }catch{setError("تعذر تحميل جهات التواصل. تحقق من صلاحية قراءة دليل الموظفين.");}
 };
 const loadMessages=async()=>{
  try{
   const q=query(collection(db,"companyMessages"),where("participants","array-contains",userUid),limit(500));
   const snap=await getDocs(q);
   const rows=snap.docs.map(d=>({id:d.id,...d.data()} as Message));
   setMessages(rows.sort((a,b)=>{const av=a.createdAt?.toMillis?a.createdAt.toMillis():0;const bv=b.createdAt?.toMillis?b.createdAt.toMillis():0;return av-bv;}));
   const unread=rows.filter(m=>m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid));
   await Promise.all(unread.map(m=>updateDoc(doc(db,"companyMessages",m.id),{readBy:arrayUnion(userUid)}).catch(()=>undefined)));
  }catch{setError("تعذر تحميل الرسائل. قد تحتاج قاعدة Firestore إلى فهرس للرسائل؛ أعد المحاولة بعد ظهور تعليمات Firebase.");}
 };
 useEffect(()=>{void loadContacts();},[userUid,userRole]);
 useEffect(()=>{if(online){void loadMessages();const t=window.setInterval(()=>void loadMessages(),12000);return()=>window.clearInterval(t);}},[userUid,online]);
 const visibleMessages=useMemo(()=>messages.filter(m=>(m.senderUid===userUid&&m.recipientUid===selected)||(m.senderUid===selected&&m.recipientUid===userUid)),[messages,userUid,selected]);
 const filteredContacts=contacts.filter(c=>(c.username+" "+c.email+" "+roleName(c.role)).toLowerCase().includes(search.toLowerCase()));
 const send=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const value=draft.trim();if(!value||!activeContact||!online||busy)return;
  setBusy(true);setError("");setNotice("");
  const id="MSG-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);
  const msg:Message={id,senderUid:userUid,recipientUid:activeContact.id,senderName:myName,recipientName:activeContact.username||activeContact.email,senderRole:userRole,recipientRole:activeContact.role,text:value,participants:[userUid,activeContact.id],readBy:[userUid]};
  try{
   await setDoc(doc(db,"companyMessages",id),{...msg,createdAt:serverTimestamp()});
   setMessages(v=>[...v,msg]);setDraft("");setNotice("تم إرسال الرسالة.");
  }catch{setError("لم يتم تأكيد إرسال الرسالة. تحقق من الاتصال وحاول مجدداً.");}
  finally{setBusy(false);}
 };
 const unreadFor=(id:string)=>messages.filter(m=>m.senderUid===id&&m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid)).length;
 return <section className="company-chat panel">
  <div className="panel-head"><div><h3><MessageCircle size={19}/> مراسلات الشركة</h3><p>تواصل آمن بين الموظفين ومدير النظام وأمين المخزن</p></div><button className="secondary no-print" type="button" onClick={()=>{void loadContacts();void loadMessages();}}><RefreshCw size={15}/> تحديث</button></div>
  {!online&&<div className="chat-offline">الدردشة تحتاج إلى اتصال بالإنترنت لإرسال واستقبال الرسائل.</div>}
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
     <div className="chat-messages">{visibleMessages.map(m=><div key={m.id} className={"chat-bubble"+(m.senderUid===userUid?" mine":"")}><p>{m.text}</p><small>{m.senderUid===userUid?"أنت":m.senderName} · {m.createdAt?.toDate?m.createdAt.toDate().toLocaleString("ar"):m.createdAt?new Date(m.createdAt).toLocaleString("ar"):"الآن"} {m.senderUid===userUid&&<span>{(m.readBy||[]).includes(m.recipientUid)?"مقروءة":"مرسلة"}</span>}</small></div>)}{!visibleMessages.length&&<div className="empty">ابدأ المحادثة بإرسال أول رسالة.</div>}</div>
     <form className="chat-compose" onSubmit={send}><textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={2} maxLength={3000} placeholder="اكتب رسالتك هنا..." disabled={!online||busy}/><button className="primary" type="submit" disabled={!online||busy||!draft.trim()}><Send size={17}/> إرسال</button></form>
    </>:<div className="empty">اختر جهة تواصل لبدء المحادثة.</div>}
   </div>
  </div>
  {error&&<p className="login-error">{error}</p>}{notice&&<p className="status good">{notice}</p>}
 </section>;
}
