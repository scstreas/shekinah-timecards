import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowDownToLine, ArrowRight, CalendarDays, CheckCircle2, Clock3, Download,
  Eye, EyeOff, FileClock, LogOut, Mail, Pencil, Plus, RefreshCw, ShieldCheck,
  Timer, Users, UserPlus, X,
} from "lucide-react";
import { configured, supabase } from "./supabase";

type Profile = {
  id: string; first_name: string; last_name: string; email: string;
  role: "employee" | "admin"; employee_number: string | null;
  annual_salary: number; fte: number; active: boolean;
};
type PayPeriod = {
  id: string; name: string; start_date: string; end_date: string;
  payroll_date: string | null; status: "open" | "closed" | "processed";
};
type Punch = {
  id: string; employee_id: string; punch_type: "clock_in" | "clock_out";
  punched_at: string; created_at: string; created_by: string | null;
  edited_at: string | null; edited_by: string | null; edit_reason: string | null;
  source: string;
};
type Adjustment = {
  id: string; employee_id: string; work_date: string;
  adjustment_type: "missed_clock_in" | "missed_clock_out" | "hours_adjustment";
  adjusted_punch_time: string | null; hours_delta: number | null;
  reason: string; created_by: string; created_at: string;
};
type Event = { id: string; punch_type: "clock_in" | "clock_out"; punched_at: string; source: string; reason?: string };
type DayTotal = { date: string; hours: number; events: Event[]; issue: string | null };
type Summary = { total: number; regular: number; overtime: number; days: DayTotal[]; weeks: { start: string; hours: number; overtime: number }[]; currentIn: Event | null };

const client = supabase;
const PAY_DATES = [
  "2026-08-14","2026-08-28","2026-09-15","2026-09-30","2026-10-15","2026-10-30",
  "2026-11-13","2026-11-30","2026-12-15","2026-12-30","2027-01-15","2027-01-29",
  "2027-02-15","2027-02-26","2027-03-15","2027-03-30","2027-04-15","2027-04-30",
  "2027-05-14","2027-05-28","2027-06-15","2027-06-30","2027-07-15","2027-07-30",
];
const PERIODS_2627 = [
  ["2026-07-26","2026-08-08"],["2026-08-09","2026-08-22"],["2026-08-23","2026-09-12"],
  ["2026-09-13","2026-09-26"],["2026-09-27","2026-10-10"],["2026-10-11","2026-10-24"],
  ["2026-10-25","2026-11-07"],["2026-11-08","2026-11-21"],["2026-11-22","2026-12-12"],
  ["2026-12-13","2026-12-26"],["2026-12-27","2027-01-09"],["2027-01-10","2027-01-23"],
  ["2027-01-24","2027-02-06"],["2027-02-07","2027-02-20"],["2027-02-21","2027-03-06"],
  ["2027-03-07","2027-03-27"],["2027-03-28","2027-04-10"],["2027-04-11","2027-04-24"],
  ["2027-04-25","2027-05-08"],["2027-05-09","2027-05-22"],["2027-05-23","2027-06-12"],
  ["2027-06-13","2027-06-26"],["2027-06-27","2027-07-10"],["2027-07-11","2027-07-24"],
];

function localDate(d: Date) { const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),day=String(d.getDate()).padStart(2,"0"); return `${y}-${m}-${day}`; }
function localMidnightIso(date: string) { const [y,m,d]=date.split("-").map(Number); return new Date(y,m-1,d).toISOString(); }
function nextDate(date: string) { const [y,m,d]=date.split("-").map(Number); return localDate(new Date(y,m-1,d+1)); }
function fmtDate(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}); }
function fmtTime(value: string) { return new Date(value).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}); }
function fmtHours(value: number) { return `${(Math.round(value*100)/100).toFixed(2)} hrs`; }
function money(value: number) { return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value); }
function sundayOf(date: string) { const [y,m,d]=date.split("-").map(Number); const x=new Date(y,m-1,d); x.setDate(x.getDate()-x.getDay()); return localDate(x); }
function fullName(p: Profile) { return `${p.first_name} ${p.last_name}`.trim(); }
function errText(e: unknown) { return e instanceof Error ? e.message : String(e); }

