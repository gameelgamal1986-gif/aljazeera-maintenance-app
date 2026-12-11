import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { collection, doc, getDocs, query, where, serverTimestamp, setDoc, updateDoc, arrayUnion, onSnapshot } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../firebase";
import { MessageCircle, Send, RefreshCw, Search, ImagePlus, Mic, MicOff, Phone, Video, PhoneOff, Camera, X, Paperclip } from "lucide-react";

type Contact={id:string;email:string;username:string;role:string;status:string};
type Message={id:string;senderUid:string;recipientUid:string;senderName:string;recipientName:string;senderRole:string;recipientRole:string;text:string;participants:string[];createdAt?:any;readBy?:string[];kind?:"text"|"image"|"audio";mediaUrl?:string;mediaType?:string;fileName?:string};
type CallDoc={id:string;callerUid:string;calleeUid:string;callerName:string;calleeName:string;mode:"audio"|"video";status:"ringing"|"active"|"rejected"|"ended";offer?:RTCSessionDescriptionInit;answer?:RTCSessionDescriptionInit;callerCandidates?:RTCIceCandidateInit[];calleeCandidates?:RTCIceCandidateInit[]};
const adminRoles=["admin","مدير عام"], storeRoles=["storekeeper","أمين المخزن"];
const isAdminRole=(r:string)=>adminRoles.includes(r);
const isStoreRole=(r:string)=>storeRoles.includes(r);
const roleName=(r:string)=>isAdminRole(r)?"مدير النظام":isStoreRole(r)?"أمين المخزن":r;
const rtcConfig:RTCConfiguration={iceServers:[{urls:["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302"]}]};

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
 const [recording,setRecording]=useState(false);
 const [callId,setCallId]=useState("");
 const [callState,setCallState]=useState<"idle"|"calling"|"ringing"|"active">("idle");
 const [callMode,setCallMode]=useState<"audio"|"video">("audio");
 const [incomingCall,setIncomingCall]=useState<CallDoc|null>(null);
 const [callStatus,setCallStatus]=useState("");
 const localVideo=useRef<HTMLVideoElement>(null), remoteVideo=useRef<HTMLVideoElement>(null);
 const localStream=useRef<MediaStream|null>(null), remoteStream=useRef<MediaStream|null>(null);
 const peer=useRef<RTCPeerConnection|null>(null), recorder=useRef<MediaRecorder|null>(null);
 const chunks=useRef<BlobPart[]>([]), seenCandidates=useRef<Set<string>>(new Set()), activeCallRef=useRef("");
 const meAdmin=isAdminRole(userRole), meStore=isStoreRole(userRole);
 const activeContact=contacts.find(c=>c.id===selected);
 const myName=userEmail;
 const loadContacts=async()=>{
  try{
   const snap=await getDocs(query(collection(db,"users"),where("status","==","active")));
   const all=snap.docs.map(d=>({id:d.id,...d.data()} as Contact)).filter(c=>c.status==="active"&&c.id!==userUid);
   const allowed=all.filter(c=>meAdmin||meStore||isAdminRole(c.role)||isStoreRole(c.role)||(!isAdminRole(c.role)&&!isStoreRole(c.role)));
   setContacts(allowed.sort((a,b)=>(isAdminRole(a.role)?-1:isStoreRole(a.role)?1:2)-(isAdminRole(b.role)?-1:isStoreRole(b.role)?1:2)||String(a.username||a.email).localeCompare(String(b.username||b.email))));
   if(!selected&&allowed.length)setSelected((allowed.find(c=>isAdminRole(c.role))||allowed[0]).id);
   setError("");
  }catch{setError("تعذر تحميل جهات التواصل. تحقق من صلاحية قراءة دليل الموظفين.");}
 };
 useEffect(()=>{void loadContacts();},[userUid,userRole]);
 useEffect(()=>{
  if(!online||!userUid)return;
  const q=query(collection(db,"companyMessages"),where("participants","array-contains",userUid));
  const unsub=onSnapshot(q,snap=>{
   const rows=snap.docs.map(d=>({id:d.id,...d.data()} as Message));
   rows.sort((a,b)=>{const av=a.createdAt?.toMillis?a.createdAt.toMillis():0;const bv=b.createdAt?.toMillis?b.createdAt.toMillis():0;return av-bv;});
   setMessages(rows);
   const unread=rows.filter(m=>m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid));
   void Promise.all(unread.map(m=>updateDoc(doc(db,"companyMessages",m.id),{readBy:arrayUnion(userUid)}).catch(()=>undefined)));
  },()=>setError("تعذر تحديث الرسائل. تحقق من الاتصال وصلاحيات الحساب."));
  return()=>unsub();
 },[userUid,online]);
 useEffect(()=>{
  if(!online||!userUid)return;
  const q=query(collection(db,"callSessions"),where("calleeUid","==",userUid),where("status","==","ringing"));
  return onSnapshot(q,snap=>{
   const d=snap.docs[0];if(d&&!callId)setIncomingCall({id:d.id,...d.data()} as CallDoc);
   if(!d)setIncomingCall(null);
  },()=>setError("تعذر استقبال إشعارات المكالمات. تحقق من قواعد Firestore."));
 },[userUid,online,callId]);
 useEffect(()=>{
  if(!callId||!online)return;
  const unsub=onSnapshot(doc(db,"callSessions",callId),async snap=>{
   if(!snap.exists())return;
   const data={id:snap.id,...snap.data()} as CallDoc;
   if(data.status==="ended"||data.status==="rejected"){setCallStatus(data.status==="rejected"?"تم رفض المكالمة":"انتهت المكالمة");cleanupCall(false);return;}
   const pc=peer.current;if(!pc)return;
   if(data.callerUid===userUid&&data.answer&&!pc.currentRemoteDescription){await pc.setRemoteDescription(new RTCSessionDescription(data.answer));setCallState("active");setCallStatus("المكالمة متصلة");}
   const incoming=data.callerUid===userUid?(data.calleeCandidates||[]):(data.callerCandidates||[]);
   for(const candidate of incoming){const key=candidate.candidate||JSON.stringify(candidate);if(!seenCandidates.current.has(key)&&pc.remoteDescription){seenCandidates.current.add(key);try{await pc.addIceCandidate(new RTCIceCandidate(candidate));}catch{}}}
  },()=>setError("انقطع تحديث المكالمة."));
  return()=>unsub();
 },[callId,userUid,online]);
 useEffect(()=>()=>cleanupCall(false),[]);
 const visibleMessages=useMemo(()=>messages.filter(m=>(m.senderUid===userUid&&m.recipientUid===selected)||(m.senderUid===selected&&m.recipientUid===userUid)),[messages,userUid,selected]);
 const filteredContacts=contacts.filter(c=>(c.username+" "+c.email+" "+roleName(c.role)).toLowerCase().includes(search.toLowerCase()));
 const unreadFor=(id:string)=>messages.filter(m=>m.senderUid===id&&m.recipientUid===userUid&&!(m.readBy||[]).includes(userUid)).length;
 function cleanupCall(updateState=true){
  peer.current?.close();peer.current=null;
  localStream.current?.getTracks().forEach(t=>t.stop());localStream.current=null;
  remoteStream.current?.getTracks().forEach(t=>t.stop());remoteStream.current=null;
  if(localVideo.current)localVideo.current.srcObject=null;if(remoteVideo.current)remoteVideo.current.srcObject=null;
  seenCandidates.current.clear();activeCallRef.current="";
  if(updateState){setCallId("");setCallState("idle");setIncomingCall(null);}
 }
 async function createPeer(id:string,asCaller:boolean,mode:"audio"|"video"){
  const pc=new RTCPeerConnection(rtcConfig);peer.current=pc;
  const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:mode==="video"});
  localStream.current=stream;if(localVideo.current){localVideo.current.srcObject=stream;void localVideo.current.play().catch(()=>{});}
  const remote=new MediaStream();remoteStream.current=remote;
  if(remoteVideo.current){remoteVideo.current.srcObject=remote;void remoteVideo.current.play().catch(()=>{});}
  stream.getTracks().forEach(track=>pc.addTrack(track,stream));
  pc.ontrack=e=>{e.streams[0]?.getTracks().forEach(t=>{if(!remote.getTracks().some(x=>x.id===t.id))remote.addTrack(t);});};
  pc.onicecandidate=e=>{if(e.candidate){const field=asCaller?"callerCandidates":"calleeCandidates";void updateDoc(doc(db,"callSessions",id),{[field]:arrayUnion(e.candidate.toJSON())}).catch(()=>setError("تعذر إرسال بيانات الاتصال؛ تحقق من الشبكة."));}};
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected"){setCallState("active");setCallStatus("المكالمة متصلة");}if(["failed","disconnected"].includes(pc.connectionState))setCallStatus("الاتصال ضعيف أو انقطع؛ حاول إعادة الاتصال.");};
  return pc;
 }
 async function startCall(mode:"audio"|"video"){
  if(!activeContact||!online||callState!=="idle")return;
  if(!navigator.mediaDevices?.getUserMedia){setError("المتصفح داخل هذا الجهاز لا يدعم الكاميرا والميكروفون لهذه المكالمة.");return;}
  try{
   setError("");setCallMode(mode);setCallState("calling");setCallStatus("جارٍ الاتصال...");
   const callRef=doc(collection(db,"callSessions"));const id=callRef.id;
   const pc=await createPeer(id,true,mode);const offer=await pc.createOffer();await pc.setLocalDescription(offer);
   await setDoc(callRef,{callerUid:userUid,calleeUid:activeContact.id,callerName:myName,calleeName:activeContact.username||activeContact.email,mode,status:"ringing",offer:pc.localDescription?.toJSON(),callerCandidates:[],calleeCandidates:[],createdAt:serverTimestamp()});
   activeCallRef.current=id;setCallId(id);
  }catch(e){cleanupCall();setCallStatus("");setError("تعذر بدء المكالمة. اسمح باستخدام الكاميرا والميكروفون وتحقق من الاتصال.");}
 }
 async function acceptCall(){
  if(!incomingCall||!online)return;
  try{
   const call=incomingCall;setCallMode(call.mode);setCallStatus("جارٍ تجهيز المكالمة...");
   const pc=await createPeer(call.id,false,call.mode);
   await pc.setRemoteDescription(new RTCSessionDescription(call.offer!));
   const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
   await updateDoc(doc(db,"callSessions",call.id),{answer:pc.localDescription?.toJSON(),status:"active"});
   activeCallRef.current=call.id;setCallId(call.id);setCallState("active");setIncomingCall(null);
  }catch{cleanupCall();setError("تعذر قبول المكالمة. تحقق من إذن الكاميرا والميكروفون.");}
 }
 async function endCall(){
  const id=callId||incomingCall?.id;
  if(id)await updateDoc(doc(db,"callSessions",id),{status:"ended"}).catch(()=>undefined);
  cleanupCall();setCallStatus("تم إنهاء المكالمة.");
 }
 const sendText=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const value=draft.trim();if(!value||!activeContact||!online||busy)return;
  await sendMessage({kind:"text",text:value});setDraft("");
 };
 async function sendMessage(data:{kind:"text"|"image"|"audio";text:string;mediaUrl?:string;mediaType?:string;fileName?:string}){
  if(!activeContact||!online||busy)return;
  setBusy(true);setError("");setNotice("");
  const id="MSG-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);
  const msg:Message={id,senderUid:userUid,recipientUid:activeContact.id,senderName:myName,recipientName:activeContact.username||activeContact.email,senderRole:userRole,recipientRole:activeContact.role,text:data.text,participants:[userUid,activeContact.id],readBy:[userUid],kind:data.kind,mediaUrl:data.mediaUrl,mediaType:data.mediaType,fileName:data.fileName};
  try{await setDoc(doc(db,"companyMessages",id),{...msg,createdAt:serverTimestamp()});setMessages(v=>[...v,msg]);setNotice("تم إرسال الرسالة.");}
  catch{setError("لم يتم تأكيد إرسال الرسالة. تحقق من الاتصال وحاول مجدداً.");}
  finally{setBusy(false);}
 }
 async function uploadAndSend(file:File,kind:"image"|"audio"){
  if(!activeContact||!online||busy)return;
  if(file.size>20*1024*1024){setError("حجم الملف أكبر من 20 ميجابايت.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_")||kind;
   const path="company-chat/"+userUid+"/"+activeContact.id+"/"+Date.now()+"-"+safeName;
   const fileRef=ref(storage,path);await uploadBytes(fileRef,file,{contentType:file.type|| (kind==="audio"?"audio/webm":"image/jpeg")});
   const url=await getDownloadURL(fileRef);
   await sendMessage({kind,text:kind==="image"?"صورة":"رسالة صوتية",mediaUrl:url,mediaType:file.type,fileName:file.name});
  }catch{setError("تعذر رفع الملف أو إرساله. تحقق من إعدادات Firebase Storage والاتصال.");}
  finally{setBusy(false);}
 }
 async function handleImage(e:ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];if(file)await uploadAndSend(file,"image");e.target.value="";}
 async function toggleRecording(){
  if(recording){recorder.current?.stop();setRecording(false);return;}
  if(!activeContact||!online)return;
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   const mime=MediaRecorder.isTypeSupported("audio/webm;codecs=opus")?"audio/webm;codecs=opus":"audio/webm";
   const mediaRecorder=new MediaRecorder(stream,{mimeType:mime});recorder.current=mediaRecorder;chunks.current=[];
   mediaRecorder.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data);};
   mediaRecorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks.current,{type:mediaRecorder.mimeType||"audio/webm"});if(blob.size&&activeContact){const file=new File([blob],"voice-message.webm",{type:blob.type});void uploadAndSend(file,"audio");}};
   mediaRecorder.start();setRecording(true);setError("");
  }catch{setError("لم نتمكن من تسجيل الصوت. اسمح باستخدام الميكروفون.");}
 }
 const toggleTrack=(kind:"audio"|"video")=>{const track=localStream.current?.getTracks().find(t=>t.kind===kind);if(track)track.enabled=!track.enabled;};
 return <section className="company-chat panel">
  <div className="panel-head"><div><h3><MessageCircle size={19}/> مراسلات واتصالات الشركة</h3><p>كتابة ورسائل صوتية وصور ومكالمات مباشرة بين مستخدمي النظام</p></div><button className="secondary no-print" type="button" onClick={()=>{void loadContacts();}}><RefreshCw size={15}/> تحديث</button></div>
  {!online&&<div className="chat-offline">الدردشة والمكالمات تحتاج إلى اتصال بالإنترنت.</div>}
  {incomingCall&&callState==="idle"&&<div className="chat-incoming"><b>مكالمة واردة من {incomingCall.callerName}</b><span>{incomingCall.mode==="video"?"مكالمة فيديو":"مكالمة صوتية"}</span><button className="primary" onClick={()=>void acceptCall()}>قبول</button><button className="secondary" onClick={()=>{void updateDoc(doc(db,"callSessions",incomingCall.id),{status:"rejected"});setIncomingCall(null);}}>رفض</button></div>}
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
    {activeContact?<><div className="chat-conversation-head"><button className="secondary chat-back" type="button" onClick={()=>setMobileContacts(true)}>جهات التواصل</button><span className="chat-avatar">{isAdminRole(activeContact.role)?"م":isStoreRole(activeContact.role)?"خ":"•"}</span><div><b>{activeContact.username||activeContact.email}</b><small>{roleName(activeContact.role)}</small></div><div className="chat-call-actions"><button type="button" title="اتصال صوتي" disabled={!online||callState!=="idle"} onClick={()=>void startCall("audio")}><Phone size={17}/></button><button type="button" title="اتصال فيديو" disabled={!online||callState!=="idle"} onClick={()=>void startCall("video")}><Video size={18}/></button></div></div>
     {callState!=="idle"&&<div className="chat-call-panel"><div className="chat-video-grid"><video ref={remoteVideo} autoPlay playsInline/><video ref={localVideo} autoPlay muted playsInline/></div><p>{callStatus||"جارٍ تجهيز الاتصال..."}</p><div><button type="button" onClick={()=>toggleTrack("audio")}><MicOff size={16}/> كتم/فتح الصوت</button>{callMode==="video"&&<button type="button" onClick={()=>toggleTrack("video")}><Camera size={16}/> الكاميرا</button>}<button type="button" className="danger-btn" onClick={()=>void endCall()}><PhoneOff size={16}/> إنهاء</button></div></div>}
     <div className="chat-messages">{visibleMessages.map(m=><div key={m.id} className={"chat-bubble"+(m.senderUid===userUid?" mine":"")}>{m.kind==="image"&&m.mediaUrl?<a href={m.mediaUrl} target="_blank" rel="noreferrer"><img className="chat-image" src={m.mediaUrl} alt="صورة مرسلة"/></a>:m.kind==="audio"&&m.mediaUrl?<audio controls preload="none" src={m.mediaUrl}/>:<p>{m.text}</p>}<small>{m.senderUid===userUid?"أنت":m.senderName} · {m.createdAt?.toDate?m.createdAt.toDate().toLocaleString("ar"):m.createdAt?new Date(m.createdAt).toLocaleString("ar"):"الآن"} {m.senderUid===userUid&&<span>{(m.readBy||[]).includes(m.recipientUid)?"مقروءة":"مرسلة"}</span>}</small></div>)}{!visibleMessages.length&&<div className="empty">ابدأ المحادثة بإرسال أول رسالة.</div>}</div>
     <form className="chat-compose" onSubmit={sendText}><textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={2} maxLength={3000} placeholder="اكتب رسالتك هنا..." disabled={!online||busy}/><div className="chat-media-actions"><label title="إرسال صورة" className="chat-media-button"><ImagePlus size={19}/><input type="file" accept="image/*" capture="environment" onChange={e=>void handleImage(e)} disabled={!online||busy}/></label><button type="button" title={recording?"إيقاف التسجيل":"تسجيل رسالة صوتية"} className={recording?"recording":""} onClick={()=>void toggleRecording()} disabled={!online||busy}>{recording?<MicOff size={19}/>:<Mic size={19}/>}</button><button className="primary" type="submit" disabled={!online||busy||!draft.trim()}><Send size={17}/> إرسال</button></div></form>
    </>:<div className="empty">اختر جهة تواصل لبدء المحادثة.</div>}
   </div>
  </div>
  {error&&<p className="login-error">{error}</p>}{notice&&<p className="status good">{notice}</p>}
 </section>;
}
