'use strict';

/* UniPrep complete local-first study app. Existing course and note keys are retained. */
const KEY={courses:'uniprep-courses',study:'uniprep-study-data',materials:'uniprep-materials',questions:'uniprep-questions',attempts:'uniprep-cbt-attempts',cards:'uniprep-flashcards',timetable:'uniprep-timetable',goals:'uniprep-goals',sessions:'uniprep-study-sessions',grades:'uniprep-grades',prefs:'uniprep-preferences',lastView:'uniprep-last-view'};
const SUPABASE_URL='https://towoldbakpioxxtvsppv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_eBlERsssS9OQfXmpD10hRQ_fAVIcqko';
let supabaseClient=null,currentUser=null,cloudSyncReady=false,cloudSyncTimer=null,cloudSyncBusy=false,cloudSyncAgain=false;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function write(key,value){localStorage.setItem(key,JSON.stringify(value));if(cloudSyncReady)scheduleCloudSave()}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const courses=read(KEY.courses,[]);let study=read(KEY.study,{});let materials=read(KEY.materials,[]),questions=read(KEY.questions,[]),attempts=read(KEY.attempts,[]),cards=read(KEY.cards,[]),events=read(KEY.timetable,[]),goals=read(KEY.goals,[]),sessions=read(KEY.sessions,[]),grades=read(KEY.grades,[]);
let page='dashboard',selectedCourse=null,quiz=null,flashIndex=0,flashFlipped=false;
let preferences=read(KEY.prefs,{});if(!preferences||typeof preferences!=='object'||Array.isArray(preferences))preferences={};
let currentTheme=preferences.theme==='dark'?'dark':'light';
function applyTheme(){document.documentElement.dataset.theme=currentTheme;const button=$('#theme-toggle');if(button){const dark=currentTheme==='dark';button.innerHTML=`<span class="theme-icon" aria-hidden="true">${dark?'☀':'☾'}</span><span class="theme-label">${dark?'Light mode':'Dark mode'}</span>`;button.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');button.title=dark?'Switch to light mode':'Switch to dark mode'}const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=currentTheme==='dark'?'#111827':'#3156d8'}
function toggleTheme(){currentTheme=currentTheme==='dark'?'light':'dark';preferences={...preferences,theme:currentTheme};write(KEY.prefs,preferences);applyTheme()}
let extractedQuestions=[],extractedCourseId='',extractionFileName='';
const courseName=c=>c?.title||c?.name||'Untitled course';
const safeURL=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('uniprep-file-store',1);req.onupgradeneeded=()=>req.result.createObjectStore('files',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function storeMaterialFile(file){const db=await openDB(),id=uid();return new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put({id,name:file.name,type:file.type,blob:file});tx.oncomplete=()=>{db.close();resolve({id,name:file.name})};tx.onerror=()=>{db.close();reject(tx.error)}})}
async function getMaterialFile(id){const db=await openDB();return new Promise((resolve,reject)=>{const req=db.transaction('files').objectStore('files').get(id);req.onsuccess=()=>{db.close();resolve(req.result)};req.onerror=()=>{db.close();reject(req.error)}})}
async function deleteMaterialFile(id){if(!id)return;const db=await openDB();return new Promise(resolve=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').delete(id);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();resolve()}})}
async function openMaterialFile(id){try{const record=await getMaterialFile(id);if(!record)return alert('This file is no longer available in this browser.');const url=URL.createObjectURL(record.blob);const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}catch(err){alert('Could not open this file: '+err.message)}}
function dataFor(id){const k=String(id);if(!study[k]||typeof study[k]!=='object')study[k]={topics:[],notes:[]};if(!Array.isArray(study[k].topics))study[k].topics=[];if(!Array.isArray(study[k].notes))study[k].notes=[];study[k].topics=study[k].topics.map(t=>typeof t==='string'?{id:uid(),title:t,done:false}:({...t,id:t.id||uid(),title:t.title||t.name||'Untitled topic',done:!!t.done}));study[k].notes=study[k].notes.map(n=>typeof n==='string'?{title:'Untitled note',content:n,updatedAt:new Date().toISOString()}:n);return study[k]}
function saveStudy(){write(KEY.study,study)}function save(k,v){write(KEY[k],v)}
function allNotes(){return Object.entries(study).flatMap(([cid,d])=>(d?.notes||[]).map((n,i)=>({...n,cid,index:i,course:courses.find(c=>String(c.id)===cid)})))}
function pageTitle(p){return ({dashboard:'Dashboard',courses:'My Courses','course-details':'Course Details',notes:'Notes',materials:'Study Materials',cbt:'CBT Practice',flashcards:'Flashcards',timetable:'Timetable',progress:'Academic Progress',gpa:'GPA Calculator',settings:'Settings'})[p]||'UniPrep'}
const VALID_PAGES=new Set(['dashboard','courses','course-details','notes','materials','cbt','flashcards','timetable','progress','gpa','settings']);
function saveLastView(){try{write(KEY.lastView,{page,courseId:selectedCourse})}catch(error){console.warn('Could not save the last UniPrep page:',error)}}
function restoreLastView(){const saved=read(KEY.lastView,null);if(!saved||!VALID_PAGES.has(saved.page))return;if(saved.courseId!==null&&saved.courseId!==undefined&&courses.some(c=>String(c.id)===String(saved.courseId)))selectedCourse=String(saved.courseId);if(saved.page==='course-details'&&!courses.some(c=>String(c.id)===String(saved.courseId))){page='courses';return}page=saved.page}
function go(p){page=VALID_PAGES.has(p)?p:'dashboard';saveLastView();$('#page-title').textContent=pageTitle(page);$$('.nav-link[data-page]').forEach(a=>a.classList.toggle('active',a.dataset.page===page));render()}
function empty(title,desc){return `<div class="empty"><b>${esc(title)}</b>${esc(desc)}</div>`}
function btn(label,action,cls='btn-light',extra=''){return `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${label}</button>`}
function courseOptions(selected=''){return `<option value="">Choose course (optional)</option>`+courses.map(c=>`<option value="${esc(c.id)}" ${String(c.id)===String(selected)?'selected':''}>${esc(c.code||'')} — ${esc(courseName(c))}</option>`).join('')}
function render(){const view=$('#view');const renderers={dashboard:dashboard,courses:coursePage,'course-details':courseDetails,notes:notesPage,materials:materialsPage,cbt:cbtPage,flashcards:flashcardsPage,timetable:timetablePage,progress:progressPage,gpa:gpaPage,settings:settingsPage};view.innerHTML=(renderers[page]||dashboard)();if(page==='dashboard')drawDashboardCharts();}
function dashboard(){const ns=allNotes(),topics=Object.values(study).flatMap(d=>d?.topics||[]),done=topics.filter(t=>t.done).length,units=courses.reduce((s,c)=>s+(+c.units||0),0);return `<section class="welcome"><div><p class="eyebrow">WELCOME TO UNIPREP</p><h2>Make every study session count.</h2><p>Organise your courses, practise what you learn, and track your academic progress.</p></div><div class="spark">✦</div></section><div class="stats"><article class="stat"><span class="label">Registered courses</span><strong>${courses.length}</strong><small>${units} total credit units</small></article><article class="stat"><span class="label">Lecture notes</span><strong>${ns.length}</strong><small>Saved across your courses</small></article><article class="stat"><span class="label">Topics completed</span><strong>${done}/${topics.length}</strong><small>${topics.length?Math.round(done/topics.length*100):0}% topic completion</small></article><article class="stat"><span class="label">CBT attempts</span><strong>${attempts.length}</strong><small>${attempts.length?`Best score: ${Math.max(...attempts.map(a=>a.percent))}%`:'Start your first practice'}</small></article></div><div class="section-head"><div><h2>Quick access</h2><p>Go straight to a study tool.</p></div></div><div class="quick-grid"><button class="quick" data-page="courses"><span class="quick-icon">▤</span><b>My Courses</b><small>Organise your courses</small></button><button class="quick" data-page="cbt"><span class="quick-icon">☑</span><b>CBT Practice</b><small>Test your understanding</small></button><button class="quick" data-page="flashcards"><span class="quick-icon">▣</span><b>Flashcards</b><small>Recall key concepts</small></button><button class="quick" data-page="timetable"><span class="quick-icon">▦</span><b>Timetable</b><small>Plan your week</small></button></div><div class="two-col"><article class="panel"><h3>Your courses</h3>${courses.length?`<div class="list">${courses.slice(0,5).map(c=>`<div class="list-row"><div><strong>${esc(courseName(c))}</strong><small>${esc(c.code||'')} · ${+c.units||0} units</small></div>${btn('Open','open-course','btn-light',`data-id="${esc(c.id)}"`)}</div>`).join('')}</div>`:empty('No courses added yet','Add your courses to start organising your study space.')}</article><article class="panel"><h3>Recent notes</h3>${ns.length?`<div class="list">${ns.slice(-5).reverse().map(n=>`<div class="list-row"><div><strong>${esc(n.title)}</strong><small>${esc(n.course?courseName(n.course):'Unassigned course')}</small></div></div>`).join('')}</div>`:empty('No notes saved','Your course notes will appear here.')}</article></div>`}
function coursePage(){return `<div class="page-head"><div><h2>My Courses</h2><p>Add courses, record credit units, and organise topics and notes.</p></div>${btn('+ Add course','toggle-course-form','btn-primary')}</div><div class="form-panel" id="course-form-panel"><h3 id="course-form-title">Add a course</h3><form id="course-form"><input type="hidden" name="id"><div class="form-grid"><div class="field"><label>Course title</label><input name="title" required placeholder="e.g. Human Anatomy"></div><div class="field"><label>Course code</label><input name="code" required placeholder="e.g. ANA 201"></div><div class="field"><label>Credit units</label><input name="units" type="number" min="1" max="20" required></div><div class="field"><label>Semester</label><select name="semester" required><option value="">Select semester</option><option>First Semester</option><option>Second Semester</option></select></div></div><div class="actions"><button class="btn btn-primary">Save course</button>${btn('Cancel','cancel-form','btn-outline')}</div></form></div><div class="cards">${courses.length?courses.map(c=>{const d=dataFor(c.id);return `<article class="card"><h3>${esc(courseName(c))}</h3><div class="meta">${esc(c.code||'No code')} · ${+c.units||0} credit units</div><span class="tag">${esc(c.semester||'Semester not set')}</span><span class="tag">${d.topics.length} topics</span><span class="tag">${d.notes.length} notes</span><div class="card-actions">${btn('Open course','open-course','btn-primary',`data-id="${esc(c.id)}"`)}${btn('Edit','edit-course','btn-light',`data-id="${esc(c.id)}"`)}${btn('Delete','delete-course','btn-danger',`data-id="${esc(c.id)}"`)}</div></article>`}).join(''):empty('No courses yet','Use “Add course” to create your first course.')}</div>`}
function courseDetails(){const c=courses.find(x=>String(x.id)===String(selectedCourse));if(!c)return `${btn('← Back to courses','to-courses','btn-outline')}${empty('Course not found','Return to My Courses and choose a course.')}`;const d=dataFor(c.id);return `${btn('← Back to courses','to-courses','btn-outline')}<div class="course-hero"><h2>${esc(courseName(c))}</h2><p class="muted">${esc(c.code||'')} · ${+c.units||0} credit units · ${esc(c.semester||'')}</p></div><div class="course-columns"><section class="panel"><h3>Course topics</h3><form id="topic-form" class="inline-form"><input name="title" placeholder="Add a topic" required maxlength="150"><button class="btn btn-primary">Add</button></form>${d.topics.length?d.topics.map(t=>`<div class="topic-row"><label><input type="checkbox" data-action="topic-done" data-id="${esc(t.id)}" ${t.done?'checked':''}> <span ${t.done?'style="text-decoration:line-through;color:#8a96a9"':''}>${esc(t.title)}</span></label><div>${btn('Edit','edit-topic','btn-light btn-sm',`data-id="${esc(t.id)}"`)} ${btn('×','delete-topic','btn-danger btn-sm',`data-id="${esc(t.id)}"`)}</div></div>`).join(''):empty('No topics yet','Add the topics you need to cover.')}</section><section class="panel"><h3>Lecture notes</h3><form id="note-form"><div class="field"><label>Note title</label><input name="title" required placeholder="e.g. Introduction to respiration"></div><div class="field"><label>Note content</label><textarea name="content" required placeholder="Write your lecture notes..."></textarea></div><button class="btn btn-primary">Save note</button></form><hr style="border:0;border-top:1px solid var(--line);margin:18px 0">${d.notes.length?d.notes.map((n,i)=>`<article class="note-card" style="margin-bottom:9px"><h3>${esc(n.title)}</h3><p class="note-body">${esc(n.content)}</p><small>${n.updatedAt?new Date(n.updatedAt).toLocaleString():''}</small><div class="card-actions">${btn('Edit','edit-note','btn-light btn-sm',`data-index="${i}"`)}${btn('Delete','delete-note','btn-danger btn-sm',`data-index="${i}"`)}</div></article>`).join(''):empty('No lecture notes yet','Write and save your first note above.')}</section></div>`}
function notesPage(){const ns=allNotes();return `<div class="page-head"><div><h2>All lecture notes</h2><p>Search notes saved inside your courses.</p></div></div><div class="toolbar"><input class="search" id="note-search" placeholder="Search by title, content or course..."></div><div class="cards" id="notes-list">${ns.length?ns.slice().reverse().map(n=>`<article class="note-card"><h3>${esc(n.title)}</h3><p class="note-body">${esc(n.content)}</p><small>${esc(n.course?courseName(n.course):'Course no longer available')}</small><div class="card-actions">${n.course?btn('Open course','open-course','btn-light btn-sm',`data-id="${esc(n.cid)}"`):''}${btn('Edit','edit-note-global','btn-light btn-sm',`data-cid="${esc(n.cid)}" data-index="${n.index}"`)}${btn('Delete','delete-note-global','btn-danger btn-sm',`data-cid="${esc(n.cid)}" data-index="${n.index}"`)}</div></article>`).join(''):empty('No notes saved','Open a course and add a lecture note.')}</div>`}
function materialsPage(){return `${extractionPanel()}<div class="page-head"><div><h2>Study Materials</h2><p>Keep useful links, documents and resource descriptions together.</p></div>${btn('+ Add material','toggle-material-form','btn-primary')}</div><div class="form-panel" id="material-form-panel"><h3>Add a study resource</h3><form id="material-form"><div class="form-grid"><div class="field"><label>Resource title</label><input name="title" required placeholder="e.g. Blood physiology slides"></div><div class="field"><label>Related course</label><select name="courseId">${courseOptions()}</select></div><div class="field"><label>Resource type</label><select name="type"><option>PDF / Document</option><option>Video</option><option>Website</option><option>Audio</option><option>Other</option></select></div><div class="field"><label>Link (optional)</label><input name="url" type="url" placeholder="https://..."></div><div class="field"><label>Or upload a file (optional)</label><input name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.mp4,.mp3"></div></div><div class="field"><label>Description / notes</label><textarea name="description" placeholder="What is this resource useful for?"></textarea></div><div class="actions"><button class="btn btn-primary">Save resource</button>${btn('Cancel','cancel-form','btn-outline')}</div></form></div><div class="cards">${materials.length?materials.slice().reverse().map(m=>`<article class="card"><span class="tag">${esc(m.type)}</span><h3 style="margin-top:10px">${esc(m.title)}</h3><div class="meta">${esc(courses.find(c=>String(c.id)===String(m.courseId))?.code||'General resource')}</div><p>${esc(m.description||'No description added.')}</p><div class="card-actions">${safeURL(m.url)?`<a class="btn btn-primary btn-sm" href="${esc(safeURL(m.url))}" target="_blank" rel="noopener">Open link ↗</a>`:''}${m.fileId?btn('Open file','open-material-file','btn-primary btn-sm',`data-id="${esc(m.fileId)}"`):''}${m.fileId?btn('Extract questions','extract-questions','btn-light btn-sm',`data-id="${esc(m.id)}"`):''}${m.fileName?`<div class="meta">Attached: ${esc(m.fileName)}</div>`:''}${btn('Edit','edit-material','btn-light btn-sm',`data-id="${esc(m.id)}"`)}${btn('Delete','delete-material','btn-danger btn-sm',`data-id="${esc(m.id)}"`)}</div></article>`).join(''):empty('Your resource library is empty','Add links or upload PDFs, documents, slides, images and media files (up to 25 MB each). Uploaded files are stored in this browser.')}</div>`}
function extractionPanel(){
 if(!extractedQuestions.length)return `<section class="panel extraction-intro"><h3>Question extraction</h3><p class="muted">Upload a text-based PDF or Word document (.docx) under Study Materials, then choose <b>Extract questions</b>. You can review and edit every question before importing it.</p><p class="muted">Scanned/image-only PDFs are not supported in this first version. Answer keys are imported only when clearly found; missing answers stay blank.</p></section>`;
 return `<section class="panel extraction-panel"><div class="page-head"><div><h2>Review extracted questions</h2><p>${esc(extractionFileName)} · ${extractedQuestions.length} candidate question(s) found</p></div>${btn('Cancel','cancel-extraction','btn-outline')}</div><p class="muted">Check the questions you want to import. Correct any formatting issues. Choose an answer only if the document provides one; UniPrep will not guess.</p><div id="extracted-question-list">${extractedQuestions.map((q,i)=>`<article class="extracted-question" data-index="${i}"><label class="extract-select"><input type="checkbox" class="extract-include" checked> Import this question</label><div class="field"><label>Question ${i+1}</label><textarea class="extract-question" rows="2">${esc(q.question)}</textarea></div><div class="form-grid">${['A','B','C','D'].map(k=>`<div class="field"><label>Option ${k}</label><input class="extract-option" data-option="${k}" value="${esc(q.options[k]||'')}"></div>`).join('')}</div><div class="form-grid"><div class="field"><label>Correct answer (leave blank if not supplied)</label><select class="extract-answer"><option value="">Not provided / unknown</option>${['A','B','C','D'].map(k=>`<option value="${k}" ${q.answer===k?'selected':''}>${k}</option>`).join('')}</select></div><div class="field"><label>Explanation (optional)</label><input class="extract-explanation" value="${esc(q.explanation||'')}"></div></div></article>`).join('')}</div><div class="actions"><button class="btn btn-primary" data-action="import-extracted">Import selected questions to CBT</button>${btn('Discard','cancel-extraction','btn-outline')}</div></section>`;
}
function normalizeExtractedText(text){return String(text||'').replace(/\u00a0/g,' ').replace(/[\t ]+/g,' ').replace(/\r/g,'\n').replace(/\n{3,}/g,'\n\n');}
function parseAnswerKey(text){const map={};const header=/(?:^|\n)\s*(?:answer\s*key|answers|correct\s*answers|key\s*to\s*questions)\s*:?\s*(?:\n|$)/i;const match=header.exec(text);if(!match)return map;const section=text.slice(match.index+match[0].length);const re=/(?:^|\n)\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)\-:]?\s*([A-D])\b/g;let m;while((m=re.exec(section))!==null)map[+m[1]]=m[2].toUpperCase();return map;}
function parseQuestionsFromText(raw){
 const text=normalizeExtractedText(raw);const answerKey=parseAnswerKey(text);const header=/(?:^|\n)\s*(?:answer\s*key|answers|correct\s*answers|key\s*to\s*questions)\s*:?\s*(?:\n|$)/i;const headerMatch=header.exec(text);const questionText=headerMatch?text.slice(0,headerMatch.index):text;const lines=questionText.split('\n').map(x=>x.trim()).filter(Boolean);const starts=[];
 const startRe=/^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)\-:]\s*(\S.*)$/i;
 lines.forEach((line,i)=>{const m=line.match(startRe);if(m)starts.push({index:i,number:+m[1],first:m[2]})});
 const found=[];
 for(let n=0;n<starts.length;n++){
  const cur=starts[n],end=n+1<starts.length?starts[n+1].index:lines.length;const block=[cur.first,...lines.slice(cur.index+1,end)].join('\n');
  const optRe=/(?:^|\n)\s*\(?([A-D])\)?\s*[.)\-:]\s*/g;const matches=[...block.matchAll(optRe)];if(matches.length<2)continue;
  const qText=block.slice(0,matches[0].index).trim().replace(/\n+/g,' ');if(qText.length<5)continue;
  const opts={A:'',B:'',C:'',D:''};for(let j=0;j<matches.length;j++){const m=matches[j],key=m[1].toUpperCase(),begin=m.index+m[0].length,finish=j+1<matches.length?matches[j+1].index:block.length;opts[key]=block.slice(begin,finish).trim().replace(/\n+/g,' ')}
  if(!opts.A||!opts.B)continue;
  found.push({question:qText,options:opts,answer:answerKey[cur.number]||'',explanation:''});
 }
 return found;
}
async function extractQuestionsFromMaterial(materialId){
 const material=materials.find(m=>m.id===materialId);if(!material?.fileId)return alert('This material has no uploaded file.');
 const ext=(material.fileName||'').split('.').pop().toLowerCase();if(!['pdf','docx'].includes(ext))return alert('Question extraction currently supports PDF and Word .docx files only. Please use a .docx file, not the older .doc format.');
 try{
  const record=await getMaterialFile(material.fileId);if(!record)throw new Error('The uploaded file could not be found in this browser.');let text='';
  if(ext==='pdf'){
   if(!window.pdfjsLib)throw new Error('The PDF reader library did not load. Check your internet connection and refresh UniPrep.');
   const data=new Uint8Array(await record.blob.arrayBuffer());const pdf=await pdfjsLib.getDocument({data}).promise;const pages=[];for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),content=await page.getTextContent();const rows=[];for(const item of content.items){const y=Math.round(item.transform?.[5]||0);let row=rows.find(r=>Math.abs(r.y-y)<=2);if(!row){row={y,items:[]};rows.push(row)}row.items.push({x:item.transform?.[4]||0,text:item.str})}rows.sort((a,b)=>b.y-a.y);pages.push(rows.map(row=>row.items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' ')).join('\n'))}text=pages.join('\n');
  }else{
   if(!window.mammoth)throw new Error('The Word reader library did not load. Check your internet connection and refresh UniPrep.');
   const result=await mammoth.extractRawText({arrayBuffer:await record.blob.arrayBuffer()});text=result.value;
  }
  const parsed=parseQuestionsFromText(text);if(!parsed.length){alert('UniPrep could read the document, but could not confidently identify multiple-choice questions. Make sure questions are numbered and options are labelled A, B, C and D.');return}
  extractedQuestions=parsed;extractedCourseId=material.courseId||'';extractionFileName=material.fileName||material.title;render();$('#view').scrollIntoView({behavior:'smooth'});
 }catch(err){alert('Could not extract questions: '+err.message)}
}
function importExtractedQuestions(){const items=$$('#extracted-question-list .extracted-question');let added=0;for(const card of items){if(!$('.extract-include',card).checked)continue;const question=$('.extract-question',card).value.trim(),options={};$$('.extract-option',card).forEach(input=>options[input.dataset.option]=input.value.trim());const answer=$('.extract-answer',card).value;if(!question||!options.A||!options.B){alert('Each selected question needs question text and at least options A and B.');return}if(!answer){alert('A correct answer was not identified for one or more selected questions. Please choose the correct answer in the review panel before importing. UniPrep will not guess it.');return}const c=courses.find(c=>String(c.id)===String(extractedCourseId));questions.push({id:uid(),question,options,answer,explanation:$('.extract-explanation',card).value.trim(),courseId:extractedCourseId,courseName:c?courseName(c):'General'});added++}if(!added)return alert('Select at least one question to import.');write(KEY.questions,questions);extractedQuestions=[];extractedCourseId='';extractionFileName='';go('cbt');alert(`${added} question(s) imported into your CBT question bank. Questions without a supplied answer will need you to add the correct answer before using them in a scored test.`)}
function cbtPage(){const active=quiz;return `${active?quizMarkup():`<div class="page-head"><div><h2>CBT Practice</h2><p>Create your own question bank and take practice tests.</p></div>${btn('+ Add question','toggle-question-form','btn-primary')}</div><div class="form-panel" id="question-form-panel"><h3>Add a multiple-choice question</h3><form id="question-form"><div class="field"><label>Question</label><textarea name="question" required placeholder="Enter your question"></textarea></div><div class="form-grid"><div class="field"><label>Course / subject</label><select name="courseId">${courseOptions()}</select></div><div class="field"><label>Option A</label><input name="a" required></div><div class="field"><label>Option B</label><input name="b" required></div><div class="field"><label>Option C</label><input name="c" required></div><div class="field"><label>Option D</label><input name="d" required></div><div class="field"><label>Correct answer</label><select name="answer" required><option value="">Choose answer</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option></select></div></div><div class="field"><label>Explanation (optional)</label><textarea name="explanation"></textarea></div><div class="actions"><button class="btn btn-primary">Save question</button>${btn('Cancel','cancel-form','btn-outline')}</div></form></div><div class="two-col"><section class="panel"><h3>Start a practice test</h3><form id="start-quiz-form"><div class="field"><label>Question set</label><select name="courseId"><option value="all">All subjects</option>${courses.map(c=>`<option value="${esc(c.id)}">${esc(c.code||'')} — ${esc(courseName(c))}</option>`).join('')}</select></div><div class="field"><label>Number of questions</label><input type="number" name="count" min="1" max="100" value="10"></div><div class="field"><label>Time limit (minutes)</label><input type="number" name="minutes" min="0" max="180" value="15"><small class="muted">Set to 0 for no timer.</small></div><button class="btn btn-primary" ${questions.length?'':'disabled'}>Start test</button></form><p class="muted">Question bank: ${questions.length} question(s)</p></section><section class="panel"><h3>Recent attempts</h3>${attempts.length?`<div class="list">${attempts.slice(-6).reverse().map(a=>`<div class="list-row"><div><strong>${a.score}/${a.total} correct · ${a.percent}%</strong><small>${esc(a.scope)} · ${new Date(a.date).toLocaleString()}</small></div></div>`).join('')}</div>`:empty('No attempts yet','Your test results will appear here.')}</section></div><div class="section-head"><div><h2>Question bank</h2><p>Questions you have created.</p></div></div>${questions.length?`<div class="list">${questions.map((q,i)=>`<div class="list-row"><div><strong>${esc(q.question)}</strong><small>${esc(q.courseName||'General')} · Answer: ${q.answer}</small></div>${btn('Delete','delete-question','btn-danger btn-sm',`data-id="${esc(q.id)}"`)}</div>`).join('')}</div>`:empty('No questions yet','Add questions to build your personal CBT bank.')}`}`}
function quizMarkup(){const q=quiz.items[quiz.index];return `<section class="panel"><div class="page-head"><div><h2>Practice test</h2><p>Question ${quiz.index+1} of ${quiz.items.length} · ${esc(quiz.scope)}</p></div><strong id="quiz-timer">${quiz.remaining===null?'Untimed':formatTime(quiz.remaining)}</strong></div><div class="progress-track"><div class="progress-fill" style="width:${(quiz.index/quiz.items.length)*100}%"></div></div><h3 style="font-size:18px;line-height:1.5;margin:24px 0">${esc(q.question)}</h3><form id="quiz-answer-form">${['A','B','C','D'].map(k=>`<label class="quiz-option"><input type="radio" name="answer" value="${k}" ${quiz.answers[quiz.index]===k?'checked':''} required><span><b>${k}.</b> ${esc(q.options[k])}</span></label>`).join('')}<div class="actions">${quiz.index?btn('Previous','quiz-prev','btn-outline'):''}<button class="btn btn-primary">${quiz.index===quiz.items.length-1?'Submit test':'Next question'}</button>${btn('End test','quiz-end','btn-danger')}</div></form></section>`}
function formatTime(n){return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`}
function flashcardsPage(){const current=cards[flashIndex];return `<div class="page-head"><div><h2>Flashcards</h2><p>Use active recall to review definitions and important concepts.</p></div>${btn('+ Create flashcard','toggle-card-form','btn-primary')}</div><div class="form-panel" id="card-form-panel"><h3>Create a flashcard</h3><form id="card-form"><div class="field"><label>Front (question / term)</label><textarea name="front" required></textarea></div><div class="field"><label>Back (answer / definition)</label><textarea name="back" required></textarea></div><div class="field"><label>Course</label><select name="courseId">${courseOptions()}</select></div><button class="btn btn-primary">Save flashcard</button></form></div>${current?`<section class="panel"><div class="page-head"><div><h2>Review cards</h2><p>Card ${flashIndex+1} of ${cards.length}</p></div><span class="tag">${esc(current.courseName||'General')}</span></div><div class="flashcard" data-action="flip-card"><div><div class="face">${esc(flashFlipped?current.back:current.front)}</div><small>Click the card to ${flashFlipped?'see the question':'reveal the answer'}</small></div></div><div class="actions" style="justify-content:center;margin-top:14px">${btn('← Previous','flash-prev','btn-outline')}${btn('Flip card','flip-card','btn-primary')}${btn('Next →','flash-next','btn-outline')}${btn('Delete','delete-card','btn-danger',`data-id="${esc(current.id)}"`)}</div></section>`:empty('No flashcards yet','Create your first card to begin reviewing.')}${cards.length?`<div class="section-head"><div><h2>Your cards (${cards.length})</h2></div></div><div class="list">${cards.map((c,i)=>`<div class="list-row"><div><strong>${esc(c.front)}</strong><small>${esc(c.courseName||'General')}</small></div>${btn('Review','review-card','btn-light btn-sm',`data-index="${i}"`)}</div>`).join('')}</div>`:''}`}
function timetablePage(){const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];return `<div class="page-head"><div><h2>Weekly timetable</h2><p>Plan lectures, personal study sessions and other academic activities.</p></div>${btn('+ Add event','toggle-event-form','btn-primary')}</div><div class="form-panel" id="event-form-panel"><h3>Add timetable event</h3><form id="event-form"><div class="form-grid"><div class="field"><label>Event title</label><input name="title" required placeholder="e.g. Anatomy lecture"></div><div class="field"><label>Day</label><select name="day">${days.map(d=>`<option>${d}</option>`).join('')}</select></div><div class="field"><label>Start time</label><input type="time" name="start" required></div><div class="field"><label>End time</label><input type="time" name="end" required></div><div class="field"><label>Course (optional)</label><select name="courseId">${courseOptions()}</select></div><div class="field"><label>Type</label><select name="type"><option>Lecture</option><option>Personal Study</option><option>Revision</option><option>Test / Assignment</option><option>Other</option></select></div></div><button class="btn btn-primary">Save event</button></form></div><div class="day-grid">${days.map(day=>`<div class="day-col"><h4>${day}</h4>${events.filter(e=>e.day===day).sort((a,b)=>a.start.localeCompare(b.start)).map(e=>`<div class="event"><b>${esc(e.title)}</b>${esc(e.start)}–${esc(e.end)}<br>${esc(e.type)}<div style="margin-top:5px">${btn('×','delete-event','btn-danger btn-sm',`data-id="${esc(e.id)}"`)}</div></div>`).join('')||'<small class="muted">No events</small>'}</div>`).join('')}</div>`}
function progressPage(){const topics=Object.entries(study).flatMap(([cid,d])=>(d?.topics||[]).map(t=>({...t,cid,course:courses.find(c=>String(c.id)===cid)})));const done=topics.filter(t=>t.done).length;return `<div class="page-head"><div><h2>Academic progress</h2><p>Monitor completed topics, goals and your study sessions.</p></div></div><div class="stats"><article class="stat"><span class="label">Topics completed</span><strong>${done}/${topics.length}</strong><small>Across all courses</small></article><article class="stat"><span class="label">Study sessions logged</span><strong>${sessions.length}</strong><small>Total sessions</small></article><article class="stat"><span class="label">Minutes studied</span><strong>${sessions.reduce((s,x)=>s+(+x.minutes||0),0)}</strong><small>Recorded study time</small></article><article class="stat"><span class="label">Goals achieved</span><strong>${goals.filter(g=>g.done).length}/${goals.length}</strong><small>Personal study goals</small></article></div><div class="two-col"><section class="panel"><h3>Topic completion</h3>${topics.length?topics.map(t=>`<div class="topic-row"><label><input type="checkbox" data-action="progress-topic" data-cid="${esc(t.cid)}" data-id="${esc(t.id)}" ${t.done?'checked':''}> ${esc(t.title)} <small class="muted">${esc(t.course?courseName(t.course):'')}</small></label></div>`).join(''):empty('No topics to track','Add topics in your course pages.')}</section><section class="panel"><h3>Study goals</h3><form id="goal-form" class="inline-form"><input name="title" placeholder="e.g. Revise the clavicle" required><button class="btn btn-primary">Add</button></form>${goals.length?goals.map(g=>`<div class="topic-row"><label><input type="checkbox" data-action="goal-done" data-id="${esc(g.id)}" ${g.done?'checked':''}> ${esc(g.title)}</label>${btn('×','delete-goal','btn-danger btn-sm',`data-id="${esc(g.id)}"`)}</div>`).join(''):empty('No goals yet','Add small, achievable study goals.')}</section></div><section class="panel" style="margin-top:16px"><h3>Log a study session</h3><form id="session-form" class="form-grid"><div class="field"><label>What did you study?</label><input name="topic" required placeholder="e.g. Protein structure"></div><div class="field"><label>Duration (minutes)</label><input name="minutes" type="number" min="1" max="1440" required></div><div class="field"><label>Date</label><input name="date" type="date" value="${new Date().toISOString().slice(0,10)}" required></div><div class="field" style="align-self:end"><button class="btn btn-primary">Log session</button></div></form>${sessions.length?`<div class="list">${sessions.slice(-5).reverse().map(s=>`<div class="list-row"><div><strong>${esc(s.topic)}</strong><small>${esc(s.date)} · ${s.minutes} minutes</small></div></div>`).join('')}</div>`:''}</section>`}
function gpaPage(){const total=grades.reduce((s,g)=>s+(+g.units||0),0),points=grades.reduce((s,g)=>s+(+g.units||0)*(+g.point||0),0),gpa=total?points/total:0;return `<div class="page-head"><div><h2>GPA calculator</h2><p>Enter course grades and credit units to calculate your GPA.</p></div></div><div class="grade-result"><div class="summary"><small>Current GPA</small><strong>${gpa.toFixed(2)}</strong></div><div class="summary"><small>Total credit units</small><strong>${total}</strong></div><div class="summary"><small>Grade entries</small><strong>${grades.length}</strong></div></div><section class="panel"><h3>Add a course result</h3><form id="grade-form" class="form-grid"><div class="field"><label>Course code / name</label><input name="course" required placeholder="e.g. ANA 201"></div><div class="field"><label>Credit units</label><input name="units" type="number" min="1" max="20" required></div><div class="field"><label>Grade</label><select name="grade"><option value="5">A (5 points)</option><option value="4">B (4 points)</option><option value="3">C (3 points)</option><option value="2">D (2 points)</option><option value="1">E (1 point)</option><option value="0">F (0 points)</option></select></div><div class="field" style="align-self:end"><button class="btn btn-primary">Add result</button></div></form></section><section class="panel" style="margin-top:15px"><div class="section-head"><h2>Grade entries</h2>${btn('Clear all','clear-grades','btn-danger btn-sm')}</div>${grades.length?`<div class="table-wrap"><table><thead><tr><th>Course</th><th>Units</th><th>Grade points</th><th>Quality points</th><th></th></tr></thead><tbody>${grades.map(g=>`<tr><td>${esc(g.course)}</td><td>${g.units}</td><td>${g.point}</td><td>${g.units*g.point}</td><td>${btn('Remove','delete-grade','btn-danger btn-sm',`data-id="${esc(g.id)}"`)}</td></tr>`).join('')}</tbody></table></div><p class="muted">GPA = total quality points ÷ total credit units. This calculator uses a 5-point grading scale. Confirm your institution's grading rules.</p>`:empty('No grades entered','Add your course results to calculate your GPA.')}</section>`}
function settingsPage(){return `<div class="page-head"><div><h2>Settings & data</h2><p>Your information is stored in this browser on this device.</p></div></div><div class="settings-grid"><section class="panel"><h3>Backup your UniPrep data</h3><p class="muted">Download your courses, notes, questions, flashcards, timetable, progress and GPA entries as a JSON backup.</p>${btn('Export all data','export-data','btn-primary')}</section><section class="panel"><h3>Restore a backup</h3><p class="muted">Import a UniPrep JSON backup. This replaces the data currently stored in this browser.</p><input type="file" id="import-file" accept="application/json,.json"><div class="actions">${btn('Import selected backup','import-data','btn-light')}</div></section><section class="panel"><h3>Data storage</h3><p class="muted">UniPrep works locally. Your data is not automatically uploaded to an online account. Export backups regularly, especially before changing browsers or devices.</p><span class="pill">Local storage enabled</span></section><section class="panel"><h3>Reset application data</h3><p class="muted">This permanently clears UniPrep data from this browser. Export a backup first if you may need it.</p>${btn('Clear all UniPrep data','clear-data','btn-danger')}</section></div>`}
function drawDashboardCharts(){}
function formObj(form){return Object.fromEntries(new FormData(form).entries())}
function toggle(id){$('#'+id)?.classList.toggle('open')}
function noteEdit(cid,index){const n=dataFor(cid).notes[index];if(!n)return;const title=prompt('Edit note title:',n.title);if(title===null)return;if(!title.trim())return alert('Title cannot be empty.');const content=prompt('Edit note content:',n.content);if(content===null)return;if(!content.trim())return alert('Content cannot be empty.');n.title=title.trim();n.content=content.trim();n.updatedAt=new Date().toISOString();saveStudy();render()}
function removeNote(cid,index){if(!confirm('Delete this note?'))return;dataFor(cid).notes.splice(index,1);saveStudy();render()}
function startQuiz(f){const x=formObj(f);let pool=x.courseId==='all'?questions:questions.filter(q=>String(q.courseId)===String(x.courseId));if(!pool.length)return alert('There are no questions in that selection yet. Add questions first.');pool=pool.slice().sort(()=>Math.random()-.5).slice(0,Math.max(1,Math.min(100,+x.count||10)));quiz={items:pool,index:0,answers:{},remaining:+x.minutes>0?+x.minutes*60:null,scope:x.courseId==='all'?'All subjects':(courses.find(c=>String(c.id)===x.courseId)?.code||'Selected course')};render();if(quiz.remaining!==null){quiz.timer=setInterval(()=>{if(!quiz)return;quiz.remaining--;const el=$('#quiz-timer');if(el)el.textContent=formatTime(Math.max(0,quiz.remaining));if(quiz.remaining<=0)finishQuiz()},1000)}}
function finishQuiz(){if(!quiz)return;if(quiz.timer)clearInterval(quiz.timer);const score=quiz.items.reduce((s,q,i)=>s+(quiz.answers[i]===q.answer?1:0),0),total=quiz.items.length,percent=Math.round(score/total*100);attempts.push({id:uid(),score,total,percent,scope:quiz.scope,date:new Date().toISOString()});write(KEY.attempts,attempts);const wrong=quiz.items.map((q,i)=>({q,answer:quiz.answers[i]})).filter(x=>x.answer!==x.q.answer);quiz=null;$('#view').innerHTML=`<section class="panel"><div class="page-head"><div><h2>Test completed</h2><p>Your result has been saved.</p></div><span class="pill">${percent}%</span></div><div class="grade-result"><div class="summary"><small>Score</small><strong>${score}/${total}</strong></div><div class="summary"><small>Percentage</small><strong>${percent}%</strong></div><div class="summary"><small>Incorrect</small><strong>${total-score}</strong></div></div><h3>Review</h3>${quizReview(wrong)}<div class="actions">${btn('Back to CBT','back-cbt','btn-primary')}</div></section>`}
function quizReview(wrong){return wrong.length?wrong.map(x=>`<div class="note-card" style="margin:9px 0"><b>${esc(x.q.question)}</b><p>Your answer: ${esc(x.answer||'Not answered')} · Correct: ${esc(x.q.answer)}</p>${x.q.explanation?`<small>${esc(x.q.explanation)}</small>`:''}</div>`).join(''):empty('Perfect score!','You answered every question correctly.')}
function handleClick(e){const themeButton=e.target.closest('[data-action="toggle-theme"]');if(themeButton){toggleTheme();return}const nav=e.target.closest('[data-page]');if(nav){e.preventDefault();go(nav.dataset.page);return}const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,id=b.dataset.id;
if(a==='toggle-course-form')toggle('course-form-panel');if(a==='toggle-material-form')toggle('material-form-panel');if(a==='toggle-question-form')toggle('question-form-panel');if(a==='toggle-card-form')toggle('card-form-panel');if(a==='toggle-event-form')toggle('event-form-panel');if(a==='cancel-form'){$$('.form-panel').forEach(p=>p.classList.remove('open'))}
if(a==='open-course'){selectedCourse=id;go('course-details')}if(a==='to-courses')go('courses');
if(a==='edit-course'){const c=courses.find(x=>String(x.id)===String(id));if(!c)return;const p=$('#course-form-panel'),f=$('#course-form');p.classList.add('open');$('#course-form-title').textContent='Edit course';f.elements.id.value=c.id;f.elements.title.value=courseName(c);f.elements.code.value=c.code||'';f.elements.units.value=c.units||1;f.elements.semester.value=c.semester||'';p.scrollIntoView({behavior:'smooth'})}
if(a==='delete-course'){if(!confirm('Delete this course and its saved topics and notes?'))return;const i=courses.findIndex(x=>String(x.id)===String(id));if(i>=0)courses.splice(i,1);delete study[String(id)];write(KEY.courses,courses);saveStudy();go('courses')}
if(a==='open-course'){selectedCourse=id;go('course-details')}
if(a==='edit-topic'){const t=dataFor(selectedCourse).topics.find(x=>x.id===id);if(!t)return;const v=prompt('Edit topic:',t.title);if(v!==null&&v.trim()){t.title=v.trim();saveStudy();render()}}
if(a==='delete-topic'){if(!confirm('Delete this topic?'))return;const d=dataFor(selectedCourse);d.topics=d.topics.filter(t=>t.id!==id);saveStudy();render()}
if(a==='edit-note')noteEdit(selectedCourse,+b.dataset.index);if(a==='delete-note')removeNote(selectedCourse,+b.dataset.index);if(a==='edit-note-global')noteEdit(b.dataset.cid,+b.dataset.index);if(a==='delete-note-global')removeNote(b.dataset.cid,+b.dataset.index);
if(a==='edit-material'){const m=materials.find(x=>x.id===id);if(!m)return;const title=prompt('Resource title:',m.title);if(title===null)return;const url=prompt('Resource URL (leave blank if none):',m.url||'');if(url===null)return;m.title=title.trim()||m.title;m.url=url.trim();write(KEY.materials,materials);render()}
if(a==='delete-material'){if(confirm('Delete this resource?')){const item=materials.find(x=>x.id===id);if(item?.fileId)deleteMaterialFile(item.fileId);materials=materials.filter(x=>x.id!==id);write(KEY.materials,materials);render()}}
if(a==='open-material-file')openMaterialFile(id);if(a==='extract-questions')extractQuestionsFromMaterial(id);if(a==='cancel-extraction'){extractedQuestions=[];extractedCourseId='';extractionFileName='';render()}if(a==='import-extracted')importExtractedQuestions();
if(a==='delete-question'){if(confirm('Delete this question?')){questions=questions.filter(x=>x.id!==id);write(KEY.questions,questions);render()}}
if(a==='flip-card'){flashFlipped=!flashFlipped;render()}if(a==='flash-prev'){flashIndex=(flashIndex-1+cards.length)%cards.length;flashFlipped=false;render()}if(a==='flash-next'){flashIndex=(flashIndex+1)%cards.length;flashFlipped=false;render()}if(a==='review-card'){flashIndex=+b.dataset.index;flashFlipped=false;render()}if(a==='delete-card'){if(confirm('Delete this flashcard?')){cards=cards.filter(x=>x.id!==id);flashIndex=Math.max(0,Math.min(flashIndex,cards.length-1));write(KEY.cards,cards);render()}}
if(a==='delete-event'){events=events.filter(x=>x.id!==id);write(KEY.timetable,events);render()}if(a==='delete-goal'){goals=goals.filter(x=>x.id!==id);write(KEY.goals,goals);render()}if(a==='delete-grade'){grades=grades.filter(x=>x.id!==id);write(KEY.grades,grades);render()}if(a==='clear-grades'){if(confirm('Clear all GPA entries?')){grades=[];write(KEY.grades,grades);render()}}
if(a==='quiz-prev'){quiz.index=Math.max(0,quiz.index-1);render()}if(a==='quiz-end'){if(confirm('End this test now?'))finishQuiz()}if(a==='back-cbt'){go('cbt')}if(a==='export-data')exportData();if(a==='import-data')importData();if(a==='clear-data')clearData();
}
document.addEventListener('click',handleClick);
document.addEventListener('change',e=>{const el=e.target,a=el.dataset.action;if(a==='topic-done'){const t=dataFor(selectedCourse).topics.find(x=>x.id===el.dataset.id);if(t){t.done=el.checked;saveStudy();render()}}if(a==='progress-topic'){const t=dataFor(el.dataset.cid).topics.find(x=>x.id===el.dataset.id);if(t){t.done=el.checked;saveStudy();render()}}if(a==='goal-done'){const g=goals.find(x=>x.id===el.dataset.id);if(g){g.done=el.checked;write(KEY.goals,goals);render()}}});
document.addEventListener('submit',e=>{const f=e.target;e.preventDefault();const x=formObj(f);
if(f.getAttribute('id')==='course-form'){const obj={id:x.id||Date.now(),title:x.title.trim(),code:x.code.trim().toUpperCase(),units:+x.units,semester:x.semester};if(x.id){const i=courses.findIndex(c=>String(c.id)===String(x.id));if(i>=0)courses[i]={...courses[i],...obj}}else courses.push(obj);write(KEY.courses,courses);go('courses')}
if(f.getAttribute('id')==='topic-form'){const title=x.title.trim();if(title){dataFor(selectedCourse).topics.push({id:uid(),title,done:false});saveStudy();render()}}
if(f.getAttribute('id')==='note-form'){const d=dataFor(selectedCourse);d.notes.push({title:x.title.trim(),content:x.content.trim(),updatedAt:new Date().toISOString()});saveStudy();render()}
if(f.getAttribute('id')==='material-form'){(async()=>{let stored=null;const file=f.elements.file.files[0];if(file){if(file.size>25*1024*1024){alert('Please choose a file smaller than 25 MB.');return}try{stored=await storeMaterialFile(file)}catch(err){alert('Could not save this file in browser storage: '+err.message);return}}materials.push({id:uid(),title:x.title.trim(),courseId:x.courseId,type:x.type,url:safeURL(x.url),description:x.description,fileId:stored?.id||'',fileName:stored?.name||'',createdAt:new Date().toISOString()});write(KEY.materials,materials);render()})()}
if(f.getAttribute('id')==='question-form'){const c=courses.find(c=>String(c.id)===String(x.courseId));questions.push({id:uid(),question:x.question.trim(),options:{A:x.a,B:x.b,C:x.c,D:x.d},answer:x.answer,explanation:x.explanation,courseId:x.courseId,courseName:c?courseName(c):'General'});write(KEY.questions,questions);render()}
if(f.getAttribute('id')==='start-quiz-form'){startQuiz(f)}
if(f.getAttribute('id')==='quiz-answer-form'){const chosen=new FormData(f).get('answer');if(!chosen)return alert('Choose an answer before continuing.');quiz.answers[quiz.index]=chosen;if(quiz.index===quiz.items.length-1)finishQuiz();else{quiz.index++;render()}}
if(f.getAttribute('id')==='card-form'){const c=courses.find(c=>String(c.id)===String(x.courseId));cards.push({id:uid(),front:x.front.trim(),back:x.back.trim(),courseId:x.courseId,courseName:c?courseName(c):'General'});write(KEY.cards,cards);flashIndex=cards.length-1;flashFlipped=false;render()}
if(f.getAttribute('id')==='event-form'){if(x.end<=x.start)return alert('End time must be later than start time.');events.push({id:uid(),...x});write(KEY.timetable,events);render()}
if(f.getAttribute('id')==='goal-form'){goals.push({id:uid(),title:x.title.trim(),done:false});write(KEY.goals,goals);render()}
if(f.getAttribute('id')==='session-form'){sessions.push({id:uid(),...x,minutes:+x.minutes});write(KEY.sessions,sessions);render()}
if(f.getAttribute('id')==='grade-form'){grades.push({id:uid(),course:x.course.trim(),units:+x.units,point:+x.grade});write(KEY.grades,grades);render()}
});
document.addEventListener('input',e=>{if(e.target.id==='note-search'){const q=e.target.value.toLowerCase();const ns=allNotes().filter(n=>[n.title,n.content,n.course?courseName(n.course):''].join(' ').toLowerCase().includes(q));$('#notes-list').innerHTML=ns.length?ns.slice().reverse().map(n=>`<article class="note-card"><h3>${esc(n.title)}</h3><p class="note-body">${esc(n.content)}</p><small>${esc(n.course?courseName(n.course):'')}</small><div class="card-actions">${btn('Edit','edit-note-global','btn-light btn-sm',`data-cid="${esc(n.cid)}" data-index="${n.index}"`)}${btn('Delete','delete-note-global','btn-danger btn-sm',`data-cid="${esc(n.cid)}" data-index="${n.index}"`)}</div></article>`).join(''):empty('No matching notes','Try a different search term.')}});
async function exportData(){try{const materialFiles=[];for(const m of materials){if(!m.fileId)continue;const record=await getMaterialFile(m.fileId);if(record){const dataURL=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(record.blob)});materialFiles.push({id:record.id,name:record.name,type:record.type,dataURL})}}const backup={app:'UniPrep',version:2,exportedAt:new Date().toISOString(),data:{courses,study,materials,materialFiles,questions,attempts,cards,events,goals,sessions,grades}};const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='uniprep-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(err){alert('Could not create backup: '+err.message)}}
async function restoreMaterialFiles(fileRecords=[]){if(!fileRecords.length)return;const db=await openDB();await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite'),store=tx.objectStore('files');store.clear();for(const f of fileRecords){const parts=f.dataURL.split(','),mime=(parts[0].match(/data:(.*?);base64/)||[])[1]||f.type||'application/octet-stream',binary=atob(parts[1]),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);store.put({id:f.id,name:f.name,type:mime,blob:new Blob([bytes],{type:mime})})}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}
function importData(){const file=$('#import-file').files[0];if(!file)return alert('Choose a JSON backup file first.');const reader=new FileReader();reader.onload=async()=>{try{const parsed=JSON.parse(reader.result),d=parsed.data||parsed,studyBackup=d.study||d.studyData;if(!Array.isArray(d.courses)||!studyBackup||typeof studyBackup!=='object')throw new Error('This does not look like a UniPrep backup.');if(!confirm('Importing replaces the UniPrep data currently stored in this browser. Continue?'))return;for(const [name,key] of Object.entries({courses:'courses',study:'study',materials:'materials',questions:'questions',attempts:'attempts',cards:'cards',events:'events',goals:'goals',sessions:'sessions',grades:'grades'})){const value=name==='study'?studyBackup:(d[name]??[]);write(KEY[key],value)}await restoreMaterialFiles(d.materialFiles||[]);alert('Backup imported. UniPrep will reload.');location.reload()}catch(err){alert('Could not import this file: '+err.message)}};reader.readAsText(file)}
function clearData(){if(!confirm('This will permanently delete all UniPrep courses, notes, resources, questions, flashcards, timetable entries, progress and GPA entries from this browser. Have you exported a backup?'))return;Object.values(KEY).forEach(k=>localStorage.removeItem(k));const req=indexedDB.deleteDatabase('uniprep-file-store');req.onsuccess=()=>{alert('UniPrep data cleared. The page will reload.');location.reload()};req.onerror=()=>{alert('Local data was cleared, but the browser could not remove the attached-file database.');location.reload()};}
$('#today').textContent=new Date().toLocaleDateString('en-NG',{weekday:'long',day:'numeric',month:'long',year:'numeric'});restoreLastView();applyTheme();$('#page-title').textContent=pageTitle(page);$$('.nav-link[data-page]').forEach(a=>a.classList.toggle('active',a.dataset.page===page));render();


/* Supabase authentication and per-account cloud sync.
   Uploaded file blobs remain in this browser for now; JSON records and metadata sync. */
const CLOUD_STORAGE_KEYS=Object.entries(KEY).filter(([name])=>name!=='lastView').map(([,key])=>key);
function localCloudSnapshot(){
 const snapshot={};
 for(const key of CLOUD_STORAGE_KEYS){
  const raw=localStorage.getItem(key);
  if(raw!==null){try{snapshot[key]=JSON.parse(raw)}catch{snapshot[key]=raw}}
 }
 return snapshot;
}
function snapshotHasStudyData(data){
 return ['uniprep-courses','uniprep-study-data','uniprep-materials','uniprep-questions','uniprep-cbt-attempts','uniprep-flashcards','uniprep-timetable','uniprep-goals','uniprep-study-sessions','uniprep-grades'].some(key=>{
  const value=data?.[key];
  return Array.isArray(value)?value.length>0:(value&&typeof value==='object'?Object.keys(value).length>0:false);
 });
}
function snapshotEqual(a,b){return JSON.stringify(a||{})===JSON.stringify(b||{})}
function authMessage(message,isError=false){
 const el=$('#auth-message');if(!el)return;
 el.textContent=message;el.classList.toggle('error',!!isError);el.classList.toggle('success',!isError);
}
function ensureAuthInterface(){
 if(!$('#auth-gate')){
  const gate=document.createElement('div');gate.id='auth-gate';gate.className='auth-gate';
  gate.innerHTML=`<section class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-heading">
   <div class="auth-brand"><span class="brand-mark">U</span><div><b>UniPrep</b><small>Student Study Space</small></div></div>
   <p class="eyebrow">YOUR ACADEMIC SPACE</p><h2 id="auth-heading">Welcome back</h2>
   <p class="auth-description">Sign in to access your UniPrep account and keep your study data in sync.</p>
   <div id="auth-message" class="auth-message" aria-live="polite">Checking your account…</div>
   <form id="auth-form">
    <div class="field"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div>
    <div class="field" id="auth-password-field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" autocomplete="current-password" minlength="8" required placeholder="At least 8 characters"></div>
    <button class="btn btn-primary auth-submit" id="auth-submit" type="submit">Sign in</button>
   </form>
   <div class="auth-actions"><button type="button" class="auth-link" id="auth-mode-toggle">Create an account</button><button type="button" class="auth-link" id="auth-forgot">Forgot password?</button></div>
   <div class="auth-divider"><span>OR</span></div>
   <button type="button" class="btn btn-outline auth-submit" id="auth-offline">Continue offline</button>
   <p class="auth-footnote">Your existing browser data is kept on this device. UniPrep will ask before moving it into an account.</p>
  </section>`;
  document.body.appendChild(gate);
 }
 if(!$('#account-area')){
  const area=document.createElement('div');area.id='account-area';area.className='account-area';
  const actions=$('.topbar-actions');if(actions)actions.prepend(area);
 }
}
let authMode='login',authBusy=false,passwordRecoveryMode=false,recoveryUser=null;
function showAuthGate(message='Sign in to access your account.',isError=false){
 ensureAuthInterface();$('#auth-gate').classList.remove('hidden');authMessage(message,isError);
}
function hideAuthGate(){const gate=$('#auth-gate');if(gate)gate.classList.add('hidden')}
function setAuthMode(mode){
 authMode=mode;const signup=mode==='signup';
 $('#auth-heading').textContent=signup?'Create your account':'Welcome back';
 $('#auth-submit').textContent=signup?'Create account':'Sign in';
 $('#auth-mode-toggle').textContent=signup?'I already have an account':'Create an account';
 $('#auth-password').autocomplete=signup?'new-password':'current-password';
 $('#auth-password').required=true;
 $('#auth-forgot').classList.toggle('hidden',signup);
 authMessage(signup?'Use an email address you can access.':'Sign in to your UniPrep account.');
}
function showRecoveryForm(user){
 passwordRecoveryMode=true;recoveryUser=user||recoveryUser;authMode='recovery';showAuthGate('Enter a new password for your UniPrep account.');
 $('#auth-heading').textContent='Choose a new password';
 $('#auth-email').closest('.field').classList.add('hidden');
 $('#auth-password-field label').textContent='New password';
 $('#auth-password').value='';$('#auth-password').autocomplete='new-password';$('#auth-password').required=true;
 $('#auth-submit').textContent='Update password';
 $('#auth-mode-toggle').classList.add('hidden');$('#auth-forgot').classList.add('hidden');$('#auth-offline').classList.add('hidden');
}
function updateAccountArea(){
 const area=$('#account-area');if(!area)return;
 if(currentUser){
  area.innerHTML=`<span class="account-email" title="${esc(currentUser.email||'Signed in')}">${esc(currentUser.email||'Signed in')}</span><button type="button" class="btn btn-outline btn-sm" id="account-signout">Sign out</button>`;
 }else{
  area.innerHTML=`<button type="button" class="btn btn-outline btn-sm" id="account-signin">Sign in</button>`;
 }
}
function applyCloudSnapshot(data){
 const snapshot=data&&typeof data==='object'?data:{};
 for(const key of CLOUD_STORAGE_KEYS){
  if(Object.prototype.hasOwnProperty.call(snapshot,key))localStorage.setItem(key,JSON.stringify(snapshot[key]));
  else localStorage.removeItem(key);
 }
 const readCloud=(key,fallback)=>Object.prototype.hasOwnProperty.call(snapshot,key)?snapshot[key]:fallback;
 const replace=(target,value)=>{target.splice(0,target.length,...(Array.isArray(value)?value:[]))};
 replace(courses,readCloud(KEY.courses,[]));
 study=readCloud(KEY.study,{})||{};
 replace(materials,readCloud(KEY.materials,[]));
 replace(questions,readCloud(KEY.questions,[]));
 replace(attempts,readCloud(KEY.attempts,[]));
 replace(cards,readCloud(KEY.cards,[]));
 replace(events,readCloud(KEY.timetable,[]));
 replace(goals,readCloud(KEY.goals,[]));
 replace(sessions,readCloud(KEY.sessions,[]));
 replace(grades,readCloud(KEY.grades,[]));
 preferences=readCloud(KEY.prefs,{})||{};
 currentTheme=preferences.theme==='dark'?'dark':'light';
 restoreLastView();applyTheme();$('#page-title').textContent=pageTitle(page);
 $$('.nav-link[data-page]').forEach(a=>a.classList.toggle('active',a.dataset.page===page));
 render();
}
async function activateAccount(user){
 currentUser=user;cloudSyncReady=false;ensureAuthInterface();authMessage('Connecting your UniPrep account…');
 const local=localCloudSnapshot();
 const {data:existing,error:readError}=await supabaseClient.from('uniprep_user_data').select('data').eq('user_id',user.id).maybeSingle();
 if(readError){currentUser=null;showAuthGate('Could not load your account data: '+readError.message,true);return}
 if(!existing){
  if(snapshotHasStudyData(local)){
   const proceed=confirm('This UniPrep account has no cloud data yet. Upload the study data currently saved in this browser to this account? Your local data will be preserved.');
   if(!proceed){await supabaseClient.auth.signOut();currentUser=null;showAuthGate('No data was moved. You can continue offline or sign in when you are ready.');updateAccountArea();return}
  }
  const {error}=await supabaseClient.from('uniprep_user_data').upsert({user_id:user.id,data:local,updated_at:new Date().toISOString()},{onConflict:'user_id'});
  if(error){currentUser=null;showAuthGate('Could not create your cloud record: '+error.message,true);return}
 }else{
  const cloud=existing.data||{};
  if(!snapshotEqual(local,cloud)){
   try{localStorage.setItem('uniprep-local-backup-'+user.id,JSON.stringify({savedAt:new Date().toISOString(),data:local}))}catch{}
   if(snapshotHasStudyData(local)){
    const useCloud=confirm('This account already has saved UniPrep data. Click OK to load the account’s cloud data on this device. Click Cancel to keep this browser’s data and upload it to this account. A backup of this browser’s data will be kept locally.');
    if(useCloud)applyCloudSnapshot(cloud);
    else{
     const {error}=await supabaseClient.from('uniprep_user_data').upsert({user_id:user.id,data:local,updated_at:new Date().toISOString()},{onConflict:'user_id'});
     if(error){currentUser=null;showAuthGate('Could not upload this browser’s data: '+error.message,true);return}
    }
   }else applyCloudSnapshot(cloud);
  }else applyCloudSnapshot(cloud);
 }
 cloudSyncReady=true;hideAuthGate();updateAccountArea();authMessage('Your account is connected.');
}
function scheduleCloudSave(){
 if(!cloudSyncReady||!currentUser)return;
 clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(flushCloudSave,1200);
}
async function flushCloudSave(){
 if(!cloudSyncReady||!currentUser||!supabaseClient)return;
 if(cloudSyncBusy){cloudSyncAgain=true;return}
 cloudSyncBusy=true;cloudSyncAgain=false;
 const userId=currentUser.id,snapshot=localCloudSnapshot();
 const {error}=await supabaseClient.from('uniprep_user_data').upsert({user_id:userId,data:snapshot,updated_at:new Date().toISOString()},{onConflict:'user_id'});
 cloudSyncBusy=false;
 if(error){console.error('UniPrep cloud sync failed:',error);authMessage('Cloud sync issue: '+error.message,true)}
 if(cloudSyncAgain)scheduleCloudSave();
}
async function signOutUniPrep(){
 if(!currentUser)return;
 if(!confirm('Sign out of this UniPrep account? Your saved cloud data will remain safe. The account’s local working copy will be cleared from this browser so another account cannot see it.'))return;
 cloudSyncReady=false;clearTimeout(cloudSyncTimer);
 const {error}=await supabaseClient.auth.signOut();
 if(error){cloudSyncReady=true;alert('Could not sign out: '+error.message);return}
 CLOUD_STORAGE_KEYS.forEach(key=>localStorage.removeItem(key));
 currentUser=null;updateAccountArea();location.reload();
}
async function initSupabaseAuth(){
 ensureAuthInterface();setAuthMode('login');updateAccountArea();
 if(!window.supabase?.createClient){showAuthGate('The secure sign-in library did not load. Check your internet connection and refresh UniPrep.',true);return}
 try{supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY)}catch(error){showAuthGate('Could not initialise account services: '+error.message,true);return}
 $('#auth-form').addEventListener('submit',async e=>{
  e.preventDefault();if(authBusy)return;authBusy=true;const email=$('#auth-email').value.trim(),password=$('#auth-password').value;
  $('#auth-submit').disabled=true;authMessage(authMode==='signup'?'Creating your account…':'Signing in…');
  try{
   if(authMode==='recovery'){
    const {data,error}=await supabaseClient.auth.updateUser({password});
    if(error)throw error;
    passwordRecoveryMode=false;$('#auth-email').closest('.field').classList.remove('hidden');
    $('#auth-mode-toggle').classList.remove('hidden');$('#auth-offline').classList.remove('hidden');
    authMessage('Your password has been updated. Reconnecting your account…');
    await activateAccount(data.user||recoveryUser);
   }else if(authMode==='signup'){
    const {data,error}=await supabaseClient.auth.signUp({email,password,options:{emailRedirectTo:window.location.href.split('#')[0]}});
    if(error)throw error;
    if(data.session)await activateAccount(data.user);
    else authMessage('Account created. Check your email for the confirmation link, then return here and sign in.');
   }else{
    const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
    if(error)throw error;
    await activateAccount(data.user);
   }
  }catch(error){authMessage(error.message||'Authentication failed. Please try again.',true)}
  finally{authBusy=false;$('#auth-submit').disabled=false}
 });
 $('#auth-mode-toggle').addEventListener('click',()=>setAuthMode(authMode==='login'?'signup':'login'));
 $('#auth-forgot').addEventListener('click',async()=>{
  const email=$('#auth-email').value.trim();if(!email){authMessage('Enter your email address first, then choose Forgot password.',true);$('#auth-email').focus();return}
  authMessage('Sending password reset email…');
  const {error}=await supabaseClient.auth.resetPasswordForEmail(email,{redirectTo:window.location.href.split('#')[0]});
  authMessage(error?'Could not send the reset email: '+error.message:'If an account exists for that address, a password reset link has been sent.');
 });
 $('#auth-offline').addEventListener('click',()=>{cloudSyncReady=false;currentUser=null;hideAuthGate();updateAccountArea()});
 $('#account-area').addEventListener('click',e=>{
  if(e.target.closest('#account-signout'))signOutUniPrep();
  if(e.target.closest('#account-signin'))showAuthGate('Sign in to connect this UniPrep browser to your account.');
 });
 supabaseClient.auth.onAuthStateChange((event,sessionNow)=>{
  if(event==='PASSWORD_RECOVERY'){recoveryUser=sessionNow?.user||null;showRecoveryForm(recoveryUser)}
  if(event==='SIGNED_OUT'){currentUser=null;cloudSyncReady=false;updateAccountArea()}
 });
 const {data:{session},error}=await supabaseClient.auth.getSession();
 if(error){showAuthGate('Could not check your sign-in session: '+error.message,true);return}
 if(passwordRecoveryMode){showRecoveryForm(session?.user||recoveryUser);return}
 if(session)await activateAccount(session.user);
 else showAuthGate('Sign in, create an account, or continue offline.');
}
initSupabaseAuth();