function summarize(punches: Punch[], adjustments: Adjustment[], employeeId: string, start: string, end: string): Summary {
  const events: Event[] = punches.filter(p=>p.employee_id===employeeId).map(p=>({id:p.id,punch_type:p.punch_type,punched_at:p.punched_at,source:p.source}));
  const hourDeltas = new Map<string,number>();
  adjustments.filter(a=>a.employee_id===employeeId).forEach(a=>{
    if(a.adjustment_type==="hours_adjustment") hourDeltas.set(a.work_date,(hourDeltas.get(a.work_date)||0)+Number(a.hours_delta||0));
    else if(a.adjusted_punch_time) events.push({id:`adjustment-${a.id}`,punch_type:a.adjustment_type==="missed_clock_in"?"clock_in":"clock_out",punched_at:a.adjusted_punch_time,source:"admin adjustment",reason:a.reason});
  });
  events.sort((a,b)=>new Date(a.punched_at).getTime()-new Date(b.punched_at).getTime());
  const byDay=new Map<string,Event[]>();
  events.forEach(e=>{const k=localDate(new Date(e.punched_at)); if(k>=start&&k<=end){const arr=byDay.get(k)||[];arr.push(e);byDay.set(k,arr);}});
  const days:DayTotal[]=[]; let currentIn:Event|null=null;
  for(let d=start;d<=end;d=nextDate(d)){
    const dayEvents=(byDay.get(d)||[]).sort((a,b)=>new Date(a.punched_at).getTime()-new Date(b.punched_at).getTime());
    let hrs=hourDeltas.get(d)||0, open:Event|null=null, issue:string|null=null;
    for(const ev of dayEvents){
      if(ev.punch_type==="clock_in"){
        if(open) issue="A previous clock-in has no matching clock-out.";
        open=ev;
      } else if(open){
        const duration=(new Date(ev.punched_at).getTime()-new Date(open.punched_at).getTime())/3600000;
        if(duration>=0) hrs+=duration; else issue="A clock-out occurs before its clock-in.";
        open=null;
      } else issue="Clock-out has no matching clock-in.";
    }
    if(open) { currentIn=open; if(!issue)issue="Clock-in is still open."; }
    days.push({date:d,hours:hrs,events:dayEvents,issue});
  }
  const weeksMap=new Map<string,number>();
  days.forEach(d=>{const w=sundayOf(d.date);weeksMap.set(w,(weeksMap.get(w)||0)+d.hours);});
  const weeks=[...weeksMap.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([start,hours])=>({start,hours,overtime:Math.max(0,hours-40)}));
  const total=days.reduce((s,d)=>s+d.hours,0), overtime=weeks.reduce((s,w)=>s+w.overtime,0);
  // The spreadsheet calculates weekly OT and applies the fixed semimonthly salary separately.
  return {total,regular:total-overtime,overtime,days,weeks,currentIn};
}

