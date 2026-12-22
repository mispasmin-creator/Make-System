import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const output = mkdtempSync(join(tmpdir(), 'make-ticket-access-qa-'));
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
    const user={username:'satyamsingh',fullName:'Satyam Singh',role:'User',status:'Active',token:'qa-only',systemAccess:{technical:true,make:false,repair:false},permissions:{'technical-new':{view:true,update:true},'technical-all':{view:true,update:false}}};
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(user));
    localStorage.setItem('make_system_cache_owner',JSON.parse(localStorage.getItem(key)).username);
    window.qaTickets=[
      {ticketNo:'TH-221',requester:'Satyam Singh'},
      {ticketNo:'TH-188',requester:'Store Ex. Bhanu Verma',raisedBy:'Satyam Singh'},
      {ticketNo:'TH-183',requester:'Nitin Verma',raisedByUsername:'satyamsingh'},
      {ticketNo:'TH-175',requester:'Store Ex. Mahendra Sinha'},
      {ticketNo:'TH-160',requester:'Satyam Singh',raisedByUsername:'satyamsingh'},
      {ticketNo:'TH-150',requester:'Satyam Singh',onBehalfOf:'Nitin Verma',raisedByUsername:'satyamsingh'}
    ].map(t=>({...t,status:'Resolved',actualDate:'2026-12-22T06:00:00Z',createdAt:'2026-12-21T06:00:00Z',company:'PMMPL',problem:'Test problem',application:'Test application'}));
    localStorage.setItem('make_system_technical_help_v1',JSON.stringify(window.qaTickets));
    window.qaTicketReads=0;
    const originalFetch=window.fetch.bind(window);
    window.fetch=(url,options)=>{
      if(!String(url).includes('script.google.com')) return originalFetch(url,options);
      const payload=options?.body?JSON.parse(options.body):{action:new URL(url).searchParams.get('action')};
      if(payload.action==='getTechnicalTickets') window.qaTicketReads++;
      return Promise.resolve({ok:true,json:async()=>({tickets:window.qaTickets,version:'qa',companies:['PMMPL'],developers:[],user:JSON.parse(localStorage.getItem(key))})});
    };
  ` });
  await cdp('Page.navigate', { url: process.argv[2] || 'http://127.0.0.1:5174/' });
  await until('document.querySelector("main table tbody tr") && window.qaTicketReads > 0');
  const requesterCells = 'Array.from(document.querySelectorAll("main table tbody tr")).map(r=>r.children[1]?.textContent.trim()).filter(Boolean)';
  assert.deepEqual(await evaluate(requesterCells), ['Satyam Singh','Satyam Singh']);
  assert.equal(await evaluate(`!!document.querySelector('main select[aria-label="Filter by Requester"]')`), false);
  const exportTitle = await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent.includes("Export CSV")).title');
  assert.equal(exportTitle, 'Export 2 filtered records to CSV');
  for(const name of ['Nitin Verma','Store Ex. Bhanu Verma','Store Ex. Mahendra Sinha']) {
    assert.equal(await evaluate('document.querySelector("main").textContent.includes('+JSON.stringify(name)+')'), false);
  }
  console.log('PASS: Satyam resolved history and CSV contain only his 2 tickets; other requesters and All Requesters dropdown are absent despite mixed cache/API data.');
  await evaluate('Array.from(document.querySelectorAll("aside button")).find(b=>b.textContent.trim()==="All Technical Tickets").click()');
  await until('document.querySelector("main h1")?.textContent === "All Technical Tickets"');
  await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent.includes("Complete (")).click()');
  await until('document.querySelector("main table tbody tr button")');
  assert.deepEqual(await evaluate(requesterCells), ['Satyam Singh','Satyam Singh']);
  assert.equal(await evaluate(`!!document.querySelector('main select[aria-label="Filter by Requester"]')`), false);
  console.log('PASS: All Technical Tickets uses the same requester restriction.');
  await evaluate(`localStorage.setItem('make_system_session_v2',JSON.stringify({username:'admin',fullName:'Admin',role:'Admin',status:'Active',token:'qa-admin'}))`);
  await cdp('Page.reload');
  await until('document.querySelector("aside") && document.body.textContent.includes("Admin")');
  await evaluate('Array.from(document.querySelectorAll("aside button")).find(b=>b.textContent.trim()==="Raise Technical Help").click()');
  await until('document.querySelector("main h1")?.textContent === "Raise Technical Help Ticket" && document.querySelector("main table tbody tr button")');
  assert.equal((await evaluate(requesterCells)).length, 6);
  assert.equal(await evaluate(`!!document.querySelector('main select[aria-label="Filter by Requester"]')`), true);
  assert((await evaluate(`document.querySelector('main select[aria-label="Filter by Requester"]').textContent`)).includes('Nitin Verma'));
  console.log('PASS: Admin retains all tickets and the requester filter.');
  assert.equal(runtimeErrors.length,0);
  const screenshot=await cdp('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(output,'technical-admin.png'),Buffer.from(screenshot.data,'base64'));
} finally {
  if(socket?.readyState===WebSocket.OPEN)socket.close();
  browser.kill();
}
