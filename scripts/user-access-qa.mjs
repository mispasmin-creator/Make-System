import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const output = mkdtempSync(join(tmpdir(), 'make-all-access-qa-'));
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-sandbox',
  '--remote-debugging-port=0', `--user-data-dir=${join(output, 'profile')}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
try {
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 20000);
    browser.on('error', reject);
    browser.stderr.on('data', chunk => {
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const runtimeErrors = [];
  const pending = new Map();
  socket.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') runtimeErrors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
    const listener = pending.get(data.id);
    if (!listener) return;
    pending.delete(data.id);
    if (data.error) listener.reject(new Error(JSON.stringify(data.error)));
    else listener.resolve(data.result);
  };
  function send(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function until(expression) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (runtimeErrors.length) throw new Error(runtimeErrors.join('\n'));
      if (await evaluate(`Boolean(${expression})`)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out: ${expression}`);
  }
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    const key='make_system_session_v2';
    const permissions=Object.fromEntries(['requests','assign','create','introduce','mis','technical-new','technical-all','repair-new','repair-approval','repair-work'].map(id=>[id,{view:true,update:true}]));
    const user={username:'satyam',fullName:'Satyam Singh',role:'User',status:'Active',token:'qa-only',systemAccess:{technical:true,make:true,repair:true},permissions};
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(user));
    localStorage.setItem('make_system_cache_owner',JSON.parse(localStorage.getItem(key)).username);
    const date='2026-12-21T06:00:00Z';
    const people=[['OWN','Satyam Singh','Other Developer'],['ASSIGNED','Other Requester','Satyam Singh'],['PRIVATE-OTHER','Nitin Verma','Other Developer']];
    window.qaRequests=['Assign System','Create System','Introduce System','Update MIS System','Closed'].flatMap((stage,n)=>people.map(([tag,requester,assignedDeveloper],i)=>({id:'req-'+n+'-'+i,requestNo:'SM-'+n+'-'+i,systemName:tag+' '+stage,businessPurpose:tag,companyName:'PMMPL',requester,createdBy:requester,assignedDeveloper,currentStage:stage,currentStatus:stage,workflowVersion:2,workStatus:n>1?'Completed':'In Progress',progressPercent:n>1?100:25,introduction:{isCompleted:n>0},systemIntroduction:{isCompleted:n>2},misUpdate:{isCompleted:n>3},actualCreateDate:n>1?date:'',actualMisDate:n>3?date:'',createdAt:date,developmentHistory:[],testingHistory:[],activityLog:[],attachments:[]})));
    window.qaIssues=[0,1,2].flatMap(n=>people.map(([tag,requester,developer],i)=>({id:'RS-'+n+'-'+i,serial:'RS-'+n+'-'+i,requester,company:'PMMPL',description:tag+' Repair '+n,createdAt:date,version:1,approval:{actual:n>0?date:'',planned:date},assessment:{repairRequired:'Yes',assignedDeveloper:developer,whereToSolve:'Workshop'},repair:{actual:n>1?date:'',planned:date,status:n>1?'Resolved':'Pending Repair'},management:{},activity:[],attachments:[]})));
    window.qaTickets=people.map(([tag,requester,assignedTo],i)=>({ticketNo:'TH-'+i,requester,assignedTo,problem:tag+' Technical',company:'PMMPL',status:'Resolved',actualDate:date,createdAt:date}));
    localStorage.setItem('make_system_requests_v1',JSON.stringify(window.qaRequests));
    localStorage.setItem('make_system_repair_live_cache_v1',JSON.stringify(window.qaIssues));
    localStorage.setItem('make_system_technical_help_v1',JSON.stringify(window.qaTickets));
    window.qaReads=0;
    const originalFetch=window.fetch.bind(window);
    window.fetch=(url,options)=>{
      if(!String(url).includes('script.google.com'))return originalFetch(url,options);
      window.qaReads++;
      return Promise.resolve({ok:true,json:async()=>({requests:window.qaRequests,issues:window.qaIssues,tickets:window.qaTickets,hasChanges:true,version:'qa',companies:['PMMPL'],developers:['Other Developer','Satyam Singh'],user:JSON.parse(localStorage.getItem(key))})});
    };
  ` });
  const base=process.argv[2]||'http://127.0.0.1:5174/';
  await cdp('Page.navigate',{url:base});
  await until('document.querySelector("main h1") && window.qaReads > 0');
  async function navigate(label) {
    await evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.textContent.trim().startsWith(${JSON.stringify(label)})).click()`);
    await until('!!document.querySelector("main table tbody tr")');
  }
  async function verifyPrivate(allowed) {
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("PRIVATE-OTHER")'),allowed);
  }
  for(const role of ['User','EA','DME','Admin']) {
    if(role!=='User') {
      await evaluate(`(()=>{const u=JSON.parse(localStorage.getItem('make_system_session_v2'));u.role=${JSON.stringify(role)};localStorage.setItem('make_system_session_v2',JSON.stringify(u));})()`);
      await cdp('Page.reload');
      await until('document.querySelector("main h1")?.textContent === "System Requests" && window.qaReads > 0');
    }
    for(const label of ['System Requests','Assign System','Create System','Introduce System','Update in MIS System','New Issue Request','Approval For Repair','Resolve Problem']) {
      await navigate(label);
      await verifyPrivate(role==='Admin');
      const text=await evaluate('document.querySelector("main").textContent');
      assert(text.includes('OWN'),role+' missing own records on '+label);
      assert(text.includes('ASSIGNED'),role+' missing assigned records on '+label);
    }
    console.log('PASS: '+role+' Make requests, Assign, Create, Introduce, MIS, Repair history, Approval and Resolve pages contain only allowed tasks.');
    await evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.textContent.trim().startsWith('Dashboard')).click()`);
    await until('document.querySelector("main h1")?.textContent.includes("Executive Dashboard")');
    for(const tab of ['Make System','Technical Help','Repair System']) {
      await evaluate(`Array.from(document.querySelectorAll('main button')).find(b=>b.querySelector('span')?.textContent===${JSON.stringify(tab)}).click()`);
      await until('!!document.querySelector("main table tbody tr")');
      await verifyPrivate(role==='Admin');
    }
    console.log('PASS: '+role+' Dashboard data and reports stay scoped across all three system tabs.');
  }
  assert.equal(runtimeErrors.length,0);
} finally {
  if(socket?.readyState===WebSocket.OPEN)socket.close();
  browser.kill();
}