export default function App() {
  const [session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<Profile|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[showPassword,setShowPassword]=useState(false);
  const [activationMode,setActivationMode]=useState(location.pathname==="/auth/activate"),[newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState("");
  const [error,setError]=useState(""),[notice,setNotice]=useState("");
  const [periods,setPeriods]=useState<PayPeriod[]>([]),[periodId,setPeriodId]=useState("");
  const [punches,setPunches]=useState<Punch[]>([]),[adjustments,setAdjustments]=useState<Adjustment[]>([]),[employees,setEmployees]=useState<Profile[]>([]),[latestByEmployee,setLatestByEmployee]=useState<Map<string,Punch>>(new Map()),[refreshing,setRefreshing]=useState(false);
  const [showAdjust,setShowAdjust]=useState(false),[showEditPunch,setShowEditPunch]=useState<Punch|null>(null),[showEditProfile,setShowEditProfile]=useState<Profile|null>(null),[showCreateEmployee,setShowCreateEmployee]=useState(false);

  const loadProfile=useCallback(async(id:string)=>{
    if(!client) return null;
    const {data,error}=await client.from("profiles").select("id,first_name,last_name,email,role,employee_number,annual_salary,fte,active").eq("id",id).maybeSingle();
    if(error)throw error; setProfile(data as Profile|null); return data as Profile|null;
  },[]);

  useEffect(()=>{
    if(!client){setLoading(false);return;} let alive=true;
    client.auth.getSession().then(async({data,error})=>{
      if(!alive)return; if(error)setError(error.message); setSession(data.session);
      if(data.session){try{await loadProfile(data.session.user.id);}catch(e){setError(errText(e));}}
      if(alive)setLoading(false);
    });
    const {data:sub}=client.auth.onAuthStateChange((_event,s)=>{
      setSession(s); if(!s){setProfile(null);setLoading(false);} else window.setTimeout(()=>{if(alive)loadProfile(s.user.id).catch(e=>setError(errText(e)));},0);
    });
    return()=>{alive=false;sub.subscription.unsubscribe();};
  },[loadProfile]);

  const loadPeriods=useCallback(async()=>{
    if(!client)return;
    const {data,error}=await client.from("pay_periods").select("id,name,start_date,end_date,payroll_date,status").order("start_date",{ascending:false});
    if(error)throw error;
    const list=(data||[]) as PayPeriod[];setPeriods(list);
    if(list.length&&!list.some(p=>p.id===periodId)){const today=localDate(new Date());const active=list.find(p=>p.status==="open"&&p.start_date<=today&&p.end_date>=today);const open=active||list.find(p=>p.status==="open"&&p.start_date<=today)||list.find(p=>p.status==="open")||list[0];setPeriodId(open.id);}
  },[periodId]);

  const loadPeriodData=useCallback(async()=>{
    if(!client||!profile||!periodId)return;
    const period=periods.find(p=>p.id===periodId);if(!period)return;
    setRefreshing(true);setError("");
    const from=localMidnightIso(period.start_date),to=localMidnightIso(nextDate(period.end_date));
    try{
      const [p,a,status]=await Promise.all([
        client.from("time_punches").select("id,employee_id,punch_type,punched_at,created_at,created_by,edited_at,edited_by,edit_reason,source").gte("punched_at",from).lt("punched_at",to).order("punched_at",{ascending:true}),
        client.from("time_adjustments").select("id,employee_id,work_date,adjustment_type,adjusted_punch_time,hours_delta,reason,created_by,created_at").gte("work_date",period.start_date).lte("work_date",period.end_date),
        profile.role==="admin"
          ? client.from("time_punches").select("id,employee_id,punch_type,punched_at,created_at,created_by,edited_at,edited_by,edit_reason,source").order("punched_at",{ascending:false}).limit(5000)
          : client.from("time_punches").select("id,employee_id,punch_type,punched_at,created_at,created_by,edited_at,edited_by,edit_reason,source").eq("employee_id",profile.id).order("punched_at",{ascending:false}).limit(1),
      ]);
      if(p.error)throw p.error;if(a.error)throw a.error;if(status.error)throw status.error;setPunches((p.data||[]) as Punch[]);setAdjustments((a.data||[]) as Adjustment[]);
      const latest=new Map<string,Punch>();[...(status.data||[]) as Punch[]].sort((x,y)=>x.punched_at.localeCompare(y.punched_at)).forEach(x=>latest.set(x.employee_id,x));setLatestByEmployee(latest);
      if(profile.role==="admin"){
        const {data,error}=await client.from("profiles").select("id,first_name,last_name,email,role,employee_number,annual_salary,fte,active").order("last_name");
        if(error)throw error;setEmployees((data||[]) as Profile[]);
      }
    }catch(e){setError(errText(e));}finally{setRefreshing(false);}
  },[profile,periodId,periods]);

  useEffect(()=>{if(!client||!session||!profile)return;loadPeriods().catch(e=>setError(errText(e)));},[session,profile,loadPeriods]);
  useEffect(()=>{if(!client||profile?.role!=="admin")return;client.from("profiles").select("id,first_name,last_name,email,role,employee_number,annual_salary,fte,active").order("last_name").then(({data,error})=>{if(error)setError(errText(error));else setEmployees((data||[]) as Profile[]);});},[profile]);
  useEffect(()=>{if(profile&&periodId)loadPeriodData();},[profile,periodId,periods,loadPeriodData]);

  async function signIn(e:FormEvent){e.preventDefault();if(!client)return;setBusy(true);setError("");const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});if(error)setError(error.message);else if(data.user){try{await loadProfile(data.user.id);}catch(x){setError(errText(x));}}setBusy(false);}
  async function resetPassword(){if(!client)return;if(!email.trim()){setError("Enter your email address first.");return;}setBusy(true);setError("");const {error}=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:`${location.origin}/auth/activate`});if(error)setError(error.message);else setNotice("If an account exists for that address, a password-reset email has been sent.");setBusy(false);}
  async function saveNewPassword(e:FormEvent){e.preventDefault();if(!client||!session)return;if(newPassword.length<10){setError("Choose a password with at least 10 characters.");return;}if(newPassword!==confirmPassword){setError("The passwords do not match.");return;}setBusy(true);setError("");const {error}=await client.auth.updateUser({password:newPassword});if(error){setError(error.message);setBusy(false);return;}window.history.replaceState({},"", "/");setActivationMode(false);setNewPassword("");setConfirmPassword("");setNotice("Your password has been set. Welcome to the Shekinah Employee Timecards portal.");try{await loadProfile(session.user.id);}catch(x){setError(errText(x));}setBusy(false);}
  async function signOut(){if(!client)return;setBusy(true);const {error}=await client.auth.signOut();if(error)setError(error.message);setBusy(false);}

  const period=periods.find(p=>p.id===periodId)||null;
  const mySummary=useMemo(()=>profile&&period?summarize(punches,adjustments,profile.id,period.start_date,period.end_date):null,[profile,period,punches,adjustments]);
  const latestStatusByEmployee=useMemo(()=>{const map=new Map<string,{punch_type:"clock_in"|"clock_out";punched_at:string}>();latestByEmployee.forEach((p,id)=>map.set(id,{punch_type:p.punch_type,punched_at:p.punched_at}));adjustments.forEach(a=>{if(!a.adjusted_punch_time||a.adjustment_type==="hours_adjustment")return;const existing=map.get(a.employee_id);if(!existing||a.adjusted_punch_time>existing.punched_at)map.set(a.employee_id,{punch_type:a.adjustment_type==="missed_clock_in"?"clock_in":"clock_out",punched_at:a.adjusted_punch_time});});return map;},[latestByEmployee,adjustments]);
  const isClockedIn=profile?latestStatusByEmployee.get(profile.id)?.punch_type==="clock_in":false;

  async function punch(type:"clock_in"|"clock_out"){
    if(!client||!session||!profile)return;setBusy(true);setError("");setNotice("");
    const {error}=await client.from("time_punches").insert({employee_id:profile.id,punch_type:type,punched_at:new Date().toISOString(),created_by:session.user.id});
    if(error)setError(error.message);else{setNotice(type==="clock_in"?"You are clocked in. Have a productive day!":"You are clocked out. Your time has been recorded.");await loadPeriodData();}
    setBusy(false);
  }

  async function seedPeriods(){
    if(!client)return;setBusy(true);setError("");
    const today=localDate(new Date());const rows=PERIODS_2627.map(([start_date,end_date],i)=>({name:`Pay period ending ${fmtDate(end_date)}`,start_date,end_date,payroll_date:PAY_DATES[i],status:end_date<today?"closed":"open"}));
    const {error}=await client.from("pay_periods").upsert(rows,{onConflict:"start_date,end_date",ignoreDuplicates:true});
    if(error)setError(error.message);else{setNotice("FY 2026–27 pay periods have been added. Existing periods were left unchanged.");await loadPeriods();}
    setBusy(false);
  }

  async function saveAdjustment(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!client||!session)return;const fd=new FormData(e.currentTarget);const kind=String(fd.get("adjustment_type"));
    const workDate=String(fd.get("work_date")),punchTime=String(fd.get("punch_time")),hoursValue=String(fd.get("hours_delta"));
    if(kind==="hours_adjustment"&&!hoursValue.trim()){setError("Enter the number of hours to add or subtract.");return;}
    if(kind!=="hours_adjustment"&&!punchTime){setError("Enter the corrected punch time.");return;}
    const row={employee_id:String(fd.get("employee_id")),work_date:workDate,adjustment_type:kind,adjusted_punch_time:kind==="hours_adjustment"?null:new Date(`${workDate}T${punchTime}`).toISOString(),hours_delta:kind==="hours_adjustment"?Number(hoursValue):null,reason:String(fd.get("reason")).trim(),created_by:session.user.id};
    setBusy(true);setError("");const {error}=await client.from("time_adjustments").insert(row);if(error)setError(error.message);else{setNotice("Time adjustment saved.");setShowAdjust(false);await loadPeriodData();}setBusy(false);
  }

  async function savePunchEdit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!client||!session||!showEditPunch)return;const fd=new FormData(e.currentTarget);const newTime=new Date(`${String(fd.get("work_date"))}T${String(fd.get("punch_time"))}`).toISOString();
    const {error}=await client.from("time_punches").update({punched_at:newTime,edited_at:new Date().toISOString(),edited_by:session.user.id,edit_reason:String(fd.get("edit_reason")).trim()}).eq("id",showEditPunch.id);
    if(error)setError(error.message);else{setNotice("Punch corrected and edit reason recorded.");setShowEditPunch(null);await loadPeriodData();}
  }

  async function createEmployee(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!session)return;const fd=new FormData(e.currentTarget);
    const payload={first_name:String(fd.get("first_name")).trim(),last_name:String(fd.get("last_name")).trim(),email:String(fd.get("email")).trim().toLowerCase(),employee_number:String(fd.get("employee_number")).trim()||null,annual_salary:Number(fd.get("annual_salary")),fte:Number(fd.get("fte"))};
    if(!payload.first_name||!payload.last_name||!payload.email){setError("Enter the employee's name and email address.");return;}
    if(!Number.isFinite(payload.annual_salary)||payload.annual_salary<0||!Number.isFinite(payload.fte)||payload.fte<=0||payload.fte>1){setError("Enter a valid salary and an FTE between 0 and 1.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/.netlify/functions/invite-employee",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(payload)});
      const result=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
      if(!response.ok)throw new Error(result.error||`Invitation failed (${response.status}).`);
      setNotice(`Employee profile created and invitation sent to ${payload.email}.`);setShowCreateEmployee(false);
      const {data:profileRows}=await client!.from("profiles").select("id,first_name,last_name,email,role,employee_number,annual_salary,fte,active").order("last_name");
      if(profileRows)setEmployees(profileRows as Profile[]);
      await loadPeriodData();
    }catch(e){setError(errText(e));}finally{setBusy(false);}
  }

  async function saveProfileEdit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!client||!showEditProfile)return;const fd=new FormData(e.currentTarget);
    const update={first_name:String(fd.get("first_name")).trim(),last_name:String(fd.get("last_name")).trim(),employee_number:String(fd.get("employee_number")).trim()||null,annual_salary:Number(fd.get("annual_salary")),fte:Number(fd.get("fte")),role:String(fd.get("role")),active:fd.get("active")==="on"};
    const {error}=await client.from("profiles").update(update).eq("id",showEditProfile.id);
    if(error)setError(error.message);else{setNotice("Employee profile updated.");setShowEditProfile(null);await loadPeriodData();if(showEditProfile.id===profile?.id)await loadProfile(showEditProfile.id);}
  }

  const adminSummaries=useMemo(()=>employees.map(emp=>({employee:emp,summary:period?summarize(punches,adjustments,emp.id,period.start_date,period.end_date):null})),[employees,punches,adjustments,period]);
  const latestPunches=latestStatusByEmployee;
  const currentlyIn=useMemo(()=>adminSummaries.filter(x=>x.employee.active&&latestPunches.get(x.employee.id)?.punch_type==="clock_in"),[adminSummaries,latestPunches]);

  function exportCsv(){
    if(!period)return;
    const rows=[["Employee","Employee Number","Pay Period","Start Date","End Date","Payroll Date","Total Hours","Regular Hours","Overtime Hours","Annual Salary","FTE","Hourly Rate","Regular Salary","Overtime Pay","Estimated Gross"]];
    adminSummaries.forEach(({employee,summary})=>{if(!summary)return;const rate=Number(employee.annual_salary)/(2080*Number(employee.fte||1));const regularPay=Number(employee.annual_salary)/24;const otPay=summary.overtime*rate*1.5;rows.push([fullName(employee),employee.employee_number||"",period.name,period.start_date,period.end_date,period.payroll_date||"",summary.total.toFixed(2),summary.regular.toFixed(2),summary.overtime.toFixed(2),String(employee.annual_salary),String(employee.fte),rate.toFixed(4),regularPay.toFixed(2),otPay.toFixed(2),(regularPay+otPay).toFixed(2)]);});
    const csv=rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download=`Shekinah-Payroll-${period.start_date}-to-${period.end_date}.csv`;a.click();URL.revokeObjectURL(url);
  }

  if(loading)return <div className="loading"><div className="spinner"/>Loading employee portal…</div>;
  if(!configured)return <Message title="Portal configuration needed">Supabase environment variables are missing. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify, then redeploy.</Message>;
  if(activationMode){
    if(!session)return <Message title="Invitation or password link">This link may have expired or already been used. Return to the sign-in page and request a new invitation or password reset.<a href="/" className="primary compact">Return to sign in</a></Message>;
    return <main className="auth"><section className="brand"><div className="logo"><ShieldCheck/><span>Shekinah<small>CHRISTIAN SCHOOL</small></span></div><div className="brandcopy"><div className="eyebrow">— &nbsp; FACULTY &amp; STAFF</div><h1>Set your<br/><em>password.</em></h1><p>Finish setting up your secure employee account.</p></div><div className="clock-art"><Clock3/></div></section><section className="login"><div className="mobilelogo">SHEKINAH <small>EMPLOYEE PORTAL</small></div><div className="eyebrow dark">EMPLOYEE PORTAL</div><h2>Choose a password.</h2><p className="intro">Create a password to activate your account. Use at least 10 characters.</p><form onSubmit={saveNewPassword}><label>New password</label><div className="field"><input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength={10}/></div><label>Confirm password</label><div className="field"><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required minLength={10}/></div>{error&&<div className="error">{error}</div>}<button className="primary" disabled={busy}>{busy?"Saving…":"Set password"}<ArrowRight/></button></form></section></main>;
  }
  if(!session)return <main className="auth"><section className="brand"><div className="logo"><ShieldCheck/><span>Shekinah<small>CHRISTIAN SCHOOL</small></span></div><div className="brandcopy"><div className="eyebrow">— &nbsp; FACULTY &amp; STAFF</div><h1>Employee<br/><em>Timecards.</em></h1><p>The timekeeping portal for Shekinah Christian School staff.</p></div><div className="clock-art"><Clock3/></div></section><section className="login"><div className="mobilelogo">SHEKINAH <small>EMPLOYEE PORTAL</small></div><div className="eyebrow dark">EMPLOYEE PORTAL <span className="live">SECURE SIGN-IN</span></div><h2>Welcome back.</h2><p className="intro">Sign in with your school account to access your employee timecard.</p><form onSubmit={signIn}><label>Email address</label><div className="field"><Mail/><input type="email" autoComplete="username" placeholder="you@school.org" value={email} onChange={e=>setEmail(e.target.value)} required/></div><label>Password</label><div className="field"><span>▣</span><input type={showPassword?"text":"password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" className="eye" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff/>:<Eye/>}</button></div><div className="forgot"><button type="button" onClick={resetPassword} disabled={busy}>Forgot password?</button></div>{error&&<div className="error">{error}</div>}{notice&&<div className="notice">{notice}</div>}<button className="primary" disabled={busy}>{busy?"Signing in…":"Sign in"}<ArrowRight/></button></form><div className="secure"><ShieldCheck/> Secure sign-in powered by Supabase</div></section></main>;
  if(!profile)return <Message title="Employee profile not set up">Your login was accepted, but no employee profile was found. Ask a Shekinah administrator to check your account.<button className="primary" onClick={signOut}>Sign out</button></Message>;
  if(!profile.active)return <Message title="Account not active">Please contact the school office. Your portal access is disabled.<button className="primary" onClick={signOut}>Sign out</button></Message>;

  return <main className="portal"><header><div className="logo darklogo"><ShieldCheck/><span>Shekinah<small>EMPLOYEE TIMECARDS</small></span></div><div className="actions"><span>{profile.role==="admin"?"Administrator":"Employee"}</span><button onClick={signOut} disabled={busy}><LogOut/> Sign out</button></div></header>
    <section className="welcome"><div className="eyebrow">FACULTY &amp; STAFF</div><h1>{profile.role==="admin"?"Timecard administration.":`Welcome, ${profile.first_name}.`}</h1><p>{profile.role==="admin"?"Review employee time, correct punches, and prepare payroll exports.":"Record your work time and review your hours for the selected pay period."}</p></section>
    <div className="pagecontent">{error&&<div className="error banner">{error}</div>}{notice&&<div className="notice banner"><CheckCircle2/>{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss"><X/></button></div>}
      <div className="periodbar"><label><CalendarDays/> Pay period<select value={periodId} onChange={e=>setPeriodId(e.target.value)}><option value="">Select a pay period</option>{periods.map(p=><option key={p.id} value={p.id}>{p.name} · {fmtDate(p.start_date)} – {fmtDate(p.end_date)} ({p.status})</option>)}</select></label><button className="secondary" onClick={()=>loadPeriodData()} disabled={refreshing||!periodId}><RefreshCw className={refreshing?"spin":""}/> Refresh</button></div>
      {!period&&<div className="empty"><CalendarDays/><h2>No pay periods have been created yet.</h2><p>{profile.role==="admin"?"Add the FY 2026–27 pay periods from the schedule in your Excel workbook.":"Please ask an administrator to set up the current pay period."}</p>{profile.role==="admin"&&<button className="primary compact" onClick={seedPeriods} disabled={busy}><Plus/> Add FY 2026–27 pay periods</button>}</div>}
      {period&&profile.role==="employee"&&mySummary&&<EmployeeView profile={profile} period={period} summary={mySummary} busy={busy} clockedIn={isClockedIn} allowPunch={period.status==="open"&&localDate(new Date())>=period.start_date&&localDate(new Date())<=period.end_date} onPunch={punch}/>}
      {profile.role==="admin"&&<AdminView period={period} employees={employees} summaries={adminSummaries} currentlyIn={currentlyIn} latestPunches={latestPunches} punches={punches} adjustments={adjustments} onExport={exportCsv} onAdjust={()=>setShowAdjust(true)} onEditPunch={setShowEditPunch} onEditProfile={setShowEditProfile} onCreateEmployee={()=>setShowCreateEmployee(true)} onSeed={seedPeriods} busy={busy}/>}
    </div>
    <footer>Shekinah Christian School <span>Employee Timecards · Secure staff portal</span></footer>
    {showCreateEmployee&&<Modal title="Add employee and send invitation" onClose={()=>setShowCreateEmployee(false)}><form className="modalform" onSubmit={createEmployee}><div className="twofields"><label>First name<input name="first_name" required autoComplete="given-name"/></label><label>Last name<input name="last_name" required autoComplete="family-name"/></label></div><label>School email address<input name="email" type="email" required autoComplete="email" placeholder="employee@shekinahchristian.org"/></label><label>Employee number<input name="employee_number"/></label><div className="twofields"><label>Annual salary<input name="annual_salary" type="number" step="0.01" min="0" defaultValue="0" required/></label><label>FTE<input name="fte" type="number" step="0.001" min="0.001" max="1" defaultValue="1" required/></label></div><p className="muted">The employee will receive a secure invitation link to set their own password. New accounts are created with the Employee role.</p><div className="modalactions"><button type="button" className="secondary" onClick={()=>setShowCreateEmployee(false)}>Cancel</button><button className="primary compact" disabled={busy}><Mail/> {busy?"Sending…":"Create & send invitation"}</button></div></form></Modal>}
    {showAdjust&&<Modal title="Add a time adjustment" onClose={()=>setShowAdjust(false)}><form className="modalform" onSubmit={saveAdjustment}><label>Employee<select name="employee_id" required>{employees.filter(e=>e.active).map(e=><option key={e.id} value={e.id}>{fullName(e)}</option>)}</select></label><label>Work date<input name="work_date" type="date" min={period?.start_date} max={period?.end_date} defaultValue={period?.start_date} required/></label><label>Adjustment type<select name="adjustment_type"><option value="missed_clock_in">Missed clock-in</option><option value="missed_clock_out">Missed clock-out</option><option value="hours_adjustment">Add/subtract hours</option></select></label><label>Time (for missed punch)<input name="punch_time" type="time" defaultValue="08:00"/></label><label>Hours delta (for hours adjustment)<input name="hours_delta" type="number" step="0.01" placeholder="e.g. 1.50 or -0.50"/></label><label>Reason<textarea name="reason" required placeholder="Explain why this adjustment is needed."/></label><div className="modalactions"><button type="button" className="secondary" onClick={()=>setShowAdjust(false)}>Cancel</button><button className="primary compact" disabled={busy}>Save adjustment</button></div></form></Modal>}
    {showEditPunch&&<Modal title="Correct a time punch" onClose={()=>setShowEditPunch(null)}><form className="modalform" onSubmit={savePunchEdit}><p className="muted">{showEditPunch.punch_type==="clock_in"?"Clock-in":"Clock-out"} · {fmtTime(showEditPunch.punched_at)}</p><label>Correct date<input name="work_date" type="date" defaultValue={localDate(new Date(showEditPunch.punched_at))} required/></label><label>Correct time<input name="punch_time" type="time" defaultValue={`${String(new Date(showEditPunch.punched_at).getHours()).padStart(2,"0")}:${String(new Date(showEditPunch.punched_at).getMinutes()).padStart(2,"0")}`} required/></label><label>Reason for edit<textarea name="edit_reason" required placeholder="Required audit explanation."/></label><div className="modalactions"><button type="button" className="secondary" onClick={()=>setShowEditPunch(null)}>Cancel</button><button className="primary compact">Save correction</button></div></form></Modal>}
    {showEditProfile&&<Modal title={`Edit ${fullName(showEditProfile)}`} onClose={()=>setShowEditProfile(null)}><form className="modalform" onSubmit={saveProfileEdit}><div className="twofields"><label>First name<input name="first_name" defaultValue={showEditProfile.first_name} required/></label><label>Last name<input name="last_name" defaultValue={showEditProfile.last_name} required/></label></div><label>Employee number<input name="employee_number" defaultValue={showEditProfile.employee_number||""}/></label><div className="twofields"><label>Annual salary<input name="annual_salary" type="number" step="0.01" min="0" defaultValue={showEditProfile.annual_salary} required/></label><label>FTE<input name="fte" type="number" step="0.001" min="0.001" max="1" defaultValue={showEditProfile.fte} required/></label></div><label>Role<select name="role" defaultValue={showEditProfile.role}><option value="employee">Employee</option><option value="admin">Administrator</option></select></label><label className="checklabel"><input name="active" type="checkbox" defaultChecked={showEditProfile.active}/> Account active</label><div className="modalactions"><button type="button" className="secondary" onClick={()=>setShowEditProfile(null)}>Cancel</button><button className="primary compact">Save employee</button></div></form></Modal>}
  </main>;
}

function EmployeeView({profile,period,summary,busy,clockedIn,allowPunch,onPunch}:{profile:Profile;period:PayPeriod;summary:Summary;busy:boolean;clockedIn:boolean;allowPunch:boolean;onPunch:(p:"clock_in"|"clock_out")=>void}){
  const rate=Number(profile.annual_salary)/(2080*Number(profile.fte||1)),regularPay=Number(profile.annual_salary)/24,otPay=summary.overtime*rate*1.5;
  return <>
    <div className="clockcard"><div className="clockstatus"><div className={`statusdot ${clockedIn?"on":"off"}`}/><div><b>{clockedIn?"You are currently clocked in":"You are currently clocked out"}</b><small>{clockedIn?"Your active shift is in progress.":"When you begin work, clock in below."}</small></div></div><div className="clockbuttons"><button className="clockin" disabled={busy||clockedIn||!allowPunch} onClick={()=>onPunch("clock_in")}><Timer/> Clock in</button><button className="clockout" disabled={busy||!clockedIn||!allowPunch} onClick={()=>onPunch("clock_out")}><ArrowDownToLine/> Clock out</button></div>{!allowPunch&&<small className="muted">This pay period is {period.status}; employee punches are disabled.</small>}</div>
    <div className="metricgrid"><Metric label="Total hours" value={fmtHours(summary.total)} icon={<Clock3/>}/><Metric label="Regular hours" value={fmtHours(summary.regular)} icon={<CalendarDays/>}/><Metric label="Overtime hours" value={fmtHours(summary.overtime)} icon={<Timer/>}/><Metric label="Estimated overtime pay" value={money(otPay)} icon={<FileClock/>}/></div>
    <section className="panel"><div className="panelhead"><div><div className="eyebrow dark">YOUR TIME</div><h2>Daily timecard</h2><p>{fmtDate(period.start_date)} – {fmtDate(period.end_date)}</p></div><span className={`pill ${period.status}`}>{period.status}</span></div><div className="daylist">{summary.days.filter(d=>d.events.length||d.hours!==0||d.issue).map(day=><div className="dayrow" key={day.date}><div className="daydate"><b>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined,{weekday:"short"})}</b><small>{fmtDate(day.date)}</small></div><div className="dayevents">{day.events.map(ev=><span key={ev.id} className={`event ${ev.punch_type}`}>{ev.punch_type==="clock_in"?"In":"Out"} {fmtTime(ev.punched_at)}{ev.source!=="employee"&&<em>Adjusted</em>}</span>)}{!day.events.length&&<span className="muted">Hours adjustment only</span>}{day.issue&&<small className="warning">{day.issue}</small>}</div><strong>{fmtHours(day.hours)}</strong></div>)}{!summary.days.some(d=>d.events.length||d.hours!==0||d.issue)&&<div className="empty small">No punches recorded for this pay period.</div>}</div></section>
    <section className="panel"><div className="panelhead"><div><div className="eyebrow dark">WEEKLY OVERTIME</div><h2>Sunday–Saturday totals</h2></div></div><div className="weekgrid">{summary.weeks.map(w=><div className="weekbox" key={w.start}><b>Week of {fmtDate(w.start)}</b><span>{fmtHours(w.hours)}</span><small>{fmtHours(w.overtime)} overtime</small></div>)}</div></section>
    <section className="paynote"><div><b>Pay calculation reference</b><p>Your fixed semimonthly salary is {money(regularPay)}. The spreadsheet calculates overtime at 1.5× the hourly rate (annual salary ÷ 2,080 ÷ FTE). Estimated overtime for this period is {money(otPay)}.</p><small>Estimates only; payroll is finalized by the school.</small></div><div className="paytotal"><small>Salary + estimated OT</small><strong>{money(regularPay+otPay)}</strong></div></section>
  </>;
}

