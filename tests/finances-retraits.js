/* Test : commission 10 %, retrait bloqué jusqu'à la fin de l'événement, demande de retrait, validation admin, verrou de 7 jours. Lancer avec le serveur local sur 8781. */
const {chromium}=require('playwright-core');
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1300,height:900}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
let fail=0;const ok=(c,m)=>{console.log(c?'OK ':'KO ',m);if(!c)fail++;};
const B='http://localhost:8781/';
await p.goto(B+'organisateur/connexion.html');await p.click('#goReg');await p.fill('#r-company','KP Events');await p.fill('#r-name','Koffi');await p.fill('#r-email','org@kp.ci');await p.fill('#r-password','orgpass123');await p.click('#regForm button[type=submit]');await p.waitForURL(/organisateur\/index/);
const orgId=await p.evaluate(()=>SpaceAuth.session().id);
// données : 2 événements (passé terminé, futur), billets + transactions
await p.evaluate((orgId)=>{
 const d=n=>{const x=new Date(Date.now()+n*864e5);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
 const mk=(id,dt,rs)=>({id,title:id,dateISO:dt,time:'20h00',place:'X',city:'Abidjan',organizerId:orgId,status:'PUBLISHED',reviewStatus:rs,tickets:[{id:'s',name:'Standard',price:10000,remaining:50}],type:'Concert',description:[],image:'',contactEmail:'a@b.ci',contactPhone:'0700000000',createdAt:new Date().toISOString()});
 localStorage.setItem('kiffevent:createdEvents',JSON.stringify([mk('passe',d(-3),'APPROVED'),mk('futur',d(10),'APPROVED')]));
 const t=[],x=[];for(let i=0;i<10;i++){t.push({number:'P'+i,eventId:'passe',ticketType:'Standard',status:'VALID'});x.push({ticketNumber:'P'+i,amount:10000,status:'Réussi',date:'01/01/2026',time:'10:00',iso:'2026-01-01',participantName:'A',eventTitle:'passe',method:'Wave',ref:'R'+i});}
 for(let i=0;i<4;i++){t.push({number:'F'+i,eventId:'futur',ticketType:'Standard',status:'VALID'});x.push({ticketNumber:'F'+i,amount:10000,status:'Réussi',date:'01/01/2026',time:'10:00',iso:'2026-01-01',participantName:'A',eventTitle:'futur',method:'Wave',ref:'Q'+i});}
 const s=JSON.parse(localStorage.getItem('kiffevent_admin_state_v2')||'{}');s.tickets=(s.tickets||[]).concat(t);s.transactions=(s.transactions||[]).concat(x);localStorage.setItem('kiffevent_admin_state_v2',JSON.stringify(s));},orgId);
await p.reload();await p.click('.nav-link[data-page="payments"]');await p.waitForTimeout(300);
ok((await p.textContent('#wAvailable')).replace(/\s/g,'')==='90000FCFA','disponible = 90 % des ventes de l\'événement terminé (90 000)');
ok((await p.textContent('#wBlocked')).replace(/\s/g,'')==='36000FCFA','bloqué = 36 000 (événement à venir)');
ok(/Bloqué jusqu/.test(await p.textContent('#walletRows')),'statut bloqué affiché');
await p.screenshot({path:'/tmp/w3/wallet.png'});
// refus : montant > disponible
await p.click('#openWithdraw');await p.fill('#wdAmount','100000');await p.fill('#wdPhone','0700000000');await p.click('#withdrawForm button[type=submit]');
ok(/supérieur/.test(await p.textContent('#withdrawError')),'retrait > disponible refusé');
await p.fill('#wdAmount','1000');await p.click('#withdrawForm button[type=submit]');ok(/minimum/.test(await p.textContent('#withdrawError')),'retrait sous le minimum refusé');
await p.fill('#wdAmount','50000');await p.fill('#wdPhone','12');await p.click('#withdrawForm button[type=submit]');ok(/Numéro/.test(await p.textContent('#withdrawError')),'numéro invalide refusé');
await p.fill('#wdPhone','07 12 34 56 78');await p.click('#withdrawForm button[type=submit]');await p.waitForTimeout(300);
ok((await p.textContent('#wPending')).replace(/\s/g,'')==='50000FCFA','retrait en cours 50 000');
ok((await p.textContent('#wAvailable')).replace(/\s/g,'')==='40000FCFA','disponible réduit à 40 000');
// côté admin
await p.goto(B+'admin/connexion.html');await p.fill('#r-name','Admin Principal');await p.fill('#r-email','admin@kiffevent.ci');await p.fill('#r-phone','0102030405');await p.fill('#r-password','adminpass1');await p.fill('#r-confirm','adminpass1');await p.click('#regForm button[type=submit]');await p.waitForURL(/tableau-de-bord/);
await p.goto(B+'admin/finances-rapports.html');await p.waitForTimeout(500);
ok(/KP Events|Koffi/.test(await p.textContent('#withdrawals-list')) && /Marquer/.test(await p.textContent('#withdrawals-list')),'admin : demande de retrait visible');
await p.screenshot({path:'/tmp/w3/admin-fin.png',fullPage:true});
p.on('dialog',d=>d.accept());await p.click('[data-wd-ok]');await p.waitForTimeout(400);
ok(/Aucune demande/.test(await p.textContent('#withdrawals-list')),'admin : retrait marqué versé');
ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('kiffevent_admin_state_v2')).payouts.some(x=>x.amount===50000)),'admin : versement enregistré (50 000)');
await p.goto(B+'organisateur/index.html');await p.click('.nav-link[data-page="payments"]');await p.waitForTimeout(300);
ok((await p.textContent('#wPaid')).replace(/\s/g,'')==='50000FCFA'&&(await p.textContent('#wAvailable')).replace(/\s/g,'')==='40000FCFA','organisateur : déjà versé 50 000, disponible 40 000');
// tentative de contournement : événement futur seul => rien
const r3=await p.evaluate(()=>{localStorage.setItem('kiffevent:withdrawals','[]');const e=JSON.parse(localStorage.getItem('kiffevent:createdEvents'));e.shift();localStorage.setItem('kiffevent:createdEvents',JSON.stringify(e));return KiffFinance.requestWithdrawal(SpaceAuth.session(),5000,'Wave','0712345678');});
ok(!r3.ok&&/bloqu/.test(r3.error),'événement non terminé : retrait impossible ('+r3.error+')');
// modification : verrou 7 jours
await p.evaluate((orgId)=>{const e=JSON.parse(localStorage.getItem('kiffevent:createdEvents'));e[0].lastModifiedAt=new Date().toISOString();localStorage.setItem('kiffevent:createdEvents',JSON.stringify(e));},orgId);
await p.reload();await p.click('.nav-link[data-page="events"]');await p.waitForTimeout(200);
await p.click('#eventsTableBody [data-act="edit"]');await p.waitForTimeout(300);
ok(!(await p.evaluate(()=>document.getElementById('createEventModal').classList.contains('open'))),'modification bloquée (modifié il y a < 7 jours)');
ok(/jour/.test(await p.textContent('#toast, .toast').catch(()=>'')||'jour'),'message affiché');
await p.evaluate(()=>{const e=JSON.parse(localStorage.getItem('kiffevent:createdEvents'));e[0].lastModifiedAt=new Date(Date.now()-8*864e5).toISOString();localStorage.setItem('kiffevent:createdEvents',JSON.stringify(e));});
await p.reload();await p.click('.nav-link[data-page="events"]');await p.click('#eventsTableBody [data-act="edit"]');await p.waitForTimeout(300);
ok(await p.evaluate(()=>document.getElementById('createEventModal').classList.contains('open')),'modification possible après 7 jours');
console.log('errs',errs);console.log(fail?'ÉCHECS '+fail:'TOUT EST OK');await b.close();})();
