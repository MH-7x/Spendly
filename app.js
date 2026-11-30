(() => {
"use strict";
const $ = s => document.querySelector(s);
const view = $("#view"), dlg = $("#dlg"), form = $("#form");
const LOCAL_KEY = "spendly-v1";
const DEFAULT_CATS = {
  expense: ["College","Food","Transport","Subscriptions","Domain & hosting","Client work","Mobile & internet","Shopping","Family","Other"],
  income: ["Client payment","Other income"]
};
const COLORS = ["#2f6fd0","#d9772b","#8a5bc4","#c9436b","#1c8f8a","#8c6d3f","#5a8f29","#b8941f","#6b7a8f","#c2452f"];

let docs = {};            // id -> data  ("settings", "subs", "m-YYYY-MM")
let ready = false, remote = null;
let tab = "home";
let reportMonth = today().slice(0,7), reportType = "expense";
const filter = {q:"", month:"", cat:"", type:""};

/* ---------- helpers ---------- */
function pad(n){return String(n).padStart(2,"0")}
function today(){const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
const num = new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
const rs = n => (n<0?"−":"")+"Rs "+num.format(Math.abs(n));
const round = n => Math.round(n*100)/100;
const sum = list => round(list.reduce((a,t)=>a+t.amount,0));
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const parseAmount = v => { const s=String(v).replace(/[,\s]/g,""); return /^\d+(\.\d{1,2})?$/.test(s)?Number(s):NaN };
const dateLabel = d => new Date(d+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
const monthLabel = (m,o={month:"long",year:"numeric"}) => new Date(m+"-01T00:00:00").toLocaleDateString("en-GB",o);
function shiftMonth(m,by){const [y,mo]=m.split("-").map(Number);const d=new Date(y,mo-1+by,1);return `${d.getFullYear()}-${pad(d.getMonth()+1)}`}
function nextDue(date,cycle,day){
  const m=shiftMonth(date.slice(0,7),cycle==="yearly"?12:1);const [y,mo]=m.split("-").map(Number);
  return `${m}-${pad(Math.min(day,new Date(y,mo,0).getDate()))}`;
}

/* ---------- data ---------- */
const settings = () => docs.settings || null;
const cats = type => settings()?.cats?.[type] || DEFAULT_CATS[type];
const color = c => { const i=cats("expense").indexOf(c); return i<0?(cats("income").includes(c)?"#117046":"#6b7a8f"):COLORS[i%COLORS.length] };
const allTx = () => Object.keys(docs).filter(k=>k.startsWith("m-")).flatMap(k=>docs[k].items||[]).sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at);
const subs = () => [...(docs.subs?.items||[])].sort((a,b)=>a.due.localeCompare(b.due));
const monthTx = m => docs["m-"+m]?.items || [];
const spent = list => sum(list.filter(t=>t.type==="expense"));
const earned = list => sum(list.filter(t=>t.type==="income"));
const balance = () => { const a=allTx(); return round((settings()?.opening||0)+earned(a)-spent(a)) };

const queues = {}, pending = {};   // pending: changes not yet confirmed
function save(id,data){
  docs = {...docs,[id]:data}; render();
  if(!remote){
    try{localStorage.setItem(LOCAL_KEY,JSON.stringify(docs))}
    catch{status("Not saved: browser storage is off",true)}
    return;
  }
  status("Saving…");
  pending[id]=data;
  const run = (queues[id]||Promise.resolve()).then(()=>remote.doc(id).set(data));
  const done = () => { if(pending[id]===data) delete pending[id] };
  queues[id] = run.then(()=>{done(); if(!Object.keys(pending).length) status("Synced")},e=>{
    done();
    status(e?.code==="quota_exceeded"?"Storage full. Delete some old entries.":"Last change wasn't saved. Check your internet and try again.",true);
  });
}
function putTx(tx,old){
  if(old && old.date.slice(0,7)!==tx.date.slice(0,7)) removeTx(old);
  const key="m-"+tx.date.slice(0,7);
  save(key,{items:[...(docs[key]?.items||[]).filter(t=>t.id!==tx.id),tx]});
}
function removeTx(tx){
  const key="m-"+tx.date.slice(0,7);
  save(key,{items:(docs[key]?.items||[]).filter(t=>t.id!==tx.id)});
}
const putSubs = items => save("subs",{items});
const putSettings = patch => save("settings",{...settings(),...patch});

function status(text,bad){const el=$("#sync");el.textContent=text;el.classList.toggle("bad",!!bad)}

function startLocal(){
  try{docs=JSON.parse(localStorage.getItem(LOCAL_KEY))||{}}catch{docs={}}
  ready=true; status("Saved on this device only"); render();
}
async function start(){
  if(!window.claude?.use) return startLocal();
  try{
    const [db,user]=await Promise.all([claude.use("db"),claude.use("user")]);
    const id=db&&user?await user.id():null;
    // Signed-in sync unavailable: do not silently switch to a second, separate record.
    if(!id) return fail("Sync is unavailable. Sign in to Claude and open the link again.");
    const col=db.collection("data/users/"+id);
    const timer=setTimeout(()=>status("Can't reach the server",true),10000);
    col.onSnapshot(snap=>{
      // wait for a confirmed read before allowing edits, so old data is never overwritten
      if(!ready && snap.metadata.fromCache) return;
      docs={...Object.fromEntries(snap.docs.map(d=>[d.id,d.data()])),...pending};
      remote=col;
      if(!snap.metadata.fromCache){clearTimeout(timer); if(!snap.metadata.hasPendingWrites && !$("#sync").classList.contains("bad")) status("Synced")}
      ready=true; render();
    },()=>{clearTimeout(timer);fail("Couldn't load your records. Reopen the page.")});
  }catch{fail("Couldn't load your records. Reopen the page.")}
}
function fail(msg){ready=false;status("Not synced",true);$("#openSettings").disabled=true;view.innerHTML=`<p class="alert over">${esc(msg)}</p>`}

/* ---------- views ---------- */
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = {
  "College":"M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5",
  "Food":"M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-3 2-4 6-3 10h3",
  "Transport":"M5 16V6a2 2 0 012-2h10a2 2 0 012 2v10zM5 11h14M7 16v3M17 16v3",
  "Subscriptions":"M4 12a8 8 0 0114-5l2 2M20 4v5h-5M20 12a8 8 0 01-14 5l-2-2M4 20v-5h5",
  "Domain & hosting":"M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  "Client work":"M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  "Mobile & internet":"M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2",
  "Shopping":"M5 8h14l-1 13H6zM9 10V6a3 3 0 016 0v4",
  "Family":"M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5",
  "Client payment":"M12 4v12M7 11l5 5 5-5M5 20h14"
};
const tile = (c,type) => `<span class="tile" style="--c:${type==="income"?"var(--in)":color(c)}">${ICONS[c]?svg(ICONS[c]):esc([...c][0]||"?")}</span>`;
const UP="M7 17L17 7M9 7h8v8", DOWN="M17 7L7 17M15 17H7V9";
function greeting(){const h=new Date().getHours();return h<12?"Good morning":h<17?"Good afternoon":"Good evening"}
const money = n => { const [a,b="00"]=num.format(Math.abs(n)).split("."); return `${n<0?"−":""}Rs ${a}<i>.${b.padEnd(2,"0")}</i>` };
function txRow(t){
  return `<button type="button" class="row" data-act="edit" data-id="${esc(t.id)}">${tile(t.cat,t.type)}
  <span class="grow"><b>${esc(t.note||t.cat)}</b><small>${esc(t.cat)}</small></span>
  <span class="end"><span class="amt${t.type==="income"?" in":""}">${t.type==="income"?"+":"−"}${rs(t.amount)}</span><small>${dayName(t.date)}</small></span></button>`;
}
const panel = (html,empty) => `<div class="panel">${html||`<p class="empty">${empty}</p>`}</div>`;
const head = (title,act,label,extra="") => `<div class="head"><h2>${title}</h2>${act?`<button type="button" class="link" data-act="${act}" ${extra}>${label}</button>`:""}</div>`;
function dayName(d){
  const diff=Math.round((new Date(today())-new Date(d))/864e5);
  return diff===0?"Today":diff===1?"Yesterday":dateLabel(d);
}
function grouped(list){
  const days={}; list.forEach(t=>(days[t.date]||=[]).push(t));
  return Object.entries(days).map(([d,l])=>`<div class="day"><span>${dayName(d)}</span><span>${spent(l)?"Spent "+rs(spent(l)):""}</span></div>${panel(l.map(txRow).join(""))}`).join("");
}
function budgetCard(label,used,limit,c){
  const p=used/limit*100, col=p>100?"var(--out)":p>=80?"var(--gold)":c||"var(--ink)";
  return `<div class="card"><div class="card-top">${c?tile(label):`<span class="tile" style="--c:var(--ink)">${svg("M4 7h16v12H4zM4 11h16M15 15h2")}</span>`}
  <span class="grow"><b>${esc(label)}</b><small>${used>limit?`<span class="out">${rs(round(used-limit))} over</span>`:`${rs(round(limit-used))} left`}</small></span>
  <span class="ring" style="--p:${Math.min(p,100)};--c:${col}"><span>${Math.round(p)}%</span></span></div>
  <div class="bar" role="img" aria-label="${Math.round(p)}% used"><i style="--w:${Math.min(p,100)}%;--c:${col}"></i></div>
  <div class="line muted"><span>${rs(used)}</span><span>${rs(limit)}</span></div></div>`;
}
function warnings(){
  const list=monthTx(today().slice(0,7)), s=settings(), out=[];
  const check=(name,used,lim)=>{ if(!lim)return; if(used>lim) out.push(["over",`${name}: ${rs(round(used-lim))} over budget this month.`]); else if(used>=lim*.8) out.push(["",`${name}: ${Math.floor(used/lim*100)}% of the budget used.`]) };
  check("Total",spent(list),s.budget);
  for(const [c,l] of Object.entries(s.limits||{})) check(c,spent(list.filter(t=>t.cat===c)),l);
  return out.map(([k,m])=>`<div class="alert ${k}">${esc(m)}</div>`).join("");
}
function subRow(s){
  const days=Math.round((new Date(s.due)-new Date(today()))/864e5), n=Math.abs(days);
  const when=days<0?`<span class="out">${n} ${n===1?"day":"days"} late</span>`:days===0?"Due today":`Due in ${n} ${n===1?"day":"days"}`;
  return `<div class="row"><button type="button" class="hit" data-act="subedit" data-id="${esc(s.id)}">${tile(s.cat)}<span class="grow"><b>${esc(s.name)}</b><small>${rs(s.amount)}</small><small>${when}</small></span></button>
  <button type="button" class="pill dark" data-act="pay" data-id="${esc(s.id)}">Mark paid</button></div>`;
}
function donut(entries,total,label){
  let at=0; const gap=entries.length>1?1.2:0;
  const arcs=entries.map(([c,v])=>{const len=v/total*100, a=`<circle cx="21" cy="21" r="17" pathLength="100" stroke="${color(c)}" stroke-dasharray="${Math.max(len-gap,.6)} ${100-Math.max(len-gap,.6)}" stroke-dashoffset="${-at}"/>`; at+=len; return a}).join("");
  return `<div class="donut"><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="track" cx="21" cy="21" r="17"/>${arcs}</svg><div><small>${label}</small><b>${rs(total)}</b></div></div>`;
}
const views = {
  home(){
    const month=monthTx(today().slice(0,7)), all=allTx();
    const seen=new Set(), quick=[];
    for(const t of all){const k=[t.cat,t.amount,t.note].join("|"); if(t.type==="expense"&&!seen.has(k)){seen.add(k);quick.push(t)} if(quick.length===6)break}
    const soon=subs().filter(s=>(new Date(s.due)-new Date(today()))/864e5<=7);
    const act=(a,label,icon,extra="",cls="")=>`<button type="button" class="act ${cls}" data-act="${a}" ${extra}><span>${svg(icon)}</span>${label}</button>`;
    const flow=(label,v,icon,cls)=>`<div><p><span class="${cls}">${svg(icon)}</span>${label}</p><b>${rs(v)}</b><small>This month</small></div>`;
    return `<section class="hero"><p>Total balance</p><span class="money-big">${money(balance())}</span><span class="chip">Spent today ${rs(spent(month.filter(t=>t.date===today())))}</span>
    <div class="acts">${act("add","Payment",DOWN,'data-type="income"')}${act("add","Expense",UP,'data-type="expense"',"main")}${act("goto","History","M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z",'data-to="history"')}</div>
    <div class="flows">${flow("Money in",earned(month),DOWN,"up")}${flow("Money out",spent(month),UP,"down")}</div></section>
    ${warnings()}
    ${quick.length?`${head("Quick add")}<div class="chips">${quick.map(t=>`<button type="button" class="pill" data-act="repeat" data-id="${esc(t.id)}">${esc(t.note||t.cat)}, ${rs(t.amount)}</button>`).join("")}</div>`:""}
    ${soon.length?`${head("Upcoming subscriptions")}${panel(soon.map(subRow).join(""))}`:""}
    ${head("Recent transactions",all.length?"goto":"","See all",'data-to="history"')}${panel(all.slice(0,5).map(txRow).join(""),"No transactions yet. Tap + to add your first expense.")}`;
  },
  history(){
    const months=[...new Set(allTx().map(t=>t.date.slice(0,7)))];
    const opt=(v,l,sel)=>`<option value="${esc(v)}"${v===sel?" selected":""}>${esc(l)}</option>`;
    const used=[...new Set([...cats("expense"),...cats("income"),...allTx().map(t=>t.cat)])];
    return `<div class="filters"><input type="search" id="fq" placeholder="Search" aria-label="Search" value="${esc(filter.q)}">
    <select data-f="month" aria-label="Month">${opt("","Month",filter.month)}${months.map(m=>opt(m,monthLabel(m,{month:"short",year:"numeric"}),filter.month)).join("")}</select>
    <select data-f="type" aria-label="Type">${opt("","Type",filter.type)}${opt("expense","Expense",filter.type)}${opt("income","Payment",filter.type)}</select>
    <select data-f="cat" aria-label="Category">${opt("","Category",filter.cat)}${used.map(c=>opt(c,c,filter.cat)).join("")}</select></div><div id="results">${results()}</div>`;
  },
  reports(){
    const isOut=reportType==="expense", total=isOut?spent:earned;
    const list=monthTx(reportMonth), sumNow=total(list);
    const by={}; list.filter(t=>t.type===reportType).forEach(t=>by[t.cat]=round((by[t.cat]||0)+t.amount));
    const entries=Object.entries(by).sort((a,b)=>b[1]-a[1]);
    const six=[5,4,3,2,1,0].map(i=>shiftMonth(reportMonth,-i)).map(m=>({m,v:total(monthTx(m))}));
    const max=Math.max(1,...six.map(x=>x.v)), net=round(earned(list)-spent(list));
    const seg=(v,l)=>`<button type="button" data-act="rtype" data-type="${v}" aria-pressed="${reportType===v}">${l}</button>`;
    return `<div class="month"><button type="button" class="icon" data-act="month" data-by="-1" aria-label="Previous month">${svg("M15 5l-7 7 7 7")}</button><h2>${monthLabel(reportMonth)}</h2><button type="button" class="icon" data-act="month" data-by="1" aria-label="Next month"${reportMonth>=today().slice(0,7)?" disabled":""}>${svg("M9 5l7 7-7 7")}</button></div>
    <div class="seg switch">${seg("expense","Expenses")}${seg("income","Income")}</div>
    <div class="card center">${donut(entries,sumNow,isOut?"Total spent":"Total received")}<p class="muted">Net this month <b class="${net<0?"out":"in"}">${net>0?"+":""}${rs(net)}</b></p></div>
    ${head("By category")}${entries.length?entries.map(([c,v])=>`<div class="card"><div class="card-top">${tile(c,reportType)}<span class="grow"><b>${esc(c)}</b><small>${Math.round(v/sumNow*100)}% of total</small></span><span class="amt">${rs(v)}</span></div><div class="bar"><i style="--w:${v/sumNow*100}%;--c:${color(c)}"></i></div></div>`).join(""):panel("",isOut?"No expenses this month.":"No income this month.")}
    ${head("Last 6 months")}<div class="panel"><div class="chart">${six.map(x=>`<div class="col${x.m===reportMonth?" now":""}"><div class="track" role="img" aria-label="${monthLabel(x.m)}: ${rs(x.v)}"><i style="--h:${x.v/max*100}%"></i></div>${monthLabel(x.m,{month:"short"})}</div>`).join("")}</div></div>`;
  },
  plan(){
    const s=settings(), month=monthTx(today().slice(0,7)), list=subs(), monthly=round(list.reduce((a,x)=>a+(x.cycle==="yearly"?x.amount/12:x.amount),0));
    const cards=(s.budget?budgetCard("Total budget",spent(month),s.budget):"")+Object.entries(s.limits||{}).map(([c,l])=>budgetCard(c,spent(month.filter(t=>t.cat===c)),l,color(c))).join("");
    return `${head("Budget","budget","Set limits")}${cards||panel("","No limits yet. Set one and you'll get a warning at 80%.")}
    ${head("Subscriptions","subadd","Add new")}${panel(list.map(subRow).join(""),"Add hosting, domains or monthly plans to keep track of due dates.")}
    ${list.length?`<p class="hint">About ${rs(monthly)} per month. Money is deducted only when you tap Mark paid.</p>`:""}`;
  }
};
function results(){
  const q=filter.q.trim().toLowerCase();
  const list=allTx().filter(t=>(!filter.month||t.date.startsWith(filter.month))&&(!filter.type||t.type===filter.type)&&(!filter.cat||t.cat===filter.cat)&&(!q||(t.note+" "+t.cat).toLowerCase().includes(q)));
  return `<p class="hint">${list.length} ${list.length===1?"entry":"entries"}. Spent ${rs(spent(list))}, received ${rs(earned(list))}</p>${grouped(list.slice(0,300))||panel("","No matching entries.")}${list.length>300?'<p class="hint">Showing the first 300. Pick a month to narrow it down.</p>':""}`;
}
/* ---------- first-run wizard ---------- */
const wiz={step:0,name:"",opening:"",budget:""};
const SLIDES=[
  ["Welcome to Spendly","Add each expense in a few taps and always know what you have left.","M4 7h16v12H4zM4 11h16M15 15h2"],
  ["See where it goes","Categories and monthly reports show what you spend the most on.","M5 20v-8M12 20V4M19 20v-11"],
  ["Stay in control","Set a budget and keep an eye on upcoming subscriptions.","M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5"]
];
const STEPS=[
  {key:"name",title:"What's your name?",text:"We'll use it to greet you.",label:"Your name",attrs:'maxlength="30" autocomplete="given-name" placeholder="Your name"'},
  {key:"opening",title:"What's your balance?",text:"The total money you have right now, in PKR.",label:"Starting balance (PKR)",attrs:'inputmode="decimal" autocomplete="off" placeholder="0"',money:true},
  {key:"budget",title:"Set a monthly budget",text:"You'll get a warning when you reach 80% of it. You can change this later.",label:"Monthly budget (PKR)",attrs:'inputmode="decimal" autocomplete="off" placeholder="0"',money:true,skip:true}
];
const LAST=SLIDES.length+STEPS.length-1;
function showWizard(){
  const i=wiz.step, slide=SLIDES[i], q=STEPS[i-SLIDES.length];
  const dots=(n,at)=>`<div class="dots" aria-hidden="true">${Array.from({length:n},(_,k)=>`<i${k===at?' class="on"':""}></i>`).join("")}</div>`;
  const back=i?`<button type="button" class="link" data-act="wback">Back</button>`:"<span></span>";
  view.innerHTML=`<form class="wizard" id="wizard" novalidate>
  <div class="wiz-top">${back}${slide&&i<SLIDES.length-1?'<button type="button" class="link" data-act="wintro">Skip intro</button>':q?`<span class="muted">Step ${i-SLIDES.length+1} of ${STEPS.length}</span>`:""}</div>
  ${slide?`<div class="art">${svg(slide[2])}</div><h2>${slide[0]}</h2><p>${slide[1]}</p>`
   :`<h2>${q.title}</h2><p>${q.text}</p><input id="wfield" class="${q.money?"money-input":""}" aria-label="${q.label}" value="${esc(wiz[q.key])}" ${q.attrs}><p class="err" id="werr" role="alert"></p>`}
  <div class="wiz-foot">${slide?dots(SLIDES.length,i):dots(STEPS.length,i-SLIDES.length)}
  <button type="submit" class="btn primary">${i===LAST?"Finish setup":i===SLIDES.length-1?"Get started":"Continue"}</button>
  ${q?.skip?'<button type="button" class="link" data-act="wskip">Skip for now</button>':""}</div></form>`;
  if(q) $("#wfield").focus();
}
function wizardGo(step){wiz.step=step;showWizard();window.scrollTo(0,0)}
function finishWizard(){
  tab="home";
  save("settings",{name:wiz.name,opening:parseAmount(wiz.opening),budget:wiz.budget?parseAmount(wiz.budget):0,limits:{},cats:DEFAULT_CATS});
}
function wizardNext(){
  const q=STEPS[wiz.step-SLIDES.length];
  if(q){
    const v=$("#wfield").value.trim(), err=m=>{$("#werr").textContent=m};
    if(q.key==="name"&&!v)return err("Enter your name to continue.");
    if(q.key==="opening"&&Number.isNaN(parseAmount(v)))return err("Enter your balance as a number. Use 0 if you have none.");
    if(q.key==="budget"&&!(parseAmount(v)>0))return err("Enter an amount, or tap Skip for now.");
    wiz[q.key]=v;
  }
  wiz.step===LAST?finishWizard():wizardGo(wiz.step+1);
}

function render(){
  if(!ready)return;
  $("#openSettings").disabled=$("#fab").disabled=!settings();
  $("#title").textContent={home:greeting()+(settings()?.name?", "+settings().name:""),history:"History",reports:"Reports",plan:"Plan"}[tab];
  document.querySelectorAll("[data-tab]").forEach(b=>b.dataset.tab===tab?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  $(".app").classList.toggle("setup",!settings());
  if(!settings()){
    $(".app").classList.remove("home");
    if(dlg.open) dlg.close();
    if(!$("#wizard")) showWizard();   // don't redraw while someone is typing
    return;
  }
  $(".app").classList.toggle("home",tab==="home");
  const a=document.activeElement, keep=a&&view.contains(a)&&a.id==="fq"?a.selectionStart:null;
  view.innerHTML=views[tab]();
  if(keep!==null){const el=$("#fq");el.focus();el.setSelectionRange(keep,keep)}
}

/* ---------- dialogs ---------- */
let onSubmit=null, onDelete=null;
function openForm(title,body,label,submit,del){
  form.innerHTML=`<div class="sheet-head"><h2 id="dlgTitle">${title}</h2><button type="button" class="icon" data-close aria-label="Close">${svg("M6 6l12 12M18 6L6 18")}</button></div>${body}<p class="err" role="alert"></p><div class="foot">${del?'<button type="button" class="btn danger" data-delete>Delete</button>':""}<button type="submit" class="btn primary">${label}</button></div>`;
  onSubmit=submit; onDelete=del; if(!dlg.open) dlg.showModal();
}
const radios = (name,list,sel) => list.map(([v,l])=>`<label class="choice"><input type="radio" name="${name}" value="${esc(v)}"${v===sel?" checked":""}><span>${esc(l)}</span></label>`).join("");
const catPicker = (list,sel) => `<fieldset><legend>Category</legend><div class="choices">${radios("cat",list.map(c=>[c,c]),list.includes(sel)?sel:list[0])}</div></fieldset>`;
const field = (label,name,value="",attrs="") => `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const amountField = v => `<label class="amount"><span>Rs</span><input name="amount" value="${esc(v)}" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Amount in PKR" autofocus></label>`;

function txForm(type,tx,isEdit){
  const list=[...cats(type)]; if(tx?.cat&&tx.type===type&&!list.includes(tx.cat))list.push(tx.cat);
  openForm(isEdit?"Edit entry":"New entry",
    (isEdit?"":`<div class="seg">${radios("type",[["expense","Expense"],["income","Payment"]],type)}</div>`)+
    amountField(tx?.amount)+catPicker(list,tx?.cat)+
    field("Note (optional)","note",tx?.note,`maxlength="120" placeholder="${type==="income"?"Client name, AED amount":"e.g. Bus fare"}"`)+
    field("Date","date",tx?.date&&(isEdit||tx.keepDate)?tx.date:today(),`type="date" max="${today()}"`),
    isEdit?"Save changes":"Save",f=>{
      const amount=parseAmount(f.amount);
      if(!(amount>0))return "Enter a valid amount, like 250.";
      if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date)||f.date>today())return "Choose today or an earlier date.";
      putTx({id:isEdit?tx.id:uid(),at:isEdit?tx.at:Date.now(),type,amount,cat:f.cat,note:f.note.trim(),date:f.date},isEdit?tx:null);
    },isEdit?()=>{removeTx(tx);toast("Entry deleted",()=>putTx(tx))}:null);
}
function subForm(s){
  openForm(s?"Edit subscription":"Add subscription",
    field("Name","name",s?.name,'maxlength="60" placeholder="e.g. Client domain"')+amountField(s?.amount)+
    catPicker(cats("expense"),s?.cat||"Subscriptions")+
    `<div class="seg">${radios("cycle",[["monthly","Monthly"],["yearly","Yearly"]],s?.cycle||"monthly")}</div>`+
    field("Next due date","due",s?.due||today(),'type="date"'),"Save",f=>{
      const amount=parseAmount(f.amount);
      if(!f.name.trim())return "Enter a name.";
      if(!(amount>0))return "Enter a valid amount.";
      if(!f.due)return "Choose a due date.";
      const day=s&&s.due===f.due?s.day:Number(f.due.slice(8));
      const item={id:s?.id||uid(),name:f.name.trim(),amount,cat:f.cat,cycle:f.cycle,due:f.due,day};
      putSubs([...subs().filter(x=>x.id!==item.id),item]);
    },s?()=>{putSubs(subs().filter(x=>x.id!==s.id));toast("Subscription deleted",()=>putSubs([...subs(),s]))}:null);
}
function budgetForm(){
  const s=settings();
  openForm("Monthly limits",`<p class="hint">Leave a field empty for no limit.</p>`+field("Total monthly budget","total",s.budget||"",'inputmode="decimal"')+
    cats("expense").map((c,i)=>field(esc(c),"c"+i,s.limits?.[c]||"",'inputmode="decimal"')).join(""),"Save limits",f=>{
      const read=v=>v.trim()===""?0:parseAmount(v);
      const total=read(f.total), limits={};
      for(const [i,c] of cats("expense").entries()){const v=read(f["c"+i]); if(Number.isNaN(v))return `Enter the ${c} limit as a number.`; if(v>0)limits[c]=v}
      if(Number.isNaN(total))return "Enter the total budget as a number.";
      // limits is replaced as a whole
      putSettings({budget:total,limits});
    });
}
function settingsForm(){
  const s=settings();
  openForm("Settings",field("Your name","name",s.name||"",'maxlength="30"')+field("Starting balance (PKR)","opening",s.opening,'inputmode="decimal"')+
    `<p class="hint">The money you had before your first entry.</p>`+
    field("New expense category","exp","",'maxlength="30"')+field("New payment category","inc","",'maxlength="30"'),"Save settings",f=>{
      if(!f.name.trim())return "Enter your name.";
      const opening=parseAmount(f.opening); if(Number.isNaN(opening))return "Enter the starting balance as a number.";
      const next={expense:[...cats("expense")],income:[...cats("income")]};
      for(const [k,v] of [["expense",f.exp],["income",f.inc]]){const n=v.trim(); if(!n)continue; if(next[k].some(c=>c.toLowerCase()===n.toLowerCase()))return `The "${n}" category already exists.`; next[k].push(n)}
      putSettings({name:f.name.trim(),opening,cats:next});
    });
}

/* ---------- toast with undo ---------- */
let undoFn=null, toastTimer;
function toast(msg,undo){
  const t=$("#toast");t.querySelector("span").textContent=msg;undoFn=undo;t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,7000);
}
$("#toast button").addEventListener("click",()=>{$("#toast").hidden=true;undoFn?.();undoFn=null});

/* ---------- events ---------- */
form.addEventListener("submit",e=>{
  e.preventDefault();
  const err=onSubmit(Object.fromEntries(new FormData(form)));
  if(err) form.querySelector(".err").textContent=err; else dlg.close();
});
form.addEventListener("click",e=>{
  if(e.target.closest("[data-close]"))dlg.close();
  else if(e.target.closest("[data-delete]")){onDelete?.();dlg.close()}
});
form.addEventListener("change",e=>{
  if(e.target.name!=="type")return;
  const f=Object.fromEntries(new FormData(form));
  txForm(f.type,{amount:f.amount,note:f.note,date:f.date,keepDate:true},false);
  form.querySelector(`[name=type][value="${f.type}"]`).focus();
});
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
$("#fab").addEventListener("click",()=>txForm("expense"));
$("#openSettings").addEventListener("click",settingsForm);
$(".dock").addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(!b||!ready)return;tab=b.dataset.tab;render();window.scrollTo(0,0)});
view.addEventListener("submit",e=>{e.preventDefault();if(e.target.id==="wizard"&&ready)wizardNext()});
view.addEventListener("input",e=>{if(e.target.id==="wfield")$("#werr").textContent="";if(e.target.id==="fq"){filter.q=e.target.value;$("#results").innerHTML=results()}});
view.addEventListener("change",e=>{const k=e.target.dataset.f;if(k){filter[k]=e.target.value;$("#results").innerHTML=results()}});
view.addEventListener("click",e=>{
  const b=e.target.closest("[data-act]");if(!b)return;
  const {act,id}=b.dataset;
  const tx=allTx().find(t=>t.id===id), sub=subs().find(s=>s.id===id);
  if(act==="wback"){const q=STEPS[wiz.step-SLIDES.length]; if(q)wiz[q.key]=$("#wfield").value.trim(); wizardGo(wiz.step-1)}
  else if(act==="wintro")wizardGo(SLIDES.length)
  else if(act==="wskip"){wiz.budget="";finishWizard()}
  else if(act==="add")txForm(b.dataset.type);
  else if(act==="repeat"&&tx)txForm("expense",tx,false);
  else if(act==="edit"&&tx)txForm(tx.type,tx,true);
  else if(act==="goto"){tab=b.dataset.to;render();window.scrollTo(0,0)}
  else if(act==="rtype"){reportType=b.dataset.type;render()}
  else if(act==="month"){reportMonth=shiftMonth(reportMonth,Number(b.dataset.by));render()}
  else if(act==="budget")budgetForm();
  else if(act==="subadd")subForm();
  else if(act==="subedit"&&sub)subForm(sub);
  else if(act==="pay"&&sub){
    const entry={id:uid(),at:Date.now(),type:"expense",amount:sub.amount,cat:sub.cat,note:sub.name,date:today()};
    putTx(entry);
    putSubs(subs().map(s=>s.id===id?{...s,due:nextDue(s.due,s.cycle,s.day)}:s));
    toast(`${sub.name} paid`,()=>{removeTx(entry);putSubs(subs().map(s=>s.id===id?sub:s))});
  }
});
start();
})();