function AdminView({period,employees,summaries,currentlyIn,latestPunches,punches,adjustments,onExport,onAdjust,onEditPunch,onEditProfile,onCreateEmployee,onSeed,busy}:{period:PayPeriod|null;employees:Profile[];summaries:{employee:Profile;summary:Summary|null}[];currentlyIn:{employee:Profile;summary:Summary|null}[];latestPunches:Map<string,{punch_type:"clock_in"|"clock_out";punched_at:string}>;punches:Punch[];adjustments:Adjustment[];onExport:()=>void;onAdjust:()=>void;onEditPunch:(p:Punch)=>void;onEditProfile:(p:Profile)=>void;onCreateEmployee:()=>void;onSeed:()=>void;busy:boolean}){
  const totalHours=summaries.reduce((s,x)=>s+(x.summary?.total||0),0),totalOt=summaries.reduce((s,x)=>s+(x.summary?.overtime||0),0);
  return <>
    <div className="admin-toolbar"><button className="primary compact" onClick={onCreateEmployee}><UserPlus/> Add employee</button></div>
    <div className="metricgrid adminmetrics"><Metric label="Active employees" value={String(employees.filter(e=>e.active).length)} icon={<Users/>}/><Metric label="Currently clocked in" value={String(currentlyIn.length)} icon={<Timer/>}/><Metric label="Hours this pay period" value={fmtHours(totalHours)} icon={<Clock3/>}/><Metric label="Overtime hours" value={fmtHours(totalOt)} icon={<FileClock/>}/></div>
    <section className="panel"><div className="panelhead wraphead"><div><div className="eyebrow dark">LIVE ATTENDANCE</div><h2>Currently clocked in</h2><p>Based on each employee’s most recent punch.</p></div><button className="secondary" onClick={onAdjust}><Plus/> Add time adjustment</button></div>{currentlyIn.length?<div className="livepeople">{currentlyIn.map(({employee})=><div key={employee.id}><span className="statusdot on"/><div><b>{fullName(employee)}</b><small>Clocked in · {fmtTime(latestPunches.get(employee.id)!.punched_at)}</small></div></div>)}</div>:<div className="empty small">No employees are currently clocked in.</div>}</section>
    <section className="panel"><div className="panelhead wraphead"><div><div className="eyebrow dark">PAYROLL OVERVIEW</div><h2>Employee hours</h2><p>{period?`${period.name} · ${fmtDate(period.start_date)} – ${fmtDate(period.end_date)}`:"Create pay periods to review employee hours."}</p></div>{period&&<button className="primary compact" onClick={onExport}><Download/> Export payroll CSV</button>}</div>{period?<div className="tablewrap"><table><thead><tr><th>Employee</th><th>Total hours</th><th>Regular</th><th>Overtime</th><th>Est. OT pay</th><th>Profile</th></tr></thead><tbody>{summaries.map(({employee,summary})=>{const otPay=(summary?.overtime||0)*(Number(employee.annual_salary)/(2080*Number(employee.fte||1)))*1.5;return <tr key={employee.id}><td><b>{fullName(employee)}</b><small>{employee.employee_number||employee.email}</small></td><td>{fmtHours(summary?.total||0)}</td><td>{fmtHours(summary?.regular||0)}</td><td>{fmtHours(summary?.overtime||0)}</td><td>{money(otPay)}</td><td><button className="iconbutton" onClick={()=>onEditProfile(employee)} title="Edit employee profile"><Pencil/></button></td></tr>;})}</tbody></table></div>:<div className="tablewrap"><table><thead><tr><th>Employee</th><th>Email</th><th>Employee number</th><th>Status</th><th>Profile</th></tr></thead><tbody>{employees.map(employee=><tr key={employee.id}><td><b>{fullName(employee)}</b></td><td>{employee.email}</td><td>{employee.employee_number||"—"}</td><td>{employee.active?"Active":"Inactive"}</td><td><button className="iconbutton" onClick={()=>onEditProfile(employee)} title="Edit employee profile"><Pencil/></button></td></tr>)}</tbody></table>{!employees.length&&<div className="empty small">No employee profiles yet. Use Add employee to create the first account.</div>}</div>}</section>
    <section className="panel"><div className="panelhead"><div><div className="eyebrow dark">PUNCH AUDIT</div><h2>Time punches</h2><p>Administrator corrections are recorded with an edit reason.</p></div></div><div className="tablewrap"><table><thead><tr><th>Employee</th><th>Type</th><th>Date / time</th><th>Source</th><th>Correction</th><th></th></tr></thead><tbody>{[...punches].sort((a,b)=>b.punched_at.localeCompare(a.punched_at)).map(p=>{const emp=employees.find(e=>e.id===p.employee_id);return <tr key={p.id}><td>{emp?fullName(emp):"Employee"}</td><td><span className={`event ${p.punch_type}`}>{p.punch_type==="clock_in"?"Clock in":"Clock out"}</span></td><td>{fmtDate(localDate(new Date(p.punched_at)))} · {fmtTime(p.punched_at)}</td><td>{p.source||"employee"}</td><td>{p.edit_reason||"—"}</td><td><button className="iconbutton" onClick={()=>onEditPunch(p)} title="Correct punch"><Pencil/></button></td></tr>;})}</tbody></table>{!punches.length&&<div className="empty small">No punches recorded in this pay period.</div>}</div></section>
    <section className="panel"><div className="panelhead"><div><div className="eyebrow dark">ADJUSTMENT HISTORY</div><h2>Manual adjustments</h2></div></div><div className="tablewrap"><table><thead><tr><th>Employee</th><th>Work date</th><th>Type</th><th>Value</th><th>Reason</th></tr></thead><tbody>{adjustments.map(a=><tr key={a.id}><td>{fullName(employees.find(e=>e.id===a.employee_id)||({first_name:"Unknown",last_name:"employee"} as Profile))}</td><td>{fmtDate(a.work_date)}</td><td>{a.adjustment_type.replaceAll("_"," ")}</td><td>{a.adjusted_punch_time?fmtTime(a.adjusted_punch_time):`${Number(a.hours_delta||0).toFixed(2)} hours`}</td><td>{a.reason}</td></tr>)}</tbody></table>{!adjustments.length&&<div className="empty small">No manual adjustments for this pay period.</div>}</div></section>
    <div className="adminfoot"><span>{period?<>Pay period status: <b>{period.status}</b></>:"No pay period selected"}</span><button className="secondary" onClick={onSeed} disabled={busy}><CalendarDays/> Add FY 2026–27 pay periods (skip existing)</button></div>
  </>;
}
function Metric({label,value,icon}:{label:string;value:string;icon:ReactNode}){return <article className="metric"><div className="metricicon">{icon}</div><div><small>{label}</small><strong>{value}</strong></div></article>;}
function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){return <div className="modalback" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal" role="dialog" aria-modal="true" aria-label={title}><div className="modalhead"><h2>{title}</h2><button className="iconbutton" onClick={onClose}><X/></button></div>{children}</section></div>;}
function Message({title,children}:{title:string;children:ReactNode}){return <main className="message"><div><ShieldCheck/><h2>{title}</h2><p>{children}</p></div></main>;}
