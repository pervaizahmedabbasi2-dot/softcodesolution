import{a as se}from"./chunk-3TQVOZSY.js";import{c as H,e as G}from"./chunk-O3NALVAZ.js";import{I as ne,N as oe,ea as E,tc as ie}from"./chunk-T7NLHKGH.js";import{a as h,b as $}from"./chunk-55GY6K5S.js";var Z=["header","meta","person","amounts","verification","footer"],be={header:{key:"header",label:"School Header & Logo",urduHint:"School Name, Uploaded Logo / Monogram, Reg # & Seal",locked:!0},meta:{key:"meta",label:"Document Ref & Dates",urduHint:"Receipt / Challan / DMC Number, Date & Month"},person:{key:"person",label:"Student / Record Particulars",urduHint:"Holder Name, Roll / EMP Code, Class, Guardian & Row Details"},amounts:{key:"amounts",label:"Fee / Table Totals & Breakdown",urduHint:"Payment Channel, Statement Table, Particulars & Net Total",locked:!0},verification:{key:"verification",label:"Barcode & 2D QR Verification",urduHint:"Code-128 Scanner Barcode & 2D QR Security Block"},footer:{key:"footer",label:"Signatory & Footer Notice",urduHint:"Principal / Bursar Sign Line & Verification Note"}},L={schoolName:"SoftCode Premier Academy",campusTagline:"Excellence in Science, Technology & Character Building",registrationNo:"BISE-REG-2026-4410 \xB7 Chartered Campus",address:"Plot 14, Main Margalla Road, Sector F-10/3, Islamabad",phone:"+92 51 9283741",website:"www.softcodeacademy.edu.pk",signatoryTitle:"Principal & Controller of Examinations",monogramInitials:"SPA",headerAccentColor:"#0f172a",currencySymbol:"PKR",defaultPaperWidth:"80mm",thermalDualCopy:!1,autoKickCashDrawer:!1,autoCutThermal:!0,stampLabel:"PAID",footerNote:"Computer-generated official document. Verify barcode or 2D QR at the Campus Accounts Desk.",showLogoCrest:!0,showQrVerification:!0,showBarcodeVerification:!0,logoDataUrl:"",logoPlacement:"top",logoShape:"square",logoSizePx:44,headerAlign:"center",sectionOrder:[...Z],hiddenSections:[],verificationOrder:"barcode_first",challanLogoCorner:"top-right",challanRefLabel:"REF: 2026-OCT",challanDueDateLabel:"10th Oct 2026",challanTuitionLabel:"Monthly Tuition Fee",challanLabLabel:"Science & IT Lab Fund",challanExamLabel:"Exam & Transcripts Fee",challanActivityLabel:"Sports & Activity Fund",challanLeftSignLabel:"Parent / Depositor Sign",challanRightSignLabel:"Bank Teller Stamp & Sign",idCardValidThru:"Mar 2027",idCardBadgeLabel:"Official Gate Card",stickerFooterNote:"Scan with USB / Gate Scanner",dmcExamTitle:"Mid-Term Examination 2026",dmcSessionLabel:"Session 2026-27",salaryMonthLabel:"October 2026",salaryPayModeLabel:"Direct Bank IBFT",tableDefaultFormat:"80mm",tableA4Orientation:"landscape",tableSlipLayout:"voucher_grid",tableShowFieldLogos:!1,tableShowWatermark:!0,tableOverrides:{}};function Q(a){let n=String(a||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(n)?n:""}function q(a){let n=String(a||"").trim();return n&&(/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(n)||/^https?:\/\/[^\s"'<>]+$/i.test(n))?n:""}function ge(a){if(!a||typeof a!="object"||Array.isArray(a))return{};let n={};for(let[e,t]of Object.entries(a)){let o=String(e||"").trim();if(!o||!t||typeof t!="object")continue;let r=t,i={};typeof r.customHeading=="string"&&r.customHeading.trim()&&(i.customHeading=r.customHeading.trim()),(r.defaultFormat==="a4"||r.defaultFormat==="80mm"||r.defaultFormat==="58mm")&&(i.defaultFormat=r.defaultFormat),(r.a4Orientation==="landscape"||r.a4Orientation==="portrait")&&(i.a4Orientation=r.a4Orientation),(r.slipLayout==="voucher_grid"||r.slipLayout==="ledger_row")&&(i.slipLayout=r.slipLayout),typeof r.showFieldLogos=="boolean"&&(i.showFieldLogos=r.showFieldLogos),typeof r.showWatermark=="boolean"&&(i.showWatermark=r.showWatermark),(r.logoPlacement==="left"||r.logoPlacement==="top"||r.logoPlacement==="right")&&(i.logoPlacement=r.logoPlacement),(r.logoShape==="square"||r.logoShape==="circle")&&(i.logoShape=r.logoShape),(r.headerAlign==="left"||r.headerAlign==="center"||r.headerAlign==="right")&&(i.headerAlign=r.headerAlign),(r.stampLabel==="PAID"||r.stampLabel==="VERIFIED"||r.stampLabel==="ORIGINAL"||r.stampLabel==="NONE")&&(i.stampLabel=r.stampLabel),Object.keys(i).length>0&&(n[o]=i)}return n}function O(a,n){let e=a||{},t=new Set(Z),o=Array.isArray(e.sectionOrder)?e.sectionOrder:[],r=[];for(let T of o)t.has(T)&&!r.includes(T)&&r.push(T);for(let T of Z)r.includes(T)||r.push(T);let c=(Array.isArray(e.hiddenSections)?e.hiddenSections:[]).filter(T=>t.has(T)&&!be[T].locked),l=e.logoPlacement==="left"||e.logoPlacement==="right"?e.logoPlacement:"top",u=e.logoShape==="circle"?"circle":"square",d=e.headerAlign==="left"||e.headerAlign==="right"?e.headerAlign:"center",m=e.verificationOrder==="qr_first"||e.verificationOrder==="side_by_side"?e.verificationOrder:"barcode_first",g=e.challanLogoCorner==="top-left"||e.challanLogoCorner==="top-center"?e.challanLogoCorner:"top-right",b=Math.min(84,Math.max(24,Number(e.logoSizePx||L.logoSizePx))),S=["PKR","USD","AED","SAR","GBP"].includes(e.currencySymbol)?e.currencySymbol:"PKR",f=e.tableDefaultFormat==="a4"||e.tableDefaultFormat==="58mm"?e.tableDefaultFormat:"80mm",p=e.tableA4Orientation==="portrait"?"portrait":"landscape",_=e.tableSlipLayout==="ledger_row"?"ledger_row":"voucher_grid";return $(h(h({},L),e),{schoolName:String(e.schoolName||n||L.schoolName),currencySymbol:S,defaultPaperWidth:e.defaultPaperWidth==="58mm"?"58mm":"80mm",thermalDualCopy:!!e.thermalDualCopy,autoKickCashDrawer:!!e.autoKickCashDrawer,autoCutThermal:e.autoCutThermal!==!1,logoDataUrl:Q(e.logoDataUrl),logoPlacement:l,logoShape:u,logoSizePx:b,headerAlign:d,sectionOrder:r,hiddenSections:c,verificationOrder:m,challanLogoCorner:g,challanRefLabel:String(e.challanRefLabel||L.challanRefLabel),challanDueDateLabel:String(e.challanDueDateLabel||L.challanDueDateLabel),challanTuitionLabel:String(e.challanTuitionLabel||L.challanTuitionLabel),challanLabLabel:String(e.challanLabLabel||L.challanLabLabel),challanExamLabel:String(e.challanExamLabel||L.challanExamLabel),challanActivityLabel:String(e.challanActivityLabel||L.challanActivityLabel),challanLeftSignLabel:String(e.challanLeftSignLabel||L.challanLeftSignLabel),challanRightSignLabel:String(e.challanRightSignLabel||L.challanRightSignLabel),idCardValidThru:String(e.idCardValidThru||L.idCardValidThru),idCardBadgeLabel:String(e.idCardBadgeLabel||L.idCardBadgeLabel),stickerFooterNote:String(e.stickerFooterNote||L.stickerFooterNote),dmcExamTitle:String(e.dmcExamTitle||L.dmcExamTitle),dmcSessionLabel:String(e.dmcSessionLabel||L.dmcSessionLabel),salaryMonthLabel:String(e.salaryMonthLabel||L.salaryMonthLabel),salaryPayModeLabel:String(e.salaryPayModeLabel||L.salaryPayModeLabel),tableDefaultFormat:f,tableA4Orientation:p,tableSlipLayout:_,tableShowFieldLogos:!!e.tableShowFieldLogos,tableShowWatermark:e.tableShowWatermark!==!1,tableOverrides:ge(e.tableOverrides)})}function V(a,n,e){let t=O(a),o=String(n||"").trim().replace(/_single_record$/,""),r=String(e||"").trim().replace(/_single_record$/,""),i=t.tableOverrides||{},c=o&&i[o]||r&&i[r]||void 0,l=c?$(h({},t),{logoPlacement:c.logoPlacement||t.logoPlacement,logoShape:c.logoShape||t.logoShape,headerAlign:c.headerAlign||t.headerAlign,stampLabel:c.stampLabel||t.stampLabel,tableDefaultFormat:c.defaultFormat||t.tableDefaultFormat,tableA4Orientation:c.a4Orientation||t.tableA4Orientation,tableSlipLayout:c.slipLayout||t.tableSlipLayout,tableShowFieldLogos:typeof c.showFieldLogos=="boolean"?c.showFieldLogos:t.tableShowFieldLogos,tableShowWatermark:typeof c.showWatermark=="boolean"?c.showWatermark:t.tableShowWatermark}):t;return{branding:l,defaultFormat:l.tableDefaultFormat,a4Orientation:l.tableA4Orientation,slipLayout:l.tableSlipLayout,showFieldLogos:l.tableShowFieldLogos,showWatermark:l.tableShowWatermark,customHeading:c?.customHeading?c.customHeading:"",hasOverride:!!(c&&Object.keys(c).length>0)}}var xe=[{id:"thermal_receipt",title:"Thermal Fee Receipt (POS Slip)",urduHint:"80mm / 58mm Thermal Roll",paperBadge:"80mm / 58mm Roll",machineType:"Thermal Receipt Printer (USB / Wi-Fi / Bluetooth)",usedFor:"Instant counter fee receipt when a student pays via Cash, JazzCash, EasyPaisa, or Raast.",printedFrom:"Accountant Collect Fee Counter \xB7 Fee Payment Modal \xB7 Gateway Transactions",sampleCode:"CH-2026-1001"},{id:"bank_challan",title:"3-Copy Bank Fee Challan",urduHint:"Bank \xB7 School \xB7 Student Copy",paperBadge:"A4 Landscape",machineType:"A4 Laser / Inkjet Office Printer (or Save PDF)",usedFor:"For paying monthly and admission fees at partner bank counters (Meezan, HBL, 1Bill, or Raast).",printedFrom:"Students Table (Printer icon) \xB7 Admissions \xB7 Fees & Finance Tab",sampleCode:"CH-2026-1001"},{id:"id_card",title:"Student & Staff Gate ID Card",urduHint:"Barcode + 2D QR Gate Badge",paperBadge:"CR80 / A4 Cutout",machineType:"A4 Printer (Cutout / Lamination) or PVC Card Printer",usedFor:"For 1-second student and staff gate attendance scanning and campus security verification.",printedFrom:"Students Dossier \xB7 Teachers/Staff Hub \xB7 Attendance Verification Hub",sampleCode:"STU-1001"},{id:"barcode_stickers",title:"Barcode Sticker Labels Sheet",urduHint:"3-Column Self-Adhesive Grid",paperBadge:"A4 Portrait Grid",machineType:"A4 Laser / Inkjet Printer (A4 Sticker Paper)",usedFor:"Self-adhesive STU-, EMP-, and CH- barcode labels for notebooks, ID cards, library books, and folders.",printedFrom:"Printer & Scanner Terminal -> Student Stickers / Staff EMP Stickers",sampleCode:"STU-1001"},{id:"result_dmc",title:"Official Exam Result Card (DMC)",urduHint:"Subject Marks, GPA & Rank",paperBadge:"A4 Portrait",machineType:"A4 Laser / Inkjet Office Printer (or WhatsApp PDF)",usedFor:"For issuing term-wise or annual official exam transcripts (DMC) to parents and academic archives.",printedFrom:"Examinations & Grades Tab \xB7 Student Portal Academics \xB7 Reports",sampleCode:"DMC-2026-1001"},{id:"salary_slip",title:"Staff & Faculty Monthly Salary Slip",urduHint:"Pay, Allowances & Deductions",paperBadge:"A4 Portrait",machineType:"A4 Laser / Inkjet Office Printer (or Save PDF)",usedFor:"For issuing monthly salary, allowances, and deduction statements to faculty and staff.",printedFrom:"Teachers & Staff Payroll Tab \xB7 Finance Arrears & Salary Reports",sampleCode:"PAY-2026-301"},{id:"table_statement",title:"School Tables & Row Action Slips",urduHint:"80mm Rasheed \xB7 58mm Roll \xB7 WhatsApp",paperBadge:"80mm / 58mm / WhatsApp",machineType:"Thermal Receipt Printer (80mm / 58mm) & WhatsApp Share",usedFor:"Universal POS Rasheed & WhatsApp dispatch layout for all 65 school table categories \u2014 supports 80mm Rasheed, 58mm Roll, and WhatsApp.",printedFrom:"Every School Table Toolbar (Statement & Print) \xB7 Every Row Actions (Print)",sampleCode:"STM-2026-101"}];function s(a){return String(a??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function B(a){let n=String(a||"").trim();return/^#[0-9a-fA-F]{6}$/.test(n)?n:"#0f172a"}function M(a,n="PKR"){let e=Number(a||0);return Number.isFinite(e)?n==="PKR"?e.toLocaleString("en-PK"):e.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"0"}function W(a,n,e,t,o=6){let r=Q(a.logoDataUrl),i=a.logoShape==="circle"?"9999px":`${o}px`;return r?`<img src="${r}" alt="Logo" style="width:${e}px;height:${e}px;object-fit:contain;border-radius:${i};overflow:hidden;flex-shrink:0;" />`:a.showLogoCrest?`<div style="width:${e}px;height:${e}px;border-radius:${i};background:${n};color:#fff;font-weight:900;font-size:${t}px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${s((a.monogramInitials||"SC").slice(0,4))}</div>`:""}function Se(a,n){let e=O(n),t=e.currencySymbol||"PKR",o=B(e.headerAccentColor),r=Array.isArray(a.feeItems)&&a.feeItems.length>0?a.feeItems.map(A=>({label:String(A.label||"Fee Item"),amount:Math.max(0,Number(A.amount||0))})):[{label:e.challanTuitionLabel||"Monthly Tuition Fee",amount:Math.max(0,Number(a.tuitionFee||0))},...Number(a.labFee||0)>0?[{label:e.challanLabLabel||"Science & IT Lab Fund",amount:Number(a.labFee)}]:[],...Number(a.examFee||0)>0?[{label:e.challanExamLabel||"Exam & Transcripts Fee",amount:Number(a.examFee)}]:[],...Number(a.activityFee||0)>0?[{label:e.challanActivityLabel||"Sports & Activity Fund",amount:Number(a.activityFee)}]:[]],i=r.reduce((A,k)=>A+Number(k.amount||0),0),c=Math.max(0,Number(a.previousArrears||0)),l=Math.max(0,Number(a.discountAmount||0)),u=Math.max(0,Number(a.paidAmount||0)),d=typeof a.balanceDue=="number"&&Number.isFinite(a.balanceDue)?Math.max(0,a.balanceDue):Math.max(0,i+c-l-u),m=Math.max(0,Number(a.lateFine||0)),g=d+m,b=e.showBarcodeVerification?G(a.challanNo,28,"#0f172a"):"",y=a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`CHALLAN:${a.challanNo}|NAME:${a.studentName}|ROLL:${a.rollNo}|DUE:${t} ${d}|STATUS:${a.statusLabel}`,S=e.showQrVerification?H(y,50,o,2,"M"):"",f=Math.min(46,Math.max(24,Math.round(e.logoSizePx*.72))),p=W(e,o,f,10,6),_=new Set(e.hiddenSections),T=e.challanLogoCorner||"top-right",v=e.challanRefLabel||a.issueMonth,w=r.map(A=>`<tr><td>${s(A.label)}</td><td class="right mono">${M(A.amount,t)}</td></tr>`).join(""),P=["Student Copy","School Copy","Bank Branch Copy"].map(A=>{let R={header:T==="top-center"?`<div class="copy-top" style="border-bottom: 2px solid ${o};">
            <div style="text-align:center;">
              ${p?`<div style="margin-bottom:4px;display:flex;justify-content:center;">${p}</div>`:""}
              <div class="school-name">${s(e.schoolName)}</div>
              <div class="school-meta">${s(e.registrationNo)} \xB7 ${s(e.phone)}</div>
            </div>
            <div class="copy-tag-row">
              <span class="copy-badge" style="background:${o};">${s(A)}</span>
              <span class="ref-mono">${s(v)}</span>
            </div>
          </div>`:T==="top-left"?`<div class="copy-top" style="border-bottom: 2px solid ${o};">
              <div class="brand-row">
                ${p}
                <div class="brand-txt" style="flex:1;min-width:0;">
                  <div class="school-name">${s(e.schoolName)}</div>
                  <div class="school-meta">${s(e.registrationNo)}</div>
                </div>
              </div>
              <div class="copy-tag-row">
                <span class="copy-badge" style="background:${o};">${s(A)}</span>
                <span class="ref-mono">${s(v)}</span>
              </div>
            </div>`:`<div class="copy-top" style="border-bottom: 2px solid ${o};">
              <div class="copy-tag-row" style="margin-top:0;align-items:flex-start;gap:8px;">
                <div style="flex:1;min-width:0;">
                  <span class="copy-badge" style="background:${o};">${s(A)}</span>
                  <div class="school-name" style="margin-top:5px;">${s(e.schoolName)}</div>
                  <div class="school-meta">${s(e.registrationNo)}</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex-shrink:0;">
                  <span class="ref-mono">${s(v)}</span>
                  ${p}
                </div>
              </div>
            </div>`,meta:`
          <div class="bank-box">
            <div class="bank-title">${s(a.bankName)}${a.bankBranchName?` (${s(a.bankBranchName)})`:""} \xB7 Code ${s(a.branchCode)}</div>
            <div><strong>A/C Title:</strong> ${s(a.accountTitle)}</div>
            <div class="mono"><strong>A/C #:</strong> ${s(a.accountNumber)}</div>
            <div class="mono"><strong>IBAN:</strong> ${s(a.iban)}</div>
            ${a.oneBillId?`<div class="mono"><strong>1Bill ID:</strong> ${s(a.oneBillId)}</div>`:""}
            ${a.raastId?`<div class="mono"><strong>Raast:</strong> ${s(a.raastId)}</div>`:""}
          </div>`,person:`
          <table class="meta-tbl">
            <tr><td>Challan #</td><td class="mono bold">${s(a.challanNo)}</td></tr>
            <tr><td>Student</td><td class="bold">${s(a.studentName)}</td></tr>
            <tr><td>Guardian</td><td>${s(a.guardianName)}</td></tr>
            <tr><td>Class / Roll</td><td class="bold">${s(a.grade)} \xB7 #${s(a.rollNo)}</td></tr>
            <tr><td>Due Date</td><td class="bold due">${s(a.dueDate||e.challanDueDateLabel)}</td></tr>
          </table>`,amounts:`
          <div>
            <table class="fee-tbl">
              <thead><tr><th>Particulars</th><th class="right">${s(t)}</th></tr></thead>
              <tbody>
                ${w}
                ${c>0?`<tr><td>Previous Arrears</td><td class="right mono">+${M(c,t)}</td></tr>`:""}
                ${l>0?`<tr><td>Concession / Scholarship</td><td class="right mono">-${M(l,t)}</td></tr>`:""}
                ${u>0?`<tr><td>Already Paid / Credited</td><td class="right mono">-${M(u,t)}</td></tr>`:""}
              </tbody>
            </table>
            <div class="totals" style="border-color:${o};">
              <div class="tot-row"><span>Payable Within Due Date</span><span class="mono bold">${s(t)} ${M(d,t)}</span></div>
              <div class="tot-row late"><span>After Due Date (+${M(m,t)})</span><span class="mono bold">${s(t)} ${M(g,t)}</span></div>
            </div>
            ${e.stampLabel!=="NONE"?`<div class="stamp-inline">${s(a.statusLabel==="PAID"?"PAID / CLEARED":a.statusLabel==="PARTIAL"?"PARTIAL BALANCE":e.stampLabel)}</div>`:""}
          </div>`,verification:!b&&!S?"":e.verificationOrder==="qr_first"?`<div class="codes">
              ${S?`<div class="qr">${S}</div>`:""}
              ${b?`<div class="bar">${b}<div class="code-txt">${s(a.challanNo)}</div></div>`:""}
            </div>`:`<div class="codes">
            ${b?`<div class="bar">${b}<div class="code-txt">${s(a.challanNo)}</div></div>`:""}
            ${S?`<div class="qr">${S}</div>`:""}
          </div>`,footer:`
          <div class="bottom-block">
            <div class="signs">
              <div><div class="line"></div><span>${s(e.challanLeftSignLabel||"Parent / Depositor Sign")}</span></div>
              <div><div class="line"></div><span>${s(e.challanRightSignLabel||"Bank Teller Stamp & Sign")}</span></div>
            </div>
            <div class="foot">${s(e.footerNote)}</div>
          </div>`};return`<div class="copy-col">${e.sectionOrder.filter(N=>!_.has(N)).map(N=>R[N]||"").join(`
`)}</div>`}).join("");return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>3-Copy Bank Fee Challan - ${s(a.challanNo)}</title>
  <style>
    @page { size: A4 landscape; margin: 7mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; font-size: 10px; }
    .sheet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; width: 100%; }
    .copy-col { border: 1px solid #cbd5e1; border-right: 1.5px dashed #64748b; padding: 8px 10px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-height: 190mm; }
    .copy-col:last-child { border-right: 1px solid #cbd5e1; }
    .copy-top { padding-bottom: 6px; }
    .brand-row { display: flex; align-items: center; gap: 7px; }
    .school-name { font-size: 11px; font-weight: 900; text-transform: uppercase; line-height: 1.15; }
    .school-meta { font-size: 8.5px; color: #475569; }
    .copy-tag-row { display: flex; justify-content: space-between; align-items: center; margin-top: 5px; }
    .copy-badge { color: #fff; font-size: 8.5px; font-weight: 900; text-transform: uppercase; padding: 2px 7px; border-radius: 3px; letter-spacing: 0.4px; }
    .ref-mono { font-family: monospace; font-size: 8.5px; font-weight: 800; color: #334155; }
    .bank-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 5px 7px; font-size: 9px; line-height: 1.35; }
    .bank-title { font-weight: 900; text-transform: uppercase; color: #0f172a; margin-bottom: 2px; }
    .meta-tbl, .fee-tbl { width: 100%; border-collapse: collapse; margin-bottom: 4px; font-size: 9.5px; }
    .meta-tbl td { padding: 2px 0; border-bottom: 1px dotted #e2e8f0; }
    .meta-tbl td:last-child { text-align: right; }
    .fee-tbl th { text-align: left; font-size: 8.5px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #cbd5e1; padding: 3px 0; }
    .fee-tbl td { padding: 3px 0; border-bottom: 1px solid #f1f5f9; }
    .right { text-align: right !important; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 800; }
    .due { color: #b91c1c; }
    .totals { border: 1.5px solid #0f172a; border-radius: 4px; padding: 5px 7px; background: #f8fafc; }
    .tot-row { display: flex; justify-content: space-between; font-size: 10px; }
    .tot-row.late { color: #b91c1c; font-size: 9px; margin-top: 2px; }
    .stamp-inline { margin-top: 5px; display: inline-block; border: 1px solid #0f172a; padding: 1px 6px; font-size: 8px; font-weight: 900; letter-spacing: 0.8px; }
    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; text-align: center; font-size: 8px; color: #475569; margin-bottom: 4px; }
    .signs .line { height: 18px; border-bottom: 1px solid #64748b; margin-bottom: 2px; }
    .codes { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .bar { flex: 1; min-width: 0; text-align: left; }
    .code-txt { font-family: monospace; font-size: 8.5px; font-weight: 900; letter-spacing: 0.8px; }
    .foot { font-size: 7.5px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <div class="sheet">${P}</div>
</body>
</html>`}function re(a,n,e){let t=n.showBarcodeVerification!==!1?G(a.code,28,"#0f172a"):"",o=n.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`ID:${a.code}|NAME:${a.holderName}|SCHOOL:${n.schoolName}|VALID:${a.validThrough}`,66,e,2,"M"):"",r=Q(n.logoDataUrl),i=n.logoShape==="circle"?"9999px":"4px",c=n.logoShape==="circle"?"9999px":"5px",l=r?`<img src="${r}" alt="Logo" style="width:26px;height:26px;object-fit:contain;border-radius:${i};overflow:hidden;background:#fff;padding:1px;flex-shrink:0;" />`:n.showLogoCrest?`<div class="crest" style="border-radius:${c};">${s((n.monogramInitials||"SC").slice(0,4))}</div>`:"",u=n.logoPlacement==="right"?"row-reverse":"row",d=n.logoPlacement==="right"?"right":"left",m=q(a.photoDataUrl),g=m?`<img src="${s(m)}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block;" />`:s(a.initials);return`
    <div class="card-pair">
      <div class="card">
        <div class="card-head" style="flex-direction:${u};">
          ${l}
          <div style="flex:1;text-align:${d};min-width:0;">
            <div class="h-title">${s(n.schoolName)}</div>
            <div class="h-sub">${s(a.campusBranch)} \xB7 ${s(a.cardTypeLabel||n.idCardBadgeLabel||"Official Gate Card")}</div>
          </div>
        </div>
        <div class="front-body">
          <div class="avatar">${g}</div>
          <div class="info">
            <div class="holder">${s(a.holderName)}</div>
            <div><strong>Class / Dept:</strong> ${s(a.roleOrGrade)}</div>
            <div><strong>ID Code:</strong> <span class="mono">${s(a.code)}</span></div>
            <div><strong>Guardian / Unit:</strong> ${s(a.guardianOrDept)}</div>
            <div><strong>Valid Thru:</strong> ${s(a.validThrough||n.idCardValidThru)}${a.bloodGroup?` \xB7 <strong>Blood:</strong> ${s(a.bloodGroup)}`:""}</div>
          </div>
        </div>
        <div class="front-foot">
          <div class="bar-box">${t}</div>
          <div class="sign">${s(n.signatoryTitle)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <div class="h-title">EMERGENCY &amp; VERIFICATION DETAILS</div>
            <div class="h-sub">${s(n.registrationNo)}</div>
          </div>
        </div>
        <div class="back-body">
          <div>
            <div><strong>Campus Address:</strong> ${s(n.address)}</div>
            <div><strong>Emergency Helpline:</strong> ${s(a.phone||n.phone)}</div>
            ${a.issueDate?`<div><strong>Issued On:</strong> ${s(a.issueDate)}</div>`:""}
            <div><strong>Portal:</strong> ${s(n.website)}</div>
            <div style="margin-top:4px; color:#475569;">Scan Code-128 or 2D QR at campus gate to mark attendance. If found, return to Campus Office.</div>
          </div>
          <div>${o}</div>
        </div>
        <div class="back-foot">${s(n.footerNote)}</div>
      </div>
    </div>`}function le(a){return`
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #fff; }
    .sheet-hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dashed #94a3b8; padding-bottom: 6px; margin-bottom: 8mm; font-size: 10px; color: #475569; }
    .wrap { display: flex; flex-direction: column; gap: 8mm; }
    .card-pair { display: flex; flex-wrap: wrap; gap: 10mm; justify-content: flex-start; padding-bottom: 6mm; border-bottom: 1px dashed #cbd5e1; page-break-inside: avoid; }
    .card { width: 85.6mm; height: 54mm; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid; }
    .card-head { background: ${a}; color: #fff; padding: 6px 10px; display: flex; align-items: center; gap: 7px; }
    .crest { width: 24px; height: 24px; border-radius: 5px; background: rgba(255,255,255,0.18); font-weight: 900; font-size: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .h-title { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .h-sub { font-size: 7.5px; opacity: 0.85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .front-body { padding: 7px 10px; display: flex; align-items: center; gap: 9px; flex: 1; }
    .avatar { width: 42px; height: 48px; border-radius: 6px; border: 1.5px solid ${a}; background: #f1f5f9; overflow: hidden; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 14px; color: ${a}; flex-shrink: 0; }
    .info { flex: 1; min-width: 0; font-size: 8.5px; line-height: 1.35; }
    .holder { font-size: 11px; font-weight: 900; color: #0f172a; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mono { font-family: monospace; font-weight: 800; }
    .front-foot { border-top: 1px solid #e2e8f0; padding: 4px 10px; display: flex; align-items: center; justify-content: space-between; background: #f8fafc; }
    .bar-box { width: 52mm; }
    .sign { font-size: 7px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: right; }
    .back-body { padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: 1; font-size: 8px; line-height: 1.45; }
    .back-foot { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 4px 10px; font-size: 7.5px; text-align: center; color: #475569; }
  `}function Ce(a,n){let e=O(n),t=B(e.headerAccentColor);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Gate ID Card - ${s(a.code)}</title>
  <style>${le(t)}</style>
</head>
<body>
  <div class="wrap">${re(a,e,t)}</div>
</body>
</html>`}function we(a,n){let e=O(n),t=B(e.headerAccentColor),o=(a||[]).map(r=>re(r,e,t)).join(`
`);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bulk CR80 Gate ID Cards - ${s(e.schoolName)}</title>
  <style>${le(t)}</style>
</head>
<body>
  <div class="sheet-hdr">
    <strong>${s(e.schoolName)} \u2014 Bulk CR80 Gate ID Card Sheet (${a.length} Cards \xB7 Front &amp; Back)</strong>
    <span>Cut along dashed lines &amp; laminate</span>
  </div>
  <div class="wrap">${o}</div>
</body>
</html>`}function ke(a,n){let e=O(n),t=B(e.headerAccentColor),o=a.subjects.reduce((C,N)=>C+Number(N.maxMarks||0),0),r=a.subjects.reduce((C,N)=>C+Number(N.obtainedMarks||0),0),i=o>0?r/o*100:0,c=(Math.round(i*100)/100).toFixed(2).replace(/\.00$/,""),l=Number(a.passingPercent??40),u=a.subjects.filter(C=>{let N=Number(C.maxMarks||0),I=Number(C.obtainedMarks||0),D=N>0?I/N*100:0;return String(C.grade||"").trim().toUpperCase()==="F"||D<l}).length,d=a.resultStatus?String(a.resultStatus).toUpperCase():i<l||u>=2?"FAIL \xB7 DETAINED":u===1?"COMPARTMENT":"PASS",m=d.includes("FAIL")?"Fail":d.includes("COMPARTMENT")?"Compartment":"Pass",g=String(a.positionLabel||a.classRank||"Evaluated").trim(),b=i>=90?"A+":i>=80?"A":i>=70?"B":i>=60?"C":i>=50?"D":"F",y=q(a.photoDataUrl),S=s((a.initials||a.studentName||"ST").trim().split(/\s+/).slice(0,2).map(C=>C[0]||"").join("").toUpperCase()||"ST"),f=a.controllerTitle||e.signatoryTitle||"Controller of Examinations",p=a.congratulationNote||a.principalRemarks||(m==="Pass"?`Congratulations! You have secured ${g} Position in ${a.grade} (${a.examTitle||e.dmcExamTitle}).`:"Candidate is advised to meet the Class In-Charge & Academic Directorate for improvement review."),_=e.showQrVerification?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`DMC:${a.dmcNo}|ROLL:${a.rollNo}|SCORE:${r}/${o}|PCT:${c}%|RES:${d}`,64,t,2,"M"):"",T=e.showBarcodeVerification?G(a.dmcNo,24,"#0f172a"):"",v=W(e,t,Math.max(52,e.logoSizePx),16,10),w=new Set(e.hiddenSections),x=`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;flex-shrink:0;">
    <path d="M6 4H18V9C18 12.3137 15.3137 15 12 15C8.68629 15 6 12.3137 6 9V4Z" fill="#f59e0b" stroke="#fde68a" stroke-width="1.4"/>
    <path d="M6 6H3.5C3.5 9.5 4.5 11 6 11" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M18 6H20.5C20.5 9.5 19.5 11 18 11" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M12 15V18.5M8.5 21H15.5M9.5 18.5H14.5" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,P=a.subjects.map(C=>{let I=Number(C.maxPractical||0)>0||Number(C.practicalMarks||0)>0?Number(C.practicalMarks||0):null,D=C.theoryMarks!==void 0?Number(C.theoryMarks):I!==null?Math.max(0,Number(C.obtainedMarks||0)-I):Number(C.obtainedMarks||0);return`
      <tr>
        <td class="bold" style="text-align:left;">${s(C.subject)}</td>
        <td class="center mono">${D}</td>
        <td class="center mono">${I!==null?I:"--"}</td>
        <td class="center mono bold">${C.obtainedMarks} <span style="color:#64748b;font-weight:600;font-size:10px;">/ ${C.maxMarks}</span></td>
        <td class="center bold">${s(C.grade)}${C.remarks?` \xB7 <span style="font-weight:600;color:#475569;">${s(C.remarks)}</span>`:""}</td>
      </tr>`}).join(""),k={header:`
      <div style="text-align:center;padding-bottom:6px;">
        ${e.logoPlacement==="top"?`<div style="text-align:${e.headerAlign};width:100%;">
        ${v?`<div style="margin-bottom:6px;display:flex;justify-content:${e.headerAlign==="left"?"flex-start":e.headerAlign==="right"?"flex-end":"center"};">${v}</div>`:""}
        <div class="school">${s(e.schoolName)}</div>
        <div class="exam-sub">${s(a.examTitle||e.dmcExamTitle)}</div>
        <div class="tag">${s(e.campusTagline)} \xB7 ${s(e.registrationNo)}</div>
      </div>`:`<div class="header">
        <div class="h-left" style="flex-direction:${e.logoPlacement==="right"?"row-reverse":"row"};flex:1;justify-content:center;">
          ${v}
          <div style="text-align:center;">
            <div class="school">${s(e.schoolName)}</div>
            <div class="exam-sub">${s(a.examTitle||e.dmcExamTitle)}</div>
            <div class="tag">${s(e.campusTagline)} \xB7 ${s(e.registrationNo)}</div>
          </div>
        </div>
      </div>`}
        <div style="margin-top:8px;">
          <span class="result-pill">Result Card</span>
        </div>
      </div>`,meta:`
      <div style="display:flex;justify-content:space-between;align-items:center;border:1px solid #cbd5e1;border-radius:6px;padding:5px 12px;font-size:10px;background:#f8fafc;">
        <div class="mono bold">DMC #: ${s(a.dmcNo)}</div>
        <div>Session: <strong>${s(a.session||e.dmcSessionLabel)}</strong></div>
        ${a.branchName?`<div>Campus: <strong>${s(a.branchName)}</strong></div>`:""}
        ${a.attendancePercent?`<div>Attendance: <strong>${s(a.attendancePercent)}</strong></div>`:""}
        <div>Helpline: <strong>${s(e.phone)}</strong></div>
      </div>`,person:`
      <div class="person-card">
        <div class="stu-lines">
          <div class="stu-line"><span class="lbl">Name:</span><span class="val bold">${s(a.studentName)}</span></div>
          <div class="stu-line"><span class="lbl">Father's Name:</span><span class="val">${s(a.guardianName)}</span></div>
          <div class="stu-line"><span class="lbl">Roll No:</span><span class="val mono bold">${s(a.rollNo)}</span></div>
          <div class="stu-line"><span class="lbl">Class / Program:</span><span class="val bold">${s(a.grade)}</span></div>
          <div class="stu-line"><span class="lbl">Session:</span><span class="val">${s(a.session||e.dmcSessionLabel)}</span></div>
        </div>
        <div class="photo-box">
          ${y?`<img src="${s(y)}" alt="${s(a.studentName)}" />`:`<div class="photo-init">${S}</div>`}
        </div>
      </div>`,amounts:`
      <div>
        <div class="ribbon">
          <div class="rib-item">Result:&nbsp;<strong>${s(m)}</strong></div>
          <div class="rib-trophy">${x}</div>
          <div class="rib-item">Position:&nbsp;<strong>${s(g)}</strong></div>
        </div>
        <table class="marks-tbl">
          <thead>
            <tr>
              <th style="text-align:left;">Subject</th>
              <th class="center">Theory Marks</th>
              <th class="center">Practical Marks</th>
              <th class="center">Total Marks</th>
              <th class="center">Remarks</th>
            </tr>
          </thead>
          <tbody>${P}</tbody>
          <tfoot>
            <tr class="grand-row">
              <td class="bold" style="text-align:center;">Grand Total</td>
              <td colspan="2" class="center mono bold" style="font-size:13px;">${r} / ${o}</td>
              <td colspan="2" class="center bold" style="font-size:12px;">Percentage: ${c}% &nbsp;\xB7&nbsp; Grade: ${s(b)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="note-row">
          <div class="note-box">
            <div style="font-weight:900;font-style:italic;text-decoration:underline;margin-bottom:2px;color:${t};">Note:</div>
            <div style="font-style:italic;color:#1e293b;line-height:1.45;">${s(p)}</div>
          </div>
        </div>
      </div>`,verification:!T&&!_?"":e.verificationOrder==="qr_first"?`<div style="display:flex;align-items:center;justify-content:center;gap:20px;padding:4px 0;">
          ${_?`<div>${_}</div>`:""}
          ${T?`<div style="text-align:center;">${T}<div class="mono" style="font-size:9px;margin-top:2px;">${s(a.dmcNo)}</div></div>`:""}
        </div>`:`<div style="display:flex;align-items:center;justify-content:center;gap:20px;padding:4px 0;">
        ${T?`<div style="text-align:center;">${T}<div class="mono" style="font-size:9px;margin-top:2px;">${s(a.dmcNo)}</div></div>`:""}
        ${_?`<div>${_}</div>`:""}
      </div>`,footer:`
      <div>
        <div class="foot-sign">
          <div class="sig-box"><div class="sig-line"></div><strong>Class In-Charge</strong></div>
          <div class="sig-box"><div class="sig-line"></div><strong>${s(f)}</strong><div style="font-size:9px;color:#475569;">${s(e.schoolName)}</div></div>
        </div>
        <div style="text-align:center; font-size:9px; color:#64748b; margin-top:8px;">${s(e.footerNote)}</div>
      </div>`},R=e.sectionOrder.filter(C=>!w.has(C)).map(C=>k[C]||"").join(`
`);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Official Result Card - ${s(a.rollNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #0f172a; background: #fff; font-size: 11px; }
    .frame { border: 3px double ${t}; border-radius: 10px; padding: 16px 18px; min-height: 268mm; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
    .header { display: flex; justify-content: center; align-items: center; }
    .h-left { display: flex; align-items: center; gap: 14px; }
    .school { font-size: 20px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: ${t}; }
    .exam-sub { font-size: 13px; font-weight: 800; color: #1e293b; margin-top: 2px; }
    .tag { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 9.5px; color: #475569; margin-top: 2px; }
    .result-pill { display: inline-block; background: ${t}; color: #fff; font-size: 14px; font-weight: 900; letter-spacing: 0.6px; padding: 4px 26px; border-radius: 7px; }
    .person-card { display: flex; align-items: center; justify-content: space-between; gap: 16px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; background: #fcfdff; }
    .stu-lines { flex: 1; display: grid; gap: 4px; }
    .stu-line { display: grid; grid-template-columns: 125px 1fr; gap: 8px; font-size: 12px; }
    .stu-line .lbl { color: #334155; font-weight: 700; }
    .stu-line .val { color: #0f172a; }
    .photo-box { width: 96px; height: 112px; border: 2px solid #94a3b8; border-radius: 6px; overflow: hidden; background: #f8fafc; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .photo-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .photo-init { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 24px; font-weight: 900; color: ${t}; }
    .ribbon { display: flex; align-items: center; justify-content: space-between; background: ${t}; color: #fff; border-radius: 6px; padding: 6px 18px; margin-bottom: 10px; font-size: 14px; }
    .rib-item { display: flex; align-items: center; }
    .rib-trophy { display: flex; align-items: center; justify-content: center; }
    .marks-tbl { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .marks-tbl th { background: #e2e8f0; color: #0f172a; padding: 7px 8px; font-size: 10px; font-weight: 900; text-transform: uppercase; border: 1px solid #94a3b8; }
    .marks-tbl td { border: 1px solid #cbd5e1; padding: 7px 8px; font-size: 11px; }
    .grand-row td { background: #e0f2fe; border-top: 2px solid ${t}; border-bottom: 2px solid ${t}; color: #0f172a; padding: 8px; }
    .right { text-align: right !important; }
    .center { text-align: center !important; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 800; }
    .note-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 6px; }
    .note-box { flex: 1; background: #f8fafc; border-left: 3px solid ${t}; padding: 7px 11px; font-size: 11px; border-radius: 0 6px 6px 0; }
    .foot-sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10px; padding-top: 8px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .sig-box { width: 200px; text-align: center; font-size: 10px; }
    .sig-line { height: 28px; border-bottom: 1.5px solid #0f172a; margin-bottom: 4px; }
  </style>
</head>
<body>
  <div class="frame">
    ${R}
  </div>
</body>
</html>`}function Te(a,n){let e=O(n),t=e.currencySymbol||"PKR",o=B(e.headerAccentColor),r=Number(a.basicPay||0)+Number(a.houseAllowance||0)+Number(a.medicalAllowance||0),i=Number(a.taxDeduction||0)+Number(a.advanceDeduction||0),c=r-i,l=e.showQrVerification?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`PAY:${a.slipNo}|EMP:${a.empCode}|NET:${t} ${c}|MONTH:${a.payMonth}`,62,o,2,"M"):"",u=e.showBarcodeVerification?G(a.empCode,26,"#0f172a"):"",d=W(e,o,Math.min(54,e.logoSizePx),13,6),m=new Set(e.hiddenSections),b={header:`
      <div>
        ${e.logoPlacement==="top"?`<div style="text-align:${e.headerAlign};border-bottom:2px solid ${o};padding-bottom:10px;">
        ${d?`<div style="margin-bottom:6px;">${d}</div>`:""}
        <div class="school">${s(e.schoolName)}</div>
        <div class="sub">${s(e.address)} \xB7 ${s(e.phone)}</div>
      </div>`:`<div class="hdr" style="flex-direction:${e.logoPlacement==="right"?"row-reverse":"row"};">
        ${d}
        <div style="flex:1;text-align:${e.logoPlacement==="right"?"right":"left"};">
          <div class="school">${s(e.schoolName)}</div>
          <div class="sub">${s(e.address)} \xB7 ${s(e.phone)}</div>
        </div>
      </div>`}
        <div class="banner">
          <span>OFFICIAL MONTHLY SALARY DISBURSEMENT SLIP</span>
          <span>${s(a.payMonth||e.salaryMonthLabel)}${a.statusLabel?` \xB7 ${s(a.statusLabel)}`:""}</span>
        </div>
      </div>`,meta:`
      <div style="display:flex;justify-content:space-between;border:1px solid #e2e8f0;background:#f8fafc;padding:6px 10px;font-size:10px;">
        <span class="mono bold">Slip #: ${s(a.slipNo)}</span>
        <span>Pay Period: <strong>${s(a.payMonth||e.salaryMonthLabel)}</strong></span>
        <span>Mode: <strong>${s(a.paymentMode||e.salaryPayModeLabel)}</strong></span>
      </div>`,person:`
      <div class="grid">
        <div class="row"><span>Employee Name</span><span class="bold">${s(a.employeeName)}</span></div>
        <div class="row"><span>EMP Gate Code</span><span class="mono bold">${s(a.empCode)}</span></div>
        <div class="row"><span>Designation</span><span>${s(a.designation)}</span></div>
        <div class="row"><span>Department</span><span>${s(a.department)}</span></div>
        <div class="row"><span>Bank Account</span><span class="mono">${s(a.bankAccount)}</span></div>
      </div>`,amounts:`
      <div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>Earnings</th><th class="right">${s(t)}</th></tr></thead>
            <tbody>
              <tr><td>Basic Monthly Salary</td><td class="right mono">${M(a.basicPay,t)}</td></tr>
              <tr><td>House Rent Allowance</td><td class="right mono">${M(a.houseAllowance,t)}</td></tr>
              <tr><td>Medical &amp; Conveyance</td><td class="right mono">${M(a.medicalAllowance,t)}</td></tr>
              <tr><td class="bold">Gross Earnings</td><td class="right mono bold">${M(r,t)}</td></tr>
            </tbody>
          </table>
          <table>
            <thead><tr><th>Deductions</th><th class="right">${s(t)}</th></tr></thead>
            <tbody>
              <tr><td>Income Tax / WHT</td><td class="right mono">${M(a.taxDeduction,t)}</td></tr>
              <tr><td>Advance / Leave Recovery</td><td class="right mono">${M(a.advanceDeduction,t)}</td></tr>
              <tr><td>&nbsp;</td><td>&nbsp;</td></tr>
              <tr><td class="bold">Total Deductions</td><td class="right mono bold">${M(i,t)}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="net-box">
          <div><strong>NET PAYABLE SALARY DISBURSED</strong><div style="font-size:9px;color:#475569;">Verified via Campus Payroll &amp; Accounts Ledger</div></div>
          <div class="net-amt mono">${s(t)} ${M(c,t)}</div>
        </div>
      </div>`,verification:!u&&!l?"":e.verificationOrder==="qr_first"?`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          ${l?`<div>${l}</div>`:""}
          ${u?`<div style="text-align:center;">${u}</div>`:""}
        </div>`:`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        ${u?`<div style="text-align:center;">${u}</div>`:""}
        ${l?`<div>${l}</div>`:""}
      </div>`,footer:`
      <div class="foot">
        <div style="font-size:9px;color:#64748b;max-width:60%;">${s(e.footerNote)}</div>
        <div style="text-align:right;">
          <div style="width:170px;height:24px;border-bottom:1px solid #0f172a;margin-bottom:4px;"></div>
          <strong style="font-size:10px;">${s(e.signatoryTitle)}</strong>
        </div>
      </div>`},y=e.sectionOrder.filter(S=>!m.has(S)).map(S=>b[S]||"").join(`
`);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Salary Slip - ${s(a.slipNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .box { border: 1.5px solid #cbd5e1; padding: 18px; display: flex; flex-direction: column; gap: 12px; }
    .hdr { display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 2px solid ${o}; padding-bottom: 10px; }
    .school { font-size: 16px; font-weight: 900; text-transform: uppercase; }
    .sub { font-size: 9.5px; color: #475569; }
    .banner { margin-top: 10px; padding: 6px 10px; background: ${o}; color: #fff; font-weight: 900; font-size: 12px; display: flex; justify-content: space-between; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
    .row { display: flex; justify-content: space-between; border-bottom: 1px dotted #e2e8f0; padding: 3px 0; }
    .tbl-wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 9.5px; text-transform: uppercase; background: #f8fafc; border-bottom: 1px solid #cbd5e1; padding: 6px; }
    td { padding: 6px; border-bottom: 1px solid #f1f5f9; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 800; }
    .net-box { margin-top: 12px; border: 2px solid ${o}; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; }
    .net-amt { font-size: 18px; font-weight: 900; color: ${o}; }
    .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="box">
    ${y}
  </div>
</body>
</html>`}function Pe(a,n){let e=O(n),t=B(e.headerAccentColor),o=W(e,t,Math.min(54,e.logoSizePx),14,7),r=q(a.photoDataUrl),i=r?`<img src="${s(r)}" alt="" referrerpolicy="no-referrer" style="width:74px;height:88px;object-fit:cover;border-radius:6px;border:1.5px solid ${t};" />`:`<div style="width:74px;height:88px;border-radius:6px;border:1.5px solid ${t};background:#f1f5f9;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;color:${t};">${s(a.initials)}</div>`,c=e.showBarcodeVerification!==!1?G(a.admitCode,30,"#0f172a"):"",l=e.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`ADMIT:${a.admitCode}|ROLL:${a.rollNo}|EXAM:${a.examTitle}|NAME:${a.studentName}`,64,t,2,"M"):"",d=(a.scheduleRows&&a.scheduleRows.length>0?a.scheduleRows:[{subject:"Core Paper I (English)",date:"As per Date Sheet",time:"09:00 AM - 12:00 PM"},{subject:"Core Paper II (Mathematics / Science)",date:"As per Date Sheet",time:"09:00 AM - 12:00 PM"},{subject:"Core Paper III (Computing / Electives)",date:"As per Date Sheet",time:"09:00 AM - 12:00 PM"}]).map((m,g)=>`<tr><td class="mono">${g+1}</td><td class="bold">${s(m.subject)}</td><td>${s(m.date)}</td><td class="mono">${s(m.time)}</td></tr>`).join("");return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Exam Admit Card - ${s(a.rollNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .card { border: 2px solid ${t}; padding: 18px; display: flex; flex-direction: column; gap: 12px; }
    .hdr { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid ${t}; padding-bottom: 10px; }
    .school { font-size: 16px; font-weight: 900; text-transform: uppercase; }
    .sub { font-size: 9.5px; color: #475569; }
    .banner { background: ${t}; color: #fff; padding: 6px 12px; font-weight: 900; font-size: 12px; display: flex; justify-content: space-between; text-transform: uppercase; }
    .top-grid { display: flex; justify-content: space-between; gap: 14px; border: 1px solid #e2e8f0; padding: 10px 12px; background: #f8fafc; }
    .stu-fields { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; }
    .f-row { display: flex; justify-content: space-between; border-bottom: 1px dotted #cbd5e1; padding: 2px 0; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 6px 8px; font-size: 9.5px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .bold { font-weight: 800; }
    .rules { border: 1px dashed #94a3b8; padding: 8px 12px; font-size: 9.5px; color: #334155; line-height: 1.45; }
    .ver { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .signs { display: flex; justify-content: space-between; margin-top: 10px; padding-top: 10px; border-top: 1px solid #cbd5e1; }
    .sig { width: 170px; text-align: center; font-size: 9.5px; }
    .sig-line { height: 24px; border-bottom: 1px solid #0f172a; margin-bottom: 4px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      ${o}
      <div style="flex:1;">
        <div class="school">${s(e.schoolName)}</div>
        <div class="sub">${s(e.registrationNo)} \xB7 ${s(e.address)} \xB7 ${s(e.phone)}</div>
      </div>
    </div>
    <div class="banner">
      <span>OFFICIAL EXAMINATION ADMIT CARD / ROLL NUMBER SLIP</span>
      <span>${s(a.session)}</span>
    </div>
    <div class="top-grid">
      <div class="stu-fields">
        <div class="f-row"><span>Admit Slip #</span><span class="mono bold">${s(a.admitCode)}</span></div>
        <div class="f-row"><span>Roll Number</span><span class="mono bold">#${s(a.rollNo)}</span></div>
        <div class="f-row"><span>Candidate Name</span><span class="bold">${s(a.studentName)}</span></div>
        <div class="f-row"><span>Father / Guardian</span><span>${s(a.guardianName)}</span></div>
        <div class="f-row"><span>Class / Grade</span><span class="bold">${s(a.grade)}</span></div>
        <div class="f-row"><span>Exam Title</span><span class="bold">${s(a.examTitle)}</span></div>
        <div class="f-row"><span>Exam Hall / Center</span><span>${s(a.examCenter)}</span></div>
        <div class="f-row"><span>Desk / Seat #</span><span class="mono bold">${s(a.seatNo||`DESK-${a.rollNo}`)}</span></div>
      </div>
      <div>${i}</div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Paper / Subject</th><th>Exam Date</th><th>Reporting &amp; Timing</th></tr></thead>
      <tbody>${d}</tbody>
    </table>
    <div class="rules">
      <strong>Examination Hall Instructions:</strong> Candidates must reach the Examination Hall 20 minutes prior with this Admit Card &amp; Student Gate ID Card. Mobile phones, smartwatches, and programmable calculators are strictly prohibited.
    </div>
    <div class="ver">
      <div>${c}<div class="mono" style="font-size:9px;margin-top:2px;">${s(a.admitCode)}</div></div>
      <div>${l}</div>
    </div>
    <div class="signs">
      <div class="sig"><div class="sig-line"></div><strong>Candidate Signature</strong></div>
      <div class="sig"><div class="sig-line"></div><strong>${s(e.signatoryTitle)}</strong></div>
    </div>
    <div style="text-align:center;font-size:8.5px;color:#64748b;">${s(e.footerNote)}</div>
  </div>
</body>
</html>`}function $e(a,n){let e=O(n),t=B(e.headerAccentColor),o=W(e,t,Math.min(44,e.logoSizePx),11,5),r=e.showBarcodeVerification!==!1?G(a.passCode,28,"#0f172a"):"",i=e.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`GATEPASS:${a.passCode}|VISITOR:${a.visitorName}|CNIC:${a.cnicOrId}|STATUS:${a.status}`,58,t,2,"M"):"";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Campus Visitor Gate Pass - ${s(a.passCode)}</title>
  <style>
    @page { size: A5 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .pass { border: 2px solid ${t}; border-radius: 8px; padding: 14px; max-width: 135mm; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
    .hdr { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid ${t}; padding-bottom: 8px; }
    .school { font-size: 14px; font-weight: 900; text-transform: uppercase; }
    .sub { font-size: 9px; color: #475569; }
    .tag { background: ${t}; color: #fff; padding: 5px 10px; font-weight: 900; font-size: 11px; display: flex; justify-content: space-between; text-transform: uppercase; border-radius: 4px; }
    .row { display: flex; justify-content: space-between; border-bottom: 1px dotted #e2e8f0; padding: 4px 0; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .bold { font-weight: 800; }
    .ver { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 6px; border-top: 1px dashed #cbd5e1; }
    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; text-align: center; font-size: 9px; margin-top: 10px; }
    .line { height: 22px; border-bottom: 1px solid #0f172a; margin-bottom: 3px; }
  </style>
</head>
<body>
  <div class="pass">
    <div class="hdr">
      ${o}
      <div>
        <div class="school">${s(e.schoolName)}</div>
        <div class="sub">${s(e.address)} \xB7 ${s(e.phone)}</div>
      </div>
    </div>
    <div class="tag">
      <span>CAMPUS SECURITY VISITOR GATE PASS</span>
      <span>${s(a.status)}</span>
    </div>
    <div>
      <div class="row"><span>Gate Pass ID</span><span class="mono bold">${s(a.passCode)}</span></div>
      <div class="row"><span>Visitor Name</span><span class="bold">${s(a.visitorName)}</span></div>
      <div class="row"><span>CNIC / Govt ID</span><span class="mono">${s(a.cnicOrId)}</span></div>
      <div class="row"><span>Contact Phone</span><span class="mono">${s(a.phone)}</span></div>
      <div class="row"><span>Person / Office to Visit</span><span class="bold">${s(a.personToMeet)}</span></div>
      <div class="row"><span>Purpose of Visit</span><span>${s(a.purpose)}</span></div>
      ${a.vehiclePlate?`<div class="row"><span>Vehicle Registration</span><span class="mono bold">${s(a.vehiclePlate)}</span></div>`:""}
      <div class="row"><span>Entry Check-In Time</span><span class="mono">${s(a.checkInTime)}</span></div>
      ${a.issuedBy?`<div class="row"><span>Security Officer</span><span>${s(a.issuedBy)}</span></div>`:""}
    </div>
    <div class="ver">
      <div>${r}<div class="mono" style="font-size:8.5px;margin-top:2px;">${s(a.passCode)}</div></div>
      <div>${i}</div>
    </div>
    <div class="signs">
      <div><div class="line"></div><strong>Security Gate Officer</strong></div>
      <div><div class="line"></div><strong>Host / ${s(e.signatoryTitle)}</strong></div>
    </div>
    <div style="text-align:center;font-size:8.5px;color:#64748b;">Return this pass at Main Gate upon exit. ${s(e.footerNote)}</div>
  </div>
</body>
</html>`}function Ae(a,n){let e=O(n),t=e.currencySymbol||"PKR",o=B(e.headerAccentColor),r=W(e,o,Math.min(44,e.logoSizePx),11,5),i=e.showBarcodeVerification!==!1?G(a.accessionCode||a.bookIsbn||a.slipId,28,"#0f172a"):"",c=e.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`LIB:${a.slipId}|ISBN:${a.bookIsbn}|MEMBER:${a.borrowerId}|DUE:${a.dueDate}`,56,o,2,"M"):"";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Library Circulation Slip - ${s(a.slipId)}</title>
  <style>
    @page { size: A5 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .slip { border: 2px solid ${o}; border-radius: 8px; padding: 14px; max-width: 135mm; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
    .hdr { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid ${o}; padding-bottom: 8px; }
    .school { font-size: 14px; font-weight: 900; text-transform: uppercase; }
    .sub { font-size: 9px; color: #475569; }
    .tag { background: ${o}; color: #fff; padding: 5px 10px; font-weight: 900; font-size: 11px; display: flex; justify-content: space-between; text-transform: uppercase; border-radius: 4px; }
    .row { display: flex; justify-content: space-between; border-bottom: 1px dotted #e2e8f0; padding: 4px 0; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .bold { font-weight: 800; }
    .fine-box { border: 1px solid #cbd5e1; background: #f8fafc; padding: 6px 10px; border-radius: 4px; display: flex; justify-content: space-between; font-size: 10px; }
    .ver { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 6px; border-top: 1px dashed #cbd5e1; }
    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; text-align: center; font-size: 9px; margin-top: 10px; }
    .line { height: 22px; border-bottom: 1px solid #0f172a; margin-bottom: 3px; }
  </style>
</head>
<body>
  <div class="slip">
    <div class="hdr">
      ${r}
      <div>
        <div class="school">${s(e.schoolName)}</div>
        <div class="sub">Central Library &amp; Learning Resource Desk \xB7 ${s(e.phone)}</div>
      </div>
    </div>
    <div class="tag">
      <span>LIBRARY BOOK CIRCULATION RECEIPT</span>
      <span>${s(a.status)}</span>
    </div>
    <div>
      <div class="row"><span>Circulation Slip #</span><span class="mono bold">${s(a.slipId)}</span></div>
      <div class="row"><span>Book Title</span><span class="bold">${s(a.bookTitle)}</span></div>
      <div class="row"><span>ISBN / Accession</span><span class="mono">${s(a.bookIsbn)}</span></div>
      <div class="row"><span>Borrower Name</span><span class="bold">${s(a.borrowerName)} (${s(a.borrowerRole)})</span></div>
      <div class="row"><span>Member / Roll ID</span><span class="mono bold">${s(a.borrowerId)}</span></div>
      <div class="row"><span>Issue Date</span><span class="mono">${s(a.issueDate)}</span></div>
      <div class="row"><span>Return Due Date</span><span class="mono bold" style="color:#b91c1c;">${s(a.dueDate)}</span></div>
    </div>
    <div class="fine-box">
      <span>Overdue Fine Policy: <strong>${s(t)} ${M(a.dailyFineRate??20,t)}/day</strong></span>
      <span>Accrued Fine: <strong class="mono">${s(t)} ${M(a.fineAmount??0,t)}</strong></span>
    </div>
    <div class="ver">
      <div>${i}<div class="mono" style="font-size:8.5px;margin-top:2px;">${s(a.accessionCode||a.bookIsbn||a.slipId)}</div></div>
      <div>${c}</div>
    </div>
    <div class="signs">
      <div><div class="line"></div><strong>Borrower Signature</strong></div>
      <div><div class="line"></div><strong>Campus Librarian</strong></div>
    </div>
    <div style="text-align:center;font-size:8.5px;color:#64748b;">${s(e.footerNote)}</div>
  </div>
</body>
</html>`}function Re(a,n){let e=O(n),t=e.currencySymbol||"PKR",o=B(e.headerAccentColor),r=e.showLogoCrest!==!1?W(e,o,Math.min(54,e.logoSizePx),12,8):"",i=e.showBarcodeVerification!==!1?G(a.receiptNo,28,"#0f172a"):"",c=e.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`REC:${a.receiptNo}|STU:${a.studentName}|ROLL:${a.rollNo}|AMT:${t} ${a.amount}|DATE:${a.timestamp}`,64,o,2,"M"):"",l=e.stampLabel&&e.stampLabel!=="NONE"?e.stampLabel:"PAID",u=a.collectorRole==="accountant"?"Accountant / Fee Clerk Counter":"Office of the Principal & Executive Desk",d=e.logoPlacement==="top"?`flex-direction:column;align-items:${e.headerAlign==="left"?"flex-start":e.headerAlign==="right"?"flex-end":"center"};text-align:${e.headerAlign||"center"};`:e.logoPlacement==="right"?"flex-direction:row-reverse;align-items:center;text-align:right;":"flex-direction:row;align-items:center;text-align:left;";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Fee Receipt - ${s(a.receiptNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .card { border: 2px solid ${o}; border-radius: 12px; padding: 20px; max-width: 185mm; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; position: relative; overflow: hidden; }
    .wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; opacity: 0.04; font-size: 42px; font-weight: 900; letter-spacing: 5px; transform: rotate(-22deg); pointer-events: none; color: ${o}; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; border-bottom: 2px solid ${o}; padding-bottom: 12px; position: relative; z-index: 1; }
    .brand { display: flex; gap: 12px; flex: 1; min-width: 0; ${d} }
    .school { font-size: 17px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.3px; }
    .sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .meta-r { text-align: right; flex-shrink: 0; }
    .badge { display: inline-block; background: ${o}; color: #fff; padding: 4px 10px; border-radius: 5px; font-weight: 900; font-size: 9px; letter-spacing: 1px; text-transform: uppercase; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; position: relative; z-index: 1; }
    .sec-title { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.8px; color: ${o}; margin-bottom: 6px; }
    .kv { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px dotted #e2e8f0; }
    .kv-l { color: #64748b; font-weight: 600; }
    .kv-v { font-weight: 800; color: #0f172a; text-align: right; }
    .amt-strip { background: #f8fafc; border: 1.5px solid ${o}; border-radius: 10px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; position: relative; z-index: 1; }
    .amt-val { font-size: 20px; font-weight: 900; color: ${o}; }
    .ver { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; padding-top: 10px; border-top: 1px dashed #cbd5e1; position: relative; z-index: 1; }
    .sign { border-top: 1.5px solid #0f172a; padding-top: 4px; min-width: 180px; text-align: right; font-size: 10px; font-weight: 800; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="card">
    <div class="wm">${s(e.schoolName.toUpperCase())}</div>
    <div class="hdr">
      <div class="brand">
        ${r}
        <div>
          <div class="school">${s(e.schoolName)}</div>
          ${e.campusTagline?`<div class="sub" style="font-weight:700;text-transform:uppercase;">${s(e.campusTagline)}</div>`:""}
          <div class="sub">${s(u)} \xB7 ${s(e.address)} \xB7 ${s(e.phone)}</div>
        </div>
      </div>
      <div class="meta-r">
        <span class="badge">${s(l)} \xB7 CASHIER RECEIPT</span>
        <div class="mono" style="font-weight:800;margin-top:6px;">Receipt #: ${s(a.receiptNo)}</div>
        <div class="sub">${s(a.timestamp)}</div>
      </div>
    </div>
    <div class="grid2">
      <div>
        <div class="sec-title">Student Details</div>
        <div class="kv"><span class="kv-l">Student Name</span><span class="kv-v">${s(a.studentName)}</span></div>
        <div class="kv"><span class="kv-l">Roll Number</span><span class="kv-v mono">${s(a.rollNo)}</span></div>
        <div class="kv"><span class="kv-l">Class &amp; Grade</span><span class="kv-v">${s(a.grade)}</span></div>
        <div class="kv"><span class="kv-l">Father / Guardian</span><span class="kv-v">${s(a.guardianName||"On File")}</span></div>
      </div>
      <div>
        <div class="sec-title">Collection Audit</div>
        <div class="kv"><span class="kv-l">Month / Term</span><span class="kv-v">${s(a.monthsPaid)}</span></div>
        <div class="kv"><span class="kv-l">Payment Channel</span><span class="kv-v">${s(a.paymentResource)}</span></div>
        <div class="kv"><span class="kv-l">Reference #</span><span class="kv-v mono">${s(a.resourceReference||"COUNTER-REF")}</span></div>
        <div class="kv"><span class="kv-l">Collected By</span><span class="kv-v">${s(a.collectedBy)}</span></div>
      </div>
    </div>
    <div class="amt-strip">
      <div>
        <div style="font-weight:900;text-transform:uppercase;font-size:11px;">Total Net Amount Received</div>
        <div class="sub">[Copy 1: Counter Desk] \xB7 [Copy 2: Parent Voucher] \xB7 [Copy 3: Accounts Ledger]</div>
      </div>
      <div class="amt-val mono">${s(t)} ${M(a.amount,t)}</div>
    </div>
    <div class="ver">
      <div style="display:flex;align-items:center;gap:12px;">
        ${c}
        <div>
          ${i}
          <div class="sub" style="margin-top:4px;max-width:340px;">${s(e.footerNote)}</div>
        </div>
      </div>
      <div class="sign">${s(e.signatoryTitle||"Principal & Accounts Directorate")}</div>
    </div>
  </div>
</body>
</html>`}function Ne(a,n,e){let t=O(n),o=e||{},r=o.layoutStyle==="royal_emblem"||o.layoutStyle==="modern_minimal"?o.layoutStyle:"classic_double",i=B(o.accentColor||t.headerAccentColor),c=B(o.secondaryColor||"#047857"),l=Q(o.logoDataUrl),u=l?$(h({},t),{logoDataUrl:l,showLogoCrest:!0}):t,d=o.showLogo!==!1,m=o.showWatermark!==!1,g=o.showSecurityHash!==!1,b=o.showClearanceBox!==!1,y=o.showDigitalSeal!==!1,S=o.showQrBarcode!==!1,f=(o.schoolNameOverride||"").trim()||t.schoolName,p=(o.registrationHeader||"").trim()||t.registrationNo,_=(o.campusAddressLine||"").trim()||`${t.address} \xB7 ${t.phone}`,T=(o.docTitle||"").trim()||"Official School Leaving & Character Certificate",v=(o.subtitle||"").trim(),w=(o.watermarkText||"").trim()||f,x=(o.registrarTitle||"").trim()||"Registrar / Incharge Admissions",P=(o.registrarSubtitle||"").trim()||"Academic Records Section",A=(o.principalSignatoryTitle||"").trim()||t.signatoryTitle,k=(o.sealLabel||"").trim()||(t.stampLabel==="NONE"?"VERIFIED":t.stampLabel),R=(o.footerNote||"").trim()||t.footerNote,C=d&&u.showLogoCrest!==!1?W(u,i,Math.min(68,u.logoSizePx+10),14,10):"",N=S&&t.showBarcodeVerification!==!1?G(a.certificateNo,28,"#0f172a"):"",I=S&&t.showQrVerification!==!1?H(a.qrPayload&&a.qrPayload.trim()?a.qrPayload.trim():`SLC:${a.certificateNo}|HASH:${a.securityHash}|STU:${a.studentName}|ROLL:${a.rollNo}`,70,i,2,"M"):"",D=r==="royal_emblem"?`border: 3px solid ${i}; box-shadow: inset 0 0 0 4px #fff, inset 0 0 0 6px ${c};`:r==="modern_minimal"?`border: 1.5px solid #cbd5e1; border-top: 6px solid ${i};`:`border: 4px double ${i};`,z=r==="royal_emblem"?`<div style="height:8px;background:linear-gradient(90deg,${i},${c});border-radius:6px;margin:-4px -4px 4px -4px;"></div>`:"";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${s(T)} - ${s(a.certificateNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; font-size: 12px; }
    .cert { ${D} border-radius: 14px; padding: 26px; max-width: 190mm; margin: 0 auto; position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 16px; }
    .wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; opacity: 0.045; font-size: 46px; font-weight: 900; letter-spacing: 6px; transform: rotate(-25deg); pointer-events: none; color: ${i}; text-align: center; }
    .hdr { text-align: center; position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; }
    .reg { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; color: ${i}; }
    .school { font-size: 22px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .addr { font-size: 11px; color: #475569; font-style: italic; }
    .pill { display: inline-block; background: ${i}; color: #fff; padding: 5px 16px; border-radius: 6px; font-weight: 900; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; margin-top: 4px; }
    .sub { font-size: 10.5px; font-weight: 700; color: ${c}; letter-spacing: 0.4px; }
    .meta { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; border-top: 1.5px solid #cbd5e1; border-bottom: 1.5px solid #cbd5e1; padding: 8px 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; position: relative; z-index: 1; }
    .prose { font-family: Georgia, Cambria, "Times New Roman", serif; font-size: 13px; line-height: 1.7; position: relative; z-index: 1; }
    .u { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-weight: 800; text-transform: uppercase; border-bottom: 1px solid #64748b; padding: 0 3px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 20px; font-size: 11.5px; position: relative; z-index: 1; }
    .clr { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 10px; padding: 10px 14px; position: relative; z-index: 1; }
    .clr-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 6px; font-size: 10.5px; font-weight: 800; }
    .signs { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; padding-top: 24px; position: relative; z-index: 1; }
    .seal { width: 84px; height: 84px; border-radius: 9999px; border: 2px solid ${i}; color: ${i}; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-weight: 900; font-size: 8.5px; letter-spacing: 0.6px; text-transform: uppercase; }
    .s-line { border-top: 1.5px solid #0f172a; padding-top: 4px; min-width: 165px; text-align: center; font-size: 10.5px; font-weight: 800; }
    .ver { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-top: 10px; border-top: 1px dashed #cbd5e1; position: relative; z-index: 1; }
  </style>
</head>
<body>
  <div class="cert">
    ${z}
    ${m?`<div class="wm">${s(w.toUpperCase())}</div>`:""}
    <div class="hdr">
      ${C}
      ${p?`<div class="reg">${s(p)}</div>`:""}
      <div class="school">${s(f)}</div>
      <div class="addr">${s(_)}</div>
      <div class="pill">${s(T)}</div>
      ${v?`<div class="sub">${s(v)}</div>`:""}
    </div>
    <div class="meta">
      <div>Serial No: <strong>${s(a.certificateNo)}</strong></div>
      ${g?`<div>Security Hash: <strong style="color:${i};">${s(a.securityHash)}</strong></div>`:""}
      <div>Issue Date: <strong>${s(a.leavingDate)}</strong></div>
    </div>
    <div class="prose">
      This is to certify that <span class="u">${s(a.studentName)}</span>,
      son/daughter of <span class="u">${s(a.fatherName)}</span>,
      bearing Institutional Roll No. <span class="u">${s(a.rollNo)}</span>,
      was a bonafide student of this institution in <span class="u">${s(a.grade)}</span>.
    </div>
    <div class="grid2">
      <div><span style="color:#64748b;">Date of Admission:</span> <strong>${s(a.admissionDate)}</strong></div>
      <div><span style="color:#64748b;">Date of Leaving:</span> <strong>${s(a.leavingDate)}</strong></div>
      <div><span style="color:#64748b;">Reason for Leaving:</span> <strong>${s(a.reasonForLeaving)}</strong></div>
      <div><span style="color:#64748b;">Conduct &amp; Character:</span> <strong style="color:${c};">${s(a.conductRating)}</strong></div>
      <div style="grid-column:span 2;"><span style="color:#64748b;">Academic &amp; Co-Curricular Achievement:</span> <strong>${s(a.academicAchievement)}</strong></div>
    </div>
    ${b?`
    <div class="clr">
      <div style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:0.6px;">Institutional Dues &amp; Departmental Clearance</div>
      <div class="clr-grid">
        <div style="color:${a.accountsClearance!==!1?c:"#b45309"};">${a.accountsClearance!==!1?"\u2713 Accounts: Cleared":"\u2022 Accounts: Pending"}</div>
        <div style="color:${a.libraryClearance!==!1?c:"#b45309"};">${a.libraryClearance!==!1?"\u2713 Library: Cleared":"\u2022 Library: Pending"}</div>
        <div style="color:${a.labClearance!==!1?c:"#b45309"};">${a.labClearance!==!1?"\u2713 Labs: Cleared":"\u2022 Labs: Pending"}</div>
        <div style="color:${a.sportsClearance!==!1?c:"#b45309"};">${a.sportsClearance!==!1?"\u2713 Sports: Cleared":"\u2022 Sports: Pending"}</div>
      </div>
    </div>`:""}
    <div class="signs">
      <div>
        <div class="s-line">${s(x)}${P?`<br/><span style="font-size:9px;color:#64748b;font-weight:600;">${s(P)}</span>`:""}</div>
      </div>
      ${y?`
      <div class="seal">
        <span>\u2605 ${s(t.monogramInitials||"SEAL")} \u2605</span>
        <span style="font-size:10px;margin:2px 0;">SEALED</span>
        <span>${s(k)}</span>
      </div>`:""}
      <div><div class="s-line">${s(a.issuedBy)}<br/><span style="font-size:9px;color:#64748b;font-weight:600;">${s(A)}</span></div></div>
    </div>
    <div class="ver">
      <div>${N}<div style="font-size:9px;color:#64748b;margin-top:4px;">${s(R)}</div></div>
      <div>${I}</div>
    </div>
  </div>
</body>
</html>`}function De(a,n){let e=O(n),t=B(a.accentColor||e.headerAccentColor||"#0f2e63"),o=Math.max(10,Math.min(90,Number(a.passingPercent??40))),r=a.subjects.reduce((k,R)=>k+Number(R.maxTotal||0),0),i=a.subjects.reduce((k,R)=>k+Number(R.obtainedTotal||0),0),c=r>0?i/r*100:0,l=(Math.round(c*100)/100).toFixed(2).replace(/\.00$/,""),u=c>=90?"A+":c>=80?"A":c>=70?"B":c>=60?"C":c>=50?"D":c>=o?"E":"F",d=c>=90?"4.00":c>=85?"3.85":c>=80?"3.65":c>=75?"3.35":c>=70?"3.00":c>=65?"2.65":c>=60?"2.30":c>=50?"2.00":c>=o?"1.50":"0.00",m=a.subjects.filter(k=>k.status==="Fail"||Number(k.maxTotal)>0&&Number(k.obtainedTotal)/Number(k.maxTotal)*100<o).length,g=c<o||m>=2?"FAIL":m===1?"COMPARTMENT":"PASS",b=a.showStudentPhoto!==!1?q(a.photoDataUrl):"",y=W(e,t,Math.max(54,e.logoSizePx),16,10),S=a.showSubjectCode!==!1,f=a.showTheoryPractical!==!1,p=a.showPassingMarks!==!1,_=a.showGpa!==!1,T=a.showQrBarcode!==!1,v=a.issueDate||new Date().toISOString().split("T")[0],w=T?H(a.qrPayload||`DMC:${a.serialNo}|ROLL:${a.rollNo}|MARKS:${i}/${r}|PCT:${l}%|RES:${g}`,64,t,2,"M"):"",x=T?G(a.serialNo,24,"#0f172a"):"",P=a.subjects.map((k,R)=>{let C=Number(k.maxTotal||0),N=Number(k.obtainedTotal||0),I=Math.ceil(o/100*C),D=C>0?Math.round(N/C*100):0,z=k.gpa||(D>=90?"4.0":D>=80?"3.7":D>=70?"3.0":D>=60?"2.3":D>=50?"2.0":D>=o?"1.5":"0.0"),U=Number(k.maxPractical||0)>0;return`<tr>
      <td class="c mono">${R+1}</td>
      <td class="bold">${s(k.name)}${S&&k.code?` <span class="muted mono">(${s(k.code)})</span>`:""}</td>
      <td class="c mono">${C}</td>
      ${p?`<td class="c mono muted">${I}</td>`:""}
      ${f?`<td class="c mono">${Number(k.obtainedTheory??N)}<span class="muted">/${Number(k.maxTheory??C)}</span></td><td class="c mono">${U?`${Number(k.obtainedPractical??0)}<span class="muted">/${Number(k.maxPractical)}</span>`:"\u2014"}</td>`:""}
      <td class="c mono bold" style="color:${t};background:#f8fafc;">${N}</td>
      <td class="c mono">${D}%</td>
      <td class="c bold">${s(k.grade)}</td>
      ${_?`<td class="c mono">${s(z)}</td>`:""}
      <td class="c bold" style="color:${k.status==="Pass"?"#047857":"#be123c"};">${s(k.status.toUpperCase())}</td>
    </tr>`}).join(""),A=6+(p?1:0)+(f?2:0)+(_?1:0);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${s(a.docTitle||"Official Marksheet (DMC)")} - ${s(a.rollNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; }
    .sheet { border: 3px solid ${t}; border-radius: 10px; padding: 18px 20px; position: relative; min-height: 270mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
    .inner { position: absolute; inset: 5px; border: 1px solid ${t}44; border-radius: 7px; pointer-events: none; }
    .wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 56px; font-weight: 900; letter-spacing: 8px; color: ${t}0a; transform: rotate(-32deg); pointer-events: none; user-select: none; text-transform: uppercase; white-space: nowrap; }
    .hdr { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 2px solid ${t}; padding-bottom: 12px; position: relative; z-index: 2; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .school { font-size: 20px; font-weight: 900; color: ${t}; text-transform: uppercase; margin: 0; letter-spacing: 0.4px; }
    .sub { font-size: 11px; color: #475569; font-weight: 700; margin-top: 2px; }
    .badge { background: ${t}; color: #fff; padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.6px; display: inline-block; }
    .serial { font-family: monospace; font-size: 10px; color: #334155; font-weight: 700; margin-top: 4px; text-align: right; }
    .meta { display: flex; justify-content: space-between; gap: 14px; margin-top: 14px; padding: 11px 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; position: relative; z-index: 2; }
    .meta-grid { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 7px 18px; font-size: 11px; }
    .meta-row { border-bottom: 1px dotted #cbd5e1; padding-bottom: 3px; display: flex; gap: 6px; }
    .lbl { color: #64748b; font-weight: 700; min-width: 96px; }
    .photo { width: 76px; height: 92px; border: 1.5px solid ${t}; border-radius: 6px; overflow: hidden; flex-shrink: 0; background: #fff; }
    .photo img { width: 100%; height: 100%; object-fit: cover; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 10.5px; position: relative; z-index: 2; }
    th { background: ${t}; color: #fff; padding: 7px 5px; text-transform: uppercase; font-size: 9px; letter-spacing: 0.4px; border: 1px solid ${t}; }
    td { padding: 6.5px 5px; border: 1px solid #cbd5e1; }
    .c { text-align: center; }
    .bold { font-weight: 800; }
    .mono { font-family: 'Consolas', monospace; }
    .muted { color: #64748b; font-size: 9.5px; }
    tfoot td { background: #e2e8f0; font-weight: 900; color: ${t}; border: 1px solid ${t}88; font-size: 11px; }
    .summary { display: grid; grid-template-columns: repeat(${_?5:4}, 1fr); gap: 8px; margin-top: 12px; position: relative; z-index: 2; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 7px; padding: 8px; text-align: center; background: #f8fafc; }
    .kpi span { display: block; font-size: 8.5px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .kpi strong { display: block; font-size: 13px; font-weight: 900; color: ${t}; margin-top: 2px; font-family: monospace; }
    .bottom { position: relative; z-index: 2; margin-top: 20px; }
    .signs { display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; padding-top: 26px; }
    .sig { width: 195px; text-align: center; font-size: 10px; }
    .sig-line { border-top: 1.5px solid #0f172a; margin-bottom: 4px; padding-top: 4px; font-weight: 900; color: #0f172a; }
    .ver { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 14px; padding-top: 10px; border-top: 1px solid #cbd5e1; }
    .foot-note { font-size: 8.5px; color: #475569; line-height: 1.4; max-width: 72%; }
    @media print { .sheet { min-height: 274mm; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="inner"></div>
    ${a.showWatermark!==!1?'<div class="wm">OFFICIAL MARKSHEET \xB7 DMC</div>':""}
    <div>
      <div class="hdr">
        <div class="brand">
          ${y}
          <div>
            <h1 class="school">${s(e.schoolName)}</h1>
            <div class="sub">${s(a.subtitle||"Detail Marks Certificate \u2014 Official Academic Record")}</div>
            <div class="sub" style="color:${t};">${s(a.examTitle)} &bull; Session ${s(a.session)}</div>
          </div>
        </div>
        <div>
          <span class="badge">${s(a.docTitle||"Official Marksheet (DMC)")}</span>
          <div class="serial">Serial #: ${s(a.serialNo)}</div>
          <div class="serial">Issue Date: ${s(v)}</div>
        </div>
      </div>

      <div class="meta">
        <div class="meta-grid">
          <div class="meta-row"><span class="lbl">Candidate Name:</span><strong>${s(a.studentName)}</strong></div>
          <div class="meta-row"><span class="lbl">Father / Guardian:</span><strong>${s(a.guardianName)}</strong></div>
          <div class="meta-row"><span class="lbl">Roll Number:</span><strong class="mono" style="color:${t};">${s(a.rollNo)}</strong></div>
          <div class="meta-row"><span class="lbl">Registration #:</span><strong class="mono">${s(a.regNo||a.rollNo)}</strong></div>
          <div class="meta-row"><span class="lbl">Class / Grade:</span><strong>${s(a.grade)}</strong></div>
          <div class="meta-row"><span class="lbl">Campus:</span><strong>${s(a.branchName||"Main Campus")}</strong></div>
        </div>
        ${b?`<div class="photo"><img src="${b}" alt="Candidate Photo" referrerpolicy="no-referrer" /></div>`:""}
      </div>

      <table>
        <thead>
          <tr>
            <th class="c" style="width:28px;">#</th>
            <th style="text-align:left;">Subject Title</th>
            <th class="c">Max</th>
            ${p?`<th class="c">Pass (${o}%)</th>`:""}
            ${f?'<th class="c">Theory</th><th class="c">Practical</th>':""}
            <th class="c">Obtained</th>
            <th class="c">%</th>
            <th class="c">Grade</th>
            ${_?'<th class="c">GPA</th>':""}
            <th class="c">Status</th>
          </tr>
        </thead>
        <tbody>${P}</tbody>
        <tfoot>
          <tr>
            <td colspan="${A-(_?4:3)}" style="text-align:right;padding-right:10px;text-transform:uppercase;">Grand Total</td>
            <td class="c mono">${i} / ${r}</td>
            <td class="c mono">${l}%</td>
            <td class="c">${s(u)}</td>
            ${_?`<td class="c mono">${d}</td>`:""}
            <td class="c" style="color:${g==="PASS"?"#047857":"#be123c"};">${g}</td>
          </tr>
        </tfoot>
      </table>

      <div class="summary">
        <div class="kpi"><span>Total Obtained</span><strong>${i} / ${r}</strong></div>
        <div class="kpi"><span>Overall Percentage</span><strong>${l}%</strong></div>
        <div class="kpi"><span>Overall Grade</span><strong>${s(u)}</strong></div>
        ${_?`<div class="kpi"><span>Cumulative GPA</span><strong>${d} / 4.00</strong></div>`:""}
        <div class="kpi"><span>Final Status</span><strong style="color:${g==="PASS"?"#047857":"#be123c"};">${g}</strong></div>
      </div>
    </div>

    <div class="bottom">
      <div class="signs">
        <div class="sig">
          <div style="font-family:Georgia,serif;font-style:italic;font-weight:700;color:${t};margin-bottom:4px;font-size:12px;">${s(a.controllerName||"Verified Record")}</div>
          <div class="sig-line">${s(a.controllerTitle||"Controller of Examinations")}</div>
        </div>
        ${T?`<div style="text-align:center;">${w}<div class="mono" style="font-size:8px;color:#64748b;margin-top:2px;">SCAN TO VERIFY</div></div>`:""}
        <div class="sig">
          <div style="height:18px;"></div>
          <div class="sig-line">${s(a.secondarySignatoryTitle||"Principal / Head of Institution")}</div>
        </div>
      </div>
      <div class="ver">
        <div class="foot-note">${s(a.footerNote||"This Official Detail Marks Certificate (DMC) is a digitally verified academic record. Any erasure or overwriting invalidates this certificate.")}</div>
        ${x?`<div style="text-align:right;">${x}<div class="mono" style="font-size:8px;color:#475569;">${s(a.serialNo)}</div></div>`:""}
      </div>
    </div>
  </div>
</body>
</html>`}function Ie(a,n){let e=O(n),t=B(a.accentColor||"#4338ca"),o=a.subjects.reduce((v,w)=>v+Number(w.maxTotal||0),0),r=a.subjects.reduce((v,w)=>v+Number(w.obtainedTotal||0),0),i=o>0?r/o*100:0,c=(Math.round(i*100)/100).toFixed(2).replace(/\.00$/,""),l=i>=90?"A+":i>=80?"A":i>=70?"B":i>=60?"C":i>=50?"D":"F",u=i>=90?"4.00":i>=85?"3.85":i>=80?"3.65":i>=75?"3.35":i>=70?"3.00":i>=65?"2.65":i>=60?"2.30":i>=50?"2.00":"1.50",d=i>=40,m=a.promotionStatus||(d?"Promoted to Next Class":"Detained \u2014 Remedial Support Required"),g=a.conductRatings||{discipline:i>=80?"Excellent":"Very Good",punctuality:"Excellent",homework:i>=75?"Very Good":"Good",participation:i>=85?"Outstanding":"Good"},b=a.showStudentPhoto!==!1?q(a.photoDataUrl):"",y=W(e,t,Math.max(52,e.logoSizePx),16,10),S=a.showQrBarcode!==!1,f=S?H(a.qrPayload||`RC:${a.serialNo}|ROLL:${a.rollNo}|PCT:${c}%`,54,t,2,"M"):"",p=S?G(a.serialNo,20,"#0f172a"):"",_=a.issueDate||new Date().toISOString().split("T")[0],T=a.subjects.map(v=>{let w=Number(v.maxTotal)>0?Math.round(Number(v.obtainedTotal)/Number(v.maxTotal)*100):0;return`<tr>
      <td class="bold">${s(v.name)}</td>
      <td class="c mono">${Number(v.maxTotal)}</td>
      <td class="c mono bold" style="color:${t};">${Number(v.obtainedTotal)}</td>
      <td class="c mono">${w}%</td>
      <td class="c bold">${s(v.grade)}</td>
      <td>${s(v.remarks||(w>=85?"Distinction":w>=70?"Very Good":"Satisfactory"))}</td>
    </tr>`}).join("");return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${s(a.docTitle||"Student Result Card")} - ${s(a.rollNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; }
    .card { border: 2px solid ${t}; border-radius: 14px; padding: 18px 20px; min-height: 270mm; display: flex; flex-direction: column; justify-content: space-between; }
    .hdr { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; border-bottom: 2px solid ${t}33; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .school { font-size: 19px; font-weight: 900; color: ${t}; margin: 0; text-transform: uppercase; }
    .sub { font-size: 11px; color: #475569; font-weight: 700; margin-top: 2px; }
    .pill { background: ${t}; color: #fff; padding: 6px 14px; border-radius: 999px; font-size: 11px; font-weight: 900; letter-spacing: 0.4px; display: inline-block; }
    .meta { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; }
    .meta-grid { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 14px; font-size: 10.5px; }
    .meta-grid span { display: block; font-size: 9px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .meta-grid strong { font-weight: 900; color: #0f172a; }
    .photo { width: 68px; height: 82px; border-radius: 8px; border: 2px solid ${t}66; overflow: hidden; flex-shrink: 0; }
    .photo img { width: 100%; height: 100%; object-fit: cover; }
    .ribbon { margin-top: 12px; background: ${t}; color: #fff; border-radius: 10px; padding: 9px 16px; display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 10.5px; }
    th { background: #eef2ff; color: ${t}; padding: 7px 8px; text-transform: uppercase; font-size: 9px; letter-spacing: 0.4px; border: 1px solid #c7d2fe; }
    td { padding: 6.5px 8px; border: 1px solid #e2e8f0; }
    tfoot td { background: #eef2ff; color: ${t}; font-weight: 900; border: 1px solid #c7d2fe; }
    .c { text-align: center; }
    .bold { font-weight: 800; }
    .mono { font-family: 'Consolas', monospace; }
    .conduct { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 12px; }
    .c-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; text-align: center; background: #f8fafc; }
    .c-box span { display: block; font-size: 8.5px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .c-box strong { display: block; font-size: 11px; font-weight: 900; color: #047857; margin-top: 2px; }
    .remarks { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
    .r-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 9px 12px; background: #f8fafc; font-size: 10px; line-height: 1.45; }
    .r-box b { display: block; font-size: 9px; text-transform: uppercase; color: ${t}; margin-bottom: 3px; }
    .promo { margin-top: 10px; padding: 8px 14px; border-radius: 8px; font-size: 11px; font-weight: 900; text-align: center; border: 1.5px solid ${d?"#10b981":"#f43f5e"}; background: ${d?"#ecfdf5":"#fff1f2"}; color: ${d?"#065f46":"#9f1239"}; }
    .signs { display: grid; grid-template-columns: repeat(${a.showParentSignature!==!1?3:2}, 1fr); gap: 20px; padding-top: 28px; text-align: center; font-size: 10px; }
    .s-line { border-top: 1.5px solid #334155; padding-top: 4px; font-weight: 900; }
    .ver { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 8.5px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div>
      <div class="hdr">
        <div class="brand">
          ${y}
          <div>
            <h1 class="school">${s(e.schoolName)}</h1>
            <div class="sub">${s(a.subtitle||"Terminal Progress & Overall Performance Report")}</div>
            <div class="sub" style="color:${t};">${s(a.termTitle)} &bull; Session ${s(a.session)}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <span class="pill">${s(a.docTitle||"Student Result Card")}</span>
          <div class="mono" style="font-size:9.5px;color:#475569;margin-top:4px;">Ref: ${s(a.serialNo)} &bull; ${s(_)}</div>
        </div>
      </div>

      <div class="meta">
        <div class="meta-grid">
          <div><span>Student Name</span><strong>${s(a.studentName)}</strong></div>
          <div><span>Father / Guardian</span><strong>${s(a.guardianName)}</strong></div>
          <div><span>Roll No.</span><strong class="mono">${s(a.rollNo)}</strong></div>
          <div><span>Class / Section</span><strong>${s(a.grade)}</strong></div>
          <div><span>Campus</span><strong>${s(a.branchName||"Main Campus")}</strong></div>
          ${a.showAttendance!==!1?`<div><span>Attendance</span><strong style="color:#047857;">${s(a.attendancePercent||"96%")}</strong></div>`:`<div><span>Session</span><strong>${s(a.session)}</strong></div>`}
        </div>
        ${b?`<div class="photo"><img src="${b}" alt="Student Photo" referrerpolicy="no-referrer" /></div>`:""}
      </div>

      <div class="ribbon">
        <div>Result: <strong>${d?"PASS":"NEEDS IMPROVEMENT"}</strong></div>
        <div>Percentage: <strong class="mono">${c}% (${s(l)})</strong></div>
        ${a.showGpa!==!1?`<div>GPA: <strong class="mono">${u} / 4.00</strong></div>`:""}
        ${a.showClassPosition!==!1?`<div>Class Position: <strong>${s(a.classPosition||"1st")}</strong></div>`:""}
      </div>

      <table>
        <thead>
          <tr>
            <th style="text-align:left;">Subject</th>
            <th class="c">Max Marks</th>
            <th class="c">Obtained</th>
            <th class="c">Percentage</th>
            <th class="c">Grade</th>
            <th style="text-align:left;">Teacher Assessment</th>
          </tr>
        </thead>
        <tbody>${T}</tbody>
        <tfoot>
          <tr>
            <td>Grand Total</td>
            <td class="c mono">${o}</td>
            <td class="c mono">${r}</td>
            <td class="c mono">${c}%</td>
            <td class="c">${s(l)}</td>
            <td>${d?"Satisfactory Overall Progress":"Requires Remedial Attention"}</td>
          </tr>
        </tfoot>
      </table>

      ${a.showConductRatings!==!1?`
      <div class="conduct">
        <div class="c-box"><span>Discipline</span><strong>${s(g.discipline)}</strong></div>
        <div class="c-box"><span>Punctuality</span><strong>${s(g.punctuality)}</strong></div>
        <div class="c-box"><span>Homework</span><strong>${s(g.homework)}</strong></div>
        <div class="c-box"><span>Participation</span><strong>${s(g.participation)}</strong></div>
      </div>`:""}

      ${a.showTeacherRemarks!==!1||a.showPrincipalRemarks!==!1?`
      <div class="remarks">
        ${a.showTeacherRemarks!==!1?`<div class="r-box"><b>Class Teacher Remarks</b>${s(a.teacherRemark||"Shows consistent academic dedication and positive classroom behavior.")}</div>`:""}
        ${a.showPrincipalRemarks!==!1?`<div class="r-box"><b>Principal Remarks</b>${s(a.principalRemark||"Commendable overall performance. Keep working hard!")}</div>`:""}
      </div>`:""}

      ${a.showPromotionStatus!==!1?`<div class="promo">Promotion Status: ${s(m)}</div>`:""}
    </div>

    <div>
      <div class="signs">
        <div><div class="s-line">${s(a.classTeacherTitle||"Class Teacher")}</div></div>
        <div><div class="s-line">${s(a.principalTitle||"Principal")}</div></div>
        ${a.showParentSignature!==!1?`<div><div class="s-line">${s(a.parentTitle||"Parent / Guardian")}</div></div>`:""}
      </div>
      <div class="ver">
        <div style="max-width:70%;">${s(a.footerNote||"Progress Result Card issued for parents & student review. For official board/transfer marks verification, obtain an Official Marksheet (DMC).")}</div>
        ${S?`<div style="display:flex;align-items:center;gap:8px;">${p}${f}</div>`:""}
      </div>
    </div>
  </div>
</body>
</html>`}function ee(a,n=[.11,.16,.3]){let e=String(a||"").trim();if(!/^#[0-9a-fA-F]{6}$/.test(e))return n;let t=parseInt(e.slice(1,3),16)/255,o=parseInt(e.slice(3,5),16)/255,r=parseInt(e.slice(5,7),16)/255;return[t,o,r]}function Y(a){return String(a??"").replace(/[\r\n\t]+/g," ").replace(/[—–]/g,"-").replace(/[·•]/g,"|").replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7E]/g,"").replace(/\s+/g," ").trim()}function he(a){return a.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)")}function K(a,n){let e=0;for(let t=0;t<a.length;t++){let o=a.charCodeAt(t);o===32||o===105||o===108||o===116||o===73||o===46||o===44?e+=n*.28:o>=65&&o<=90?e+=n*.66:o===109||o===119||o===77||o===87?e+=n*.78:e+=n*.52}return e}function j(a,n,e,t=4){let r=(Y(a)||"-").split(" "),i=[],c="";for(let l of r){let u=c?`${c} ${l}`:l;if(K(u,e)<=n)c=u;else{if(c&&(i.push(c),c="",i.length>=t))break;if(K(l,e)>n){let d="";for(let m of l)if(K(d+m+"..",e)>n&&d.length>0){if(i.push(d),d=m,i.length>=t)break}else d+=m;c=i.length<t?d:""}else c=l}}if(c&&i.length<t&&i.push(c),i.length===0)return["-"];if(i.length===t&&r.join(" ").length>i.join(" ").length+3){let l=i[t-1];i[t-1]=l.length>3?`${l.slice(0,l.length-2)}..`:`${l}..`}return i}var X=class{pages=[];currentOps=[];width;height;constructor(n,e){this.width=n,this.height=e,this.startPage()}startPage(){this.currentOps=[],this.pages.push(this.currentOps)}yPdf(n){return this.height-n}fillRect(n,e,t,o,r,i,c){let l=this.height-e-o;this.currentOps.push(`${r.toFixed(3)} ${i.toFixed(3)} ${c.toFixed(3)} rg ${n.toFixed(2)} ${l.toFixed(2)} ${t.toFixed(2)} ${o.toFixed(2)} re f`)}strokeRect(n,e,t,o,r,i,c,l=.6){let u=this.height-e-o;this.currentOps.push(`${l.toFixed(2)} w ${r.toFixed(3)} ${i.toFixed(3)} ${c.toFixed(3)} RG ${n.toFixed(2)} ${u.toFixed(2)} ${t.toFixed(2)} ${o.toFixed(2)} re S`)}drawLine(n,e,t,o,r,i,c,l=.5){this.currentOps.push(`${l.toFixed(2)} w ${r.toFixed(3)} ${i.toFixed(3)} ${c.toFixed(3)} RG ${n.toFixed(2)} ${this.yPdf(e).toFixed(2)} m ${t.toFixed(2)} ${this.yPdf(o).toFixed(2)} l S`)}drawText(n,e,t,o,r=!1,i=[.08,.11,.17]){let c=he(Y(n)),l=r?"/F2":"/F1";this.currentOps.push(`BT ${l} ${o.toFixed(2)} Tf ${i[0].toFixed(3)} ${i[1].toFixed(3)} ${i[2].toFixed(3)} rg 1 0 0 1 ${e.toFixed(2)} ${this.yPdf(t).toFixed(2)} Tm (${c}) Tj ET`)}getPageCount(){return this.pages.length}stampFooters(n){let e=this.pages.length;for(let t=0;t<e;t++){let o=this.pages[t],r=this.currentOps;this.currentOps=o;let i=this.height-26;this.drawLine(28,i,this.width-28,i,.85,.88,.92,.5),this.drawText(n,28,this.height-14,7.5,!1,[.42,.46,.54]);let c=`Page ${t+1} of ${e}`,l=K(c,7.5);this.drawText(c,this.width-28-l,this.height-14,7.5,!0,[.3,.35,.45]),this.currentOps=r}}buildBytes(){let n=new TextEncoder,e=[];e.push(`1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
`);let t=[],o=5,r=[];for(let p of this.pages){let _=o++,T=o++;t.push(_),r.push({pageId:_,streamId:T,streamBody:p.join(`
`)})}let i=t.map(p=>`${p} 0 R`).join(" ");e.push(`2 0 obj
<< /Type /Pages /Kids [ ${i} ] /Count ${t.length} >>
endobj
`),e.push(`3 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>
endobj
`),e.push(`4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>
endobj
`);for(let p of r){e.push(`${p.pageId} 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width.toFixed(2)} ${this.height.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${p.streamId} 0 R >>
endobj
`);let _=n.encode(p.streamBody).length;e.push(`${p.streamId} 0 obj
<< /Length ${_} >>
stream
${p.streamBody}
endstream
endobj
`)}let c=[],l=n.encode(`%PDF-1.4
%\xE2\xE3\xCF\xD3
`);c.push(l);let u=l.length,d=[0];for(let p of e){d.push(u);let _=n.encode(p);c.push(_),u+=_.length}let m=u,g=[`xref
0 ${d.length}
`,`0000000000 65535 f 
`];for(let p=1;p<d.length;p++)g.push(`${String(d[p]).padStart(10,"0")} 00000 n 
`);let b=`trailer
<< /Size ${d.length} /Root 1 0 R >>
startxref
${m}
%%EOF
`;c.push(n.encode(g.join("")+b));let y=c.reduce((p,_)=>p+_.length,0),S=new Uint8Array(y),f=0;for(let p of c)S.set(p,f),f+=p.length;return S}};function te(a,n){if(typeof window>"u"||typeof document>"u")return;let e=new Uint8Array(a.byteLength);e.set(a);let t=new Blob([e.buffer],{type:"application/pdf"}),o=URL.createObjectURL(t),r=document.createElement("a");r.href=o,r.download=n.endsWith(".pdf")?n:`${n}.pdf`,document.body.appendChild(r),r.click(),document.body.removeChild(r),setTimeout(()=>URL.revokeObjectURL(o),1500)}function ce(a){let i=ee(a.branding?.headerAccentColor,[.11,.16,.3]),c=a.branding?.schoolName?`${a.branding.schoolName} - ${a.title}`:a.title,l=new X(841.89,595.28),u=a.headers.length>0?a.headers:["Record"],d=u.length,m=u.map((v,w)=>{let x=Y(v).length;for(let P=0;P<Math.min(a.rows.length,40);P++){let A=Y(a.rows[P]?.[w]??"").length;A>x&&(x=A)}return Math.min(34,Math.max(8,x))}),g=m.reduce((v,w)=>v+w,0)||d,b=m.map(v=>v/g*785.89),y=d>12?6.5:d>9?7:7.8,S=y+2.6,f=v=>{let w=v?52:34;l.fillRect(28,20,785.89,w,i[0],i[1],i[2]),l.drawText(c,42,39,v?13:10.5,!0,[1,1,1]),v&&l.drawText(a.subtitle,42,57,8.2,!1,[.85,.9,.99]);let x=20+w+8,P=u.map((C,N)=>j(C,Math.max(24,b[N]-8),y,2)),k=Math.max(1,...P.map(C=>C.length))*(y+2.4)+10;l.fillRect(28,x,785.89,k,.93,.95,.98),l.strokeRect(28,x,785.89,k,.78,.82,.89,.6);let R=28;for(let C=0;C<d;C++)P[C].forEach((I,D)=>{l.drawText(I,R+4,x+11+D*(y+2.2),y,!0,[.15,.2,.3])}),C>0&&l.drawLine(R,x,R,x+k,.84,.87,.92,.4),R+=b[C];return x+k},p=f(!0);a.rows.length===0?(l.strokeRect(28,p,785.89,28,.85,.88,.92,.5),l.drawText(a.emptyMessage||"No student records matched the active filters.",40,p+17,8.5,!1,[.45,.5,.58])):a.rows.forEach((v,w)=>{let x=u.map((R,C)=>j(v[C]??"-",Math.max(24,b[C]-8),y,4)),A=Math.max(1,...x.map(R=>R.length))*S+8;p+A>559.28&&(l.startPage(),p=f(!1)),w%2===1&&l.fillRect(28,p,785.89,A,.98,.985,.995),l.strokeRect(28,p,785.89,A,.86,.89,.93,.45);let k=28;for(let R=0;R<d;R++)x[R].forEach((N,I)=>{l.drawText(N,k+4,p+10.5+I*S,y,R===0||R===1,[.12,.15,.22])}),R>0&&l.drawLine(k,p,k,p+A,.9,.92,.95,.35),k+=b[R];p+=A});let _=a.branding?.schoolName||"SoftCode School ERP",T=a.footerLabel||`${_} | Row-Wise Student Master Export`;l.stampFooters(`${T} | Generated ${new Date().toLocaleString()}`),te(l.buildBytes(),a.filename)}function Fe(a){let i=ee(a.branding?.headerAccentColor,[.19,.22,.56]),c=a.branding?.schoolName?`${a.branding.schoolName} - ${a.title}`:a.title,l=new X(595.28,841.89),u=b=>{let y=b?50:30;return l.fillRect(28,22,539.28,y,i[0],i[1],i[2]),l.drawText(c,40,40,b?12.5:10,!0,[1,1,1]),b&&l.drawText(a.subtitle,40,57,8,!1,[.85,.88,.99]),22+y+12},d=u(!0),m=b=>{let y=44;for(let S of b.sections){y+=18;let f=Math.ceil(S.items.length/2);y+=f*16+6}return y+=28,y+10};a.cards.forEach(b=>{let y=m(b);!a.singleDossierMode&&d+y>805.89&&d>95&&(l.startPage(),d=u(!1));let S=d;l.fillRect(28,d,539.28,38,.95,.96,.99),l.drawText(b.name||"Student",38,d+16,10.5,!0,[.08,.11,.22]),l.drawText(`Roll #${b.rollNo} | ${b.studentId} | ${b.gradeSection} | Admitted: ${b.admissionDate||"On file"}`,38,d+30,7.6,!1,[.36,.41,.51]);let f=`${b.feeStatus||"Active"} | ${b.feeAmountText}`,p=K(f,7.6);l.drawText(f,28+539.28-p-10,d+17,7.6,!0,[.1,.42,.3]);let _=`Attendance: ${b.attendanceText||"100%"}`,T=K(_,7.2);l.drawText(_,28+539.28-T-10,d+30,7.2,!1,[.32,.37,.48]),d+=44;let v=(539.28-24)/2;for(let w of b.sections)if(w.items.length!==0){d+28>805.89&&(l.strokeRect(28,S,539.28,Math.max(20,d-S),.8,.84,.9,.6),l.startPage(),d=u(!1),S=d),l.drawText(w.title.toUpperCase(),38,d+8,7.3,!0,[.25,.29,.72]),l.drawLine(38,d+11,28+539.28-10,d+11,.9,.92,.96,.5),d+=16;for(let x=0;x<w.items.length;x+=2){let P=w.items[x],A=w.items[x+1],k=j(P.value||"-",v-95,7.5,2),R=A?j(A.value||"-",v-95,7.5,2):[],N=Math.max(1,k.length,R.length)*10+4;d+N>805.89&&(l.strokeRect(28,S,539.28,Math.max(20,d-S),.8,.84,.9,.6),l.startPage(),d=u(!1),S=d);let I=(D,z,U)=>{let J=j(`${D.label}:`,92,7.4,1)[0];l.drawText(J,U,d+8,7.4,!1,[.42,.46,.55]),z.forEach((pe,me)=>{l.drawText(pe,U+94,d+8+me*9.5,7.5,!0,[.1,.13,.2])})};I(P,k,38),A&&I(A,R,44+v),d+=N}d+=4}l.strokeRect(28,S,539.28,Math.max(40,d-S+2),.78,.82,.9,.65),d+=14});let g=a.branding?.schoolName||"SoftCode School ERP";l.stampFooters(`${g} | Student Profile Dossier Export | Generated ${new Date().toLocaleString()}`),te(l.buildBytes(),a.filename)}function de(a){let i=ee(a.branding?.headerAccentColor,[.19,.22,.56]),c=a.branding?.schoolName?`${a.branding.schoolName} - ${a.title}`:a.title,l=new X(595.28,841.89),u=b=>{let y=b?50:30;return l.fillRect(28,22,539.28,y,i[0],i[1],i[2]),l.drawText(c,40,40,b?12.5:10,!0,[1,1,1]),b&&l.drawText(a.subtitle,40,57,8,!1,[.85,.88,.99]),22+y+12},d=u(!0);a.cards.length===0?(l.strokeRect(28,d,539.28,34,.85,.88,.92,.5),l.drawText(a.emptyMessage||"No records matched the active table view.",40,d+20,8.5,!1,[.45,.5,.58])):a.cards.forEach(y=>{let f=44+Math.ceil(Math.max(1,y.fields.length)/2)*18+14;d+f>805.89&&d>95&&(l.startPage(),d=u(!1));let p=d;l.fillRect(28,d,539.28,36,.95,.96,.99);let _=j(y.title||"Record",539.28-140,10,1)[0];l.drawText(_,38,d+15,10,!0,[.08,.11,.22]);let T=j(y.subtitle||"",539.28-140,7.4,1)[0];if(l.drawText(T,38,d+28,7.4,!1,[.36,.41,.51]),y.badgeText){let v=j(y.badgeText,120,7.5,1)[0],w=K(v,7.5);l.drawText(v,28+539.28-w-10,d+17,7.5,!0,[.22,.27,.68])}d+=42;for(let v=0;v<y.fields.length;v+=2){let w=y.fields[v],x=y.fields[v+1],P=j(w.value||"-",257.64-92,7.5,2),A=x?j(x.value||"-",257.64-92,7.5,2):[],R=Math.max(1,P.length,A.length)*10+5;d+R>805.89&&(l.strokeRect(28,p,539.28,Math.max(20,d-p),.8,.84,.9,.6),l.startPage(),d=u(!1),p=d);let C=(N,I,D)=>{let z=j(`${N.label}:`,88,7.4,1)[0];l.drawText(z,D,d+8,7.4,!1,[.42,.46,.55]),I.forEach((U,J)=>{l.drawText(U,D+90,d+8+J*9.5,7.5,!0,[.1,.13,.2])})};C(w,P,38),x&&C(x,A,44+257.64),d+=R}l.strokeRect(28,p,539.28,Math.max(40,d-p+4),.78,.82,.9,.65),d+=14});let m=a.branding?.schoolName||"SoftCode School ERP",g=a.footerLabel||`${m} | Cards Export`;l.stampFooters(`${g} | Generated ${new Date().toLocaleString()}`),te(l.buildBytes(),a.filename)}var fe="scs_school_table_schemas_v1",ye={owner_students_roster:"students_master",owner_overview_students:"students_master",owner_stage_wise:"students_master",principal_master_students:"students_master",principal_stage_wise:"students_master",owner_teachers_faculty:"teachers_master",owner_overview_teachers:"teachers_master",principal_master_teachers:"teachers_master",owner_overview_parents:"parents_master",owner_parents_directory:"parents_master",principal_master_parents:"parents_master",owner_overview_fee_cashiering:"fee_receipts_cashiering",owner_overview_recent_payments:"fee_receipts_cashiering",owner_payment_gateway:"fee_receipts_cashiering",principal_master_cashiering:"fee_receipts_cashiering",accountant_recent_receipts:"fee_receipts_cashiering",accountant_posted_receipts:"fee_receipts_cashiering",owner_gateway_pending_slips:"online_payment_slips",accountant_pending_slips:"online_payment_slips",parent_payment_history:"student_payment_history",owner_fee_defaulters:"fee_defaulters",owner_overview_defaulters:"fee_defaulters",accountant_defaulters:"fee_defaulters",owner_invoices:"fee_challans_invoices",accountant_challans:"fee_challans_invoices",owner_petty_vouchers:"petty_vouchers",accountant_petty_vouchers:"petty_vouchers",owner_daily_closing:"daily_closing_reconciliation",owner_audit_reconciliation:"daily_closing_reconciliation",accountant_closings:"daily_closing_reconciliation",owner_feed_table:"campus_notices_feed",teacher_feed_table:"campus_notices_feed",student_feed_table:"campus_notices_feed",parent_feed_table:"campus_notices_feed",owner_events:"events_calendar",teacher_events:"events_calendar",student_events:"events_calendar",parent_events:"events_calendar",teacher_homework:"owner_homework_log",student_homework:"owner_homework_log",parent_homework:"owner_homework_log",owner_audit_slc:"slc_certificates",principal_slc:"slc_certificates",owner_library_circulation:"library_circulation",principal_library_circulation:"library_circulation",student_library_loans:"library_circulation",parent_library_loans:"library_circulation",owner_marks_entry:"academics_gradebook_results",owner_class_results:"academics_gradebook_results",teacher_gradebook:"academics_gradebook_results",student_academics:"academics_gradebook_results",parent_academics:"academics_gradebook_results",student_attendance_log:"attendance_gate_logs",parent_gate_logs:"attendance_gate_logs",attendance_history_daily_log:"attendance_gate_logs",attendance_history_monthly:"attendance_period_summary",attendance_history_yearly:"attendance_yearly_summary",attendance_history_members:"attendance_member_matrix"},ae=[{tableId:"students_master",canonicalId:"students_master",title:"Students Master Directory",portals:"Owner, Principal",defaultHeaders:["Roll #","Student ID","Student Name","Gender","Date of Birth","B-Form / CNIC","Blood Group","Class / Grade","Section","Previous School","Merit Score","Father / Guardian","Relation","Guardian CNIC","Mobile & WhatsApp","Guardian Email","Occupation","Residential Address","Emergency Contact","Admission Fee","Monthly Tuition","Concession %","Due Bakaya","Fee Status","Attendance","Medical Notes","Admission Date"]},{tableId:"owner_admissions",canonicalId:"owner_admissions",title:"Admissions & Enrollment Applications",portals:"Owner, Principal",defaultHeaders:["Ref ID","Date","Roll #","Student Name","Gender","Date of Birth","B-Form / CNIC","Blood Group","Class / Grade","Section","Previous School","Merit Score","Father / Guardian","Relation","Guardian CNIC","Mobile & WhatsApp","Guardian Email","Occupation","Residential Address","Emergency Contact","Admission Fee","Monthly Tuition","Concession %","Fee Status","Source","Medical Notes","Status"]},{tableId:"teachers_master",canonicalId:"teachers_master",title:"Teachers & Faculty Directory",portals:"Owner, Principal",defaultHeaders:["Emp ID","Faculty Member","Gender","CNIC","Phone","Email","Address","Emergency Contact","Qualification","Previous Institute","Experience","Designation / Role","Subject & Dept","Assigned Grade","In-Charge Class","Weekly Periods","Contract Type","Monthly Salary","Bank & IBAN","Status"]},{tableId:"owner_portal_users",canonicalId:"owner_portal_users",title:"Role Portals & RBAC Users",portals:"Owner",defaultHeaders:["Full Name","Role","Staff / Roll ID","Designation","Department","Clearance Level","Branch","Email / Login","Phone","Linked Scope","Access PIN","Status"]},{tableId:"parents_master",canonicalId:"parents_master",title:"Parents & Guardians Directory",portals:"Owner, Principal",defaultHeaders:["Guardian Name","Phone","Children","CNIC","Fee Standing"]},{tableId:"fee_receipts_cashiering",canonicalId:"fee_receipts_cashiering",title:"Fee Cashiering & Receipts Ledger",portals:"Owner, Principal, Accountant",defaultHeaders:["Receipt #","Student","Channel & Ref","Desk","Amount"]},{tableId:"owner_finance_ledger",canonicalId:"owner_finance_ledger",title:"Fees & Finance Master Ledger",portals:"Owner",defaultHeaders:["Ref / Voucher #","Particulars / Description","Account Head","Payment Mode","Debit (Kharcha)","Credit (Aamdani)","Date"]},{tableId:"fee_defaulters",canonicalId:"fee_defaulters",title:"Fee Defaulters (Bakaya) Register",portals:"Owner, Accountant",defaultHeaders:["Student & Roll #","Guardian Contact","Unpaid Months","Remaining Bakaya"]},{tableId:"fee_challans_invoices",canonicalId:"fee_challans_invoices",title:"Master Invoices & Fee Challans",portals:"Owner, Accountant",defaultHeaders:["Invoice #","Type","Recipient","Role","Title & Line Items","Issue / Due Date","Gross","Discount","Tax","Net Total","Status"]},{tableId:"petty_vouchers",canonicalId:"petty_vouchers",title:"Counter Petty Cash Vouchers",portals:"Owner, Accountant",defaultHeaders:["Voucher #","Category","Description & Payee","Amount"]},{tableId:"daily_closing_reconciliation",canonicalId:"daily_closing_reconciliation",title:"Daily Rooznama & Cash Reconciliation",portals:"Owner, Accountant",defaultHeaders:["Closing Date","Counter Cash","Meezan Bank","HBL Branch","KuickPay Digital","Total Collected","System Billed","Variance","Notes","Owner Status"]},{tableId:"campus_notices_feed",canonicalId:"campus_notices_feed",title:"Campus Notices & Circulars Feed",portals:"Owner, Teacher, Student, Parent",defaultHeaders:["Title / Circular","Author","Target Class","Priority","Date"]},{tableId:"events_calendar",canonicalId:"events_calendar",title:"Events & Campus Calendar",portals:"Owner, Teacher, Student, Parent",defaultHeaders:["Event Title","Category","Date","Time","Venue","Chief Guest","Organizer","Coordinator","Budget (PKR)","Status","Description"]},{tableId:"principal_lesson_plans",canonicalId:"principal_lesson_plans",title:"Faculty Lesson Plans Register",portals:"Principal, Teacher (View/Submit)",defaultHeaders:["Teacher","Grade & Subject","Topic","Status"]},{tableId:"principal_substitutions",canonicalId:"principal_substitutions",title:"Substitute Period Arrangements",portals:"Principal, Teacher",defaultHeaders:["Ref #","Date","Absent Faculty","Assigned Substitute","Class & Subject","Period & Room","Status"]},{tableId:"principal_inspections",canonicalId:"principal_inspections",title:"Campus & Classroom Inspection Rounds",portals:"Principal",defaultHeaders:["Log #","Time","Campus Location","Uniform & Cleanliness","Teacher Punctuality","Notes & Action Items"]},{tableId:"principal_appraisals",canonicalId:"principal_appraisals",title:"Faculty Performance Appraisals",portals:"Principal",defaultHeaders:["Appraisal #","Faculty Member","Subject & Dept","Observation Score","Punctuality & Compliance","Observation Remarks","Status"]},{tableId:"principal_faculty_tasks",canonicalId:"principal_faculty_tasks",title:"Faculty Task Delegation & Duty Roster",portals:"Principal",defaultHeaders:["Task #","Assigned Faculty","Duty Title & Scope","Priority","Target Date","Status","Principal Verification"]},{tableId:"academics_gradebook_results",canonicalId:"academics_gradebook_results",title:"Gradebook Marks & Academic Results",portals:"Owner, Teacher, Student, Parent",defaultHeaders:["Student / Roll #","Subject","Obtained / Total","Grade"]},{tableId:"owner_library_catalog",canonicalId:"owner_library_catalog",title:"Library Book Catalog",portals:"Owner",defaultHeaders:["ISBN","Book Title & Author","Category / Genre","Grade Level","Rack Location","Copies (Avail / Total)"]},{tableId:"library_circulation",canonicalId:"library_circulation",title:"Library Book Circulation & Loans",portals:"Owner, Student",defaultHeaders:["Issue #","Book Title","ISBN","Borrower","Class / Dept","Due Date","Fine","Status"]},{tableId:"slc_certificates",canonicalId:"slc_certificates",title:"Student Leaving Certificates (SLC)",portals:"Owner, Principal",defaultHeaders:["Certificate No.","Student Name","Class","Admission Date","Leaving Date","Reason for Leaving","Conduct & Standing","Achievement","Clearance (4-Way)","Status"]},{tableId:"attendance_gate_logs",canonicalId:"attendance_gate_logs",title:"Gate & Biometric Attendance Logs",portals:"Owner, Principal, Teacher, Student, Parent",defaultHeaders:["Date","Time","Member","Status","Gate"]},{tableId:"attendance_period_summary",canonicalId:"attendance_period_summary",title:"Monthly & 6-Month Attendance Summary",portals:"Owner, Principal, Teacher, Student, Parent",defaultHeaders:["Month & Year","Working Days","Present","Late","Absent","Approved Leaves","Avg Check-In","Rate %","Standing"]},{tableId:"attendance_yearly_summary",canonicalId:"attendance_yearly_summary",title:"Multi-Year Attendance History (Min / Max / Total)",portals:"Owner, Principal, Teacher, Student, Parent",defaultHeaders:["Academic Year","Working Days","Present","Late","Absent","Approved Leaves","Peak Month (Max)","Lowest Month (Min)","Overall Rate %"]},{tableId:"attendance_member_matrix",canonicalId:"attendance_member_matrix",title:"Campus Role-Scoped Attendance Matrix",portals:"Owner, Principal, Teacher",defaultHeaders:["ID / Roll","Member Details","Role / Class","Total %","6-Month %","Min Period","Max Period","Attended / Days","Actions"]},{tableId:"attendance_roster_staff",canonicalId:"attendance_roster_staff",title:"Campus Staff Attendance Roster",portals:"Owner, Principal",defaultHeaders:["ID / Roll","Member Details","Father / Guardian","CNIC / B-Form","Gender","Role / Dept","Mobile / Phone","Status"]},{tableId:"attendance_roster_principals",canonicalId:"attendance_roster_principals",title:"Principals & Directorate Roster",portals:"Owner, Principal",defaultHeaders:["ID / Roll","Member Details","Father / Guardian","CNIC / B-Form","Gender","Role / Dept","Mobile / Phone","Status"]},{tableId:"owner_expenses",canonicalId:"owner_expenses",title:"School Expenses & Vendor Bills",portals:"Owner",defaultHeaders:["RECEIPT #","TITLE & PURPOSE","CATEGORY","VENDOR / PAYEE","DESCRIPTION","DATE","MODE","AMOUNT","STATUS"]},{tableId:"owner_medical",canonicalId:"owner_medical",title:"Student Health & Medical Records",portals:"Owner",defaultHeaders:["Roll #","Student","Blood Group","Vaccination","Allergies","Chronic Conditions","Emergency","Physician"]},{tableId:"owner_discipline",canonicalId:"owner_discipline",title:"Disciplinary & Conduct Incident Log",portals:"Owner",defaultHeaders:["Student","Category","Severity","Description","Action Taken","Fine","Status"]},{tableId:"owner_payroll",canonicalId:"owner_payroll",title:"Staff Payroll Register",portals:"Owner",defaultHeaders:["Staff Member","Month","Base Salary","Allowances","Deductions","Net Payable","Payment Method","Disbursed Date","Status"]},{tableId:"owner_staff_leaves",canonicalId:"owner_staff_leaves",title:"Staff Leave Applications",portals:"Owner",defaultHeaders:["Staff Member","Leave Type","Dates","Days","Reason","Status"]},{tableId:"owner_exams",canonicalId:"owner_exams",title:"Examinations & Datesheets",portals:"Owner",defaultHeaders:["Exam Title","Class","Start Date","Average GPA","Status"]},{tableId:"owner_subjects",canonicalId:"owner_subjects",title:"Subject Catalog & Class Map",portals:"Owner",defaultHeaders:["Subject Code","Subject Name","Assigned Class","Subject Type","Weekly Periods","Lead Teacher","Total / Passing Marks"]},{tableId:"owner_timetable",canonicalId:"owner_timetable",title:"Class Timetable Roster",portals:"Owner",defaultHeaders:["Period & Time","Class","Subject","Faculty Teacher","Classroom / Lab"]},{tableId:"owner_transport",canonicalId:"owner_transport",title:"School Bus & Transport Fleet",portals:"Owner",defaultHeaders:["Route Name","Vehicle #","Driver Name","Driver Phone","Monthly Fee","Capacity","Enrolled","Status"]},{tableId:"owner_hostel",canonicalId:"owner_hostel",title:"Hostel & Boarding Rooms",portals:"Owner",defaultHeaders:["Room #","Floor / Wing","Capacity","Occupied","Warden","Warden Phone","Mess Fee (PKR)","Residents","Status"]},{tableId:"owner_alumni",canonicalId:"owner_alumni",title:"Alumni & Graduate Archive",portals:"Owner",defaultHeaders:["Roll #","Graduate Name","Batch Year","Matric Class","SLC #","Institute / Career","Phone","Email","Achievements","GPA"]},{tableId:"owner_visitors",canonicalId:"owner_visitors",title:"Visitor Security & Gate Passes",portals:"Owner",defaultHeaders:["Pass #","Visitor Name","CNIC / Phone","Purpose","Host / Whom to Meet","Badge #","Vehicle #","Check-In / Out","Status"]},{tableId:"owner_assets",canonicalId:"owner_assets",title:"Campus Assets & Inventory Ledger",portals:"Owner",defaultHeaders:["Asset Code","Asset Name","Category","Location / Room","Qty","Unit Value (PKR)","Custodian","Last Serviced","Condition"]},{tableId:"owner_audit_waivers",canonicalId:"owner_audit_waivers",title:"Concession & Hardship Waivers",portals:"Owner",defaultHeaders:["Student Name","Class","Category","Original Fee","Concession % / Net","Reason / Justification","Authorizing Body","Approval Date"]},{tableId:"owner_audit_compliance",canonicalId:"owner_audit_compliance",title:"Regulatory & Compliance Audits",portals:"Owner",defaultHeaders:["Audit Area","Title & Standard","Regulatory Standard","Compliance Status","Responsible Officer","Last Checked","Next Renewal","Audit Inspector Notes"]},{tableId:"owner_homework_log",canonicalId:"owner_homework_log",title:"Teacher & Student Homework Register",portals:"Teacher, Student, Parent",defaultHeaders:["Title & Type","Subject","Topic / Chapter","Class & Section","Teacher","Assigned Date","Due Date & Time","Submission Mode","Max Marks","Files & Links","Status"]},{tableId:"owner_student_leaves",canonicalId:"owner_student_leaves",title:"Parent Student Leave Requests",portals:"Owner, Principal, Parent",defaultHeaders:["Child","From","To","Reason","Status"]},{tableId:"owner_fee_structure_catalog",canonicalId:"owner_fee_structure_catalog",title:"Campus & Wing Fee Structure Catalog",portals:"Owner, Principal",defaultHeaders:["CAMPUS & WING","CLASS / GRADE TIER","ADMISSION","TUITION (MO)","LAB","EXAM","TOTAL MO."]},{tableId:"owner_fee_deletion_audit",canonicalId:"owner_fee_deletion_audit",title:"Fee Deletion & Void Receipts Register",portals:"Owner",defaultHeaders:["RECEIPT #","STUDENT & CLASS","VOID REASON","DELETED BY","AMOUNT"]},{tableId:"owner_notice_read_receipts",canonicalId:"owner_notice_read_receipts",title:"Circular & Notice Reader Audit",portals:"Owner, Principal",defaultHeaders:["Reader Identity","Role & Role Badge","Class / Designation","Read Timestamp","Audit Status"]},{tableId:"attendance_roster_students",canonicalId:"attendance_roster_students",title:"Student Attendance & Identity Roster",portals:"Owner, Principal, Teacher",defaultHeaders:["ID / Roll","Member Details","Class / Section","Father / Guardian","CNIC / B-Form","Mobile / Phone","Check-In / Out","Status"]},{tableId:"attendance_roster_teachers",canonicalId:"attendance_roster_teachers",title:"Faculty Attendance & Identity Roster",portals:"Owner, Principal",defaultHeaders:["ID / Code","Faculty Member","Role / Dept","CNIC / B-Form","Mobile / Phone","Check-In / Out","Late Status","Status"]},{tableId:"attendance_marked_details",canonicalId:"attendance_marked_details",title:"Marked Attendance Verification Details",portals:"Owner, Principal, Teacher",defaultHeaders:["Date","ID / Roll","Member & Face","Category","Class / Dept","Father / Guardian","Phone","Check-In (IN)","Check-Out (OUT)","Verification","Status"]},{tableId:"owner_overview_branch_comparison",canonicalId:"owner_overview_branch_comparison",title:"Multi-Campus Branch Overview",portals:"Owner",defaultHeaders:["Campus Branch","Campus Principal","Wings","Students","Total Staff","Revenue (PKR)","Expenses (PKR)","Pending Dues","Pending Closings"]},{tableId:"owner_campus_directory_summary",canonicalId:"owner_campus_directory_summary",title:"Campus Directory Summary",portals:"Owner",defaultHeaders:["Campus Role / Group","Total Registered","Active / Present / Clear","Remaining / Away / Dues"]},{tableId:"owner_branch_financial_matrix",canonicalId:"owner_branch_financial_matrix",title:"Branch-Wise Financial & Closing Report",portals:"Owner",defaultHeaders:["Branch","Students","Revenue","Pending Dues","Closings"]},{tableId:"owner_wing_breakdown",canonicalId:"owner_wing_breakdown",title:"Academic Wing Breakdown",portals:"Owner",defaultHeaders:["Wing & Campus","Coordinator","Students","Faculty","Pending Dues"]},{tableId:"owner_all_personnel",canonicalId:"owner_all_personnel",title:"Complete Campus Personnel Directory",portals:"Owner",defaultHeaders:["Emp Code","Full Name","Hierarchy Tier","Branch & Wing","Designation","Phone","Today Status"]},{tableId:"owner_principals_directory",canonicalId:"owner_principals_directory",title:"Principals Executive Directory",portals:"Owner",defaultHeaders:["Emp Code","Principal Name","Father / Guardian","Branch & Wing","Designation","Department","CNIC","Phone","Email","Shift","Clearance Level","Portal PIN","Monthly Salary","Duty Status"]},{tableId:"owner_accountants_directory",canonicalId:"owner_accountants_directory",title:"Accountants & Fee Clerks Directory",portals:"Owner",defaultHeaders:["Emp Code","Accountant / Clerk Name","Branch & Wing","Role","Department","CNIC","Phone","Email","Counter Shift","Clearance Level","PIN","Monthly Salary","Last Active","Desk Status"]},{tableId:"owner_support_staff_directory",canonicalId:"owner_support_staff_directory",title:"Campus Support & Admin Staff",portals:"Owner",defaultHeaders:["Emp Code","Staff Member Name","Gender","Father / Guardian","Role","Department","CNIC","Phone","Email","Shift","Monthly Salary","Today Status"]},{tableId:"owner_permission_matrix",canonicalId:"owner_permission_matrix",title:"Role-Based Access Control Matrix",portals:"Owner",defaultHeaders:["Module / Feature Name","Description","Accountant Desk","Teacher Portal","Student Portal","Parent Portal"]},{tableId:"owner_teacher_arrears",canonicalId:"owner_teacher_arrears",title:"Faculty Salary Arrears & Tenure",portals:"Owner",defaultHeaders:["Teacher Name & Subject","Appointment Date","Tenure / Service Duration","Status","Monthly Salary","Unpaid Months","Remaining Salary Arrears"]},{tableId:"owner_profit_loss",canonicalId:"owner_profit_loss",title:"Profit & Loss Ledger Khata",portals:"Owner",defaultHeaders:["Month & Session","Tuition & Admissions Income","Transport Income","Gross Income (Aamdani)","Salaries Expense","Rent & Utilities","Operating Expenses (Kharcha)","Net Margin (Nafa / Naqsan)","Status"]},{tableId:"owner_rooznama_branch_matrix",canonicalId:"owner_rooznama_branch_matrix",title:"Multi-Branch Rooznama Consolidation",portals:"Owner",defaultHeaders:["Campus Branch","Cash","Meezan","HBL","Digital","Petty","Collected","Variance","Review Queue"]},{tableId:"owner_alerts_log",canonicalId:"owner_alerts_log",title:"Dispatched WhatsApp & SMS Alerts Log",portals:"Owner",defaultHeaders:["Alert Ref #","Recipient & Phone","Channel","Message Copy","Sent Timestamp","Delivery Status"]},{tableId:"owner_audit_trail",canonicalId:"owner_audit_trail",title:"System Audit Trail Log",portals:"Owner",defaultHeaders:["Audit ID & Time","Operator","Action & Category","Target Entity","Audit Details","Severity","Verified By"]},{tableId:"online_payment_slips",canonicalId:"online_payment_slips",title:"Online Payment Slips Awaiting Verification",portals:"Owner, Accountant",defaultHeaders:["Date & TXN / Challan","Student & Depositor","PK Channel & Proof TID","Slip Image","Amount","Verification"]},{tableId:"student_payment_history",canonicalId:"student_payment_history",title:"Student & Ward Payment History",portals:"Student, Parent",defaultHeaders:["Deposit Date & TXN","Paid By / Depositor","Channel & Proof TID","Slip Image","Deposit Amount","Status","Voucher"]},{tableId:"qr_verification_ledger",canonicalId:"qr_verification_ledger",title:"Cryptographic Print Verification Ledger",portals:"Owner, Principal, Teacher, Accountant",defaultHeaders:["Print Ref ID","Document Type","Student / Code","Exact Table & Row","Amount","Generated By","Scans","Status","Actions"]},{tableId:"qr_scan_audit_logs",canonicalId:"qr_scan_audit_logs",title:"QR Verification Scan Audit Logs",portals:"Owner, Principal, Teacher, Accountant",defaultHeaders:["Scanned At","Verdict","Source","Scanned Code / Print Ref","Table & Row","Creator","Verified By","Verification Details"]},{tableId:"owner_stock_movements",canonicalId:"owner_stock_movements",title:"Stock IN / OUT Movement Ledger",portals:"Owner",defaultHeaders:["Voucher Ref","Asset & Code","Direction","Qty & Stock Balance","Total Value","Handled By & Time"]},{tableId:"owner_live_timetable_sync",canonicalId:"owner_live_timetable_sync",title:"Live Timetable Auto-Sync",portals:"Owner, Principal",defaultHeaders:["Period & Time","Class & Subject","Assigned / Substitute Host","Status"]},{tableId:"attendance_role_access",canonicalId:"attendance_role_access",title:"Portal & Role Access Permissions",portals:"Owner, Principal",defaultHeaders:["Portal Role","Portal Access","Scan Students","Scan Teachers","Scan Staff","Scan Principal","Enroll Faces","Use Lite","Manual","Export"]},{tableId:"compliance_dsar_ledger",canonicalId:"compliance_dsar_ledger",title:"Guardian Biometric Consent & GDPR DSAR Ledger",portals:"Owner",defaultHeaders:["Student","Class / Grade","Guardian","Biometric Consent"]}],F={owner_admissions:[{key:"adm_name",label:"Student / Applicant Full Name"},{key:"adm_gender",label:"Gender"},{key:"adm_dob",label:"Date of Birth"},{key:"adm_bform",label:"Student B-Form / CNIC"},{key:"adm_blood",label:"Blood Group"},{key:"adm_class",label:"Admission Class / Grade"},{key:"adm_section",label:"Section Assignment"},{key:"adm_roll",label:"Assigned Roll No."},{key:"adm_prev_school",label:"Previous School Attended"},{key:"adm_score",label:"Entrance / Merit Score"},{key:"adm_father",label:"Father / Guardian Name"},{key:"adm_relation",label:"Relationship"},{key:"adm_cnic",label:"Guardian CNIC"},{key:"adm_phone",label:"Mobile & WhatsApp"},{key:"adm_email",label:"Guardian Email"},{key:"adm_occupation",label:"Guardian Occupation"},{key:"adm_address",label:"Permanent Residential Address"},{key:"adm_emergency",label:"Emergency Contact"},{key:"adm_fee",label:"Admission Fee (PKR)"},{key:"adm_tuition",label:"Monthly Tuition Fee (PKR)"},{key:"adm_discount",label:"Scholarship / Concession (%)"},{key:"adm_pay_status",label:"Payment Status"},{key:"adm_medical",label:"Health, Allergies & Medical Notes"}],students_master:[{key:"stu_roll",label:"Assigned Roll No."},{key:"stu_name",label:"Student Full Name"},{key:"stu_gender",label:"Gender"},{key:"stu_dob",label:"Date of Birth"},{key:"stu_bform",label:"Student B-Form / CNIC"},{key:"stu_blood",label:"Blood Group"},{key:"stu_grade",label:"Class & Grade"},{key:"stu_section",label:"Section"},{key:"stu_prev_school",label:"Previous School Attended"},{key:"stu_score",label:"Entrance / Merit Score"},{key:"stu_guardian",label:"Father / Guardian Name"},{key:"stu_relation",label:"Relationship"},{key:"stu_cnic",label:"Guardian CNIC"},{key:"stu_phone",label:"Mobile & WhatsApp"},{key:"stu_email",label:"Guardian Email"},{key:"stu_occupation",label:"Guardian Occupation"},{key:"stu_address",label:"Permanent Residential Address"},{key:"stu_emergency",label:"Emergency Contact"},{key:"stu_adm_fee",label:"Admission Fee (PKR)"},{key:"stu_fee_amount",label:"Monthly Tuition Fee (PKR)"},{key:"stu_discount",label:"Scholarship / Concession (%)"},{key:"stu_bakaya",label:"Due Bakaya (PKR)"},{key:"stu_fee_status",label:"Fee Status"},{key:"stu_medical",label:"Health, Allergies & Medical Notes"}],teachers_master:[{key:"t_name",label:"Teacher Full Name"},{key:"t_gender",label:"Gender"},{key:"t_cnic",label:"National CNIC Number"},{key:"t_phone",label:"Mobile & WhatsApp"},{key:"t_email",label:"Official Email Address"},{key:"t_address",label:"Permanent Residential Address"},{key:"t_emergency",label:"Emergency Contact"},{key:"t_qual",label:"Highest Degree / Qualification"},{key:"t_prev",label:"Previous School / Institute"},{key:"t_exp",label:"Teaching Experience (Years)"},{key:"t_role",label:"Faculty Designation / Role"},{key:"t_subject",label:"Subjects Taught / Department"},{key:"t_grade",label:"Assigned Grade / Class Level"},{key:"t_incharge",label:"Class Teacher In-Charge"},{key:"t_periods",label:"Weekly Periods Workload"},{key:"t_contract",label:"Employment Contract Type"},{key:"t_salary",label:"Monthly Base Salary (PKR)"},{key:"t_bank",label:"Bank Name"},{key:"t_account",label:"Account No. / IBAN"}],campus_notices_feed:[{key:"feed_target",label:"Target Class & Recipient Group"},{key:"feed_priority",label:"Purpose Category & Urgency Priority"},{key:"feed_title",label:"Notice / Circular Subject Title"},{key:"feed_body",label:"Official Instructions & Attachment"}],principal_lesson_plans:[{key:"lp_teacher",label:"Teacher Name & Grade / Section"},{key:"lp_subject",label:"Subject & Lecture Period"},{key:"lp_topic",label:"Topic Title & Learning Objectives"},{key:"lp_aids",label:"Teaching Aids, Homework & Status"}],fee_receipts_cashiering:[{key:"fee_student",label:"Student Selector & Details"},{key:"fee_payment",label:"Fee Month, Amount Paid & Payment Channel"},{key:"fee_notes",label:"Reference / Slip # & Counter Remarks"}],fee_challans_invoices:[{key:"ch_student",label:"Student Selector, Name & Class"},{key:"ch_amounts",label:"Billing Month, Tuition, Lab Fee & Due Date"}],daily_closing_reconciliation:[{key:"dc_date",label:"Closing Date & Opening Vault Cash"},{key:"dc_channels",label:"Cash, Meezan/HBL Bank & Digital Deposits"},{key:"dc_notes",label:"Petty Expenses, Slip # & Handover Note"}],owner_audit_reconciliation:[{key:"rec_date",label:"Closing Date"},{key:"rec_cashier",label:"Cashier / Bursar Name"},{key:"rec_cash",label:"Counter Cash Collected (PKR)"},{key:"rec_meezan",label:"Meezan Bank Deposit (PKR)"},{key:"rec_hbl",label:"HBL Bank Deposit (PKR)"},{key:"rec_kuickpay",label:"KuickPay / 1Link Digital (PKR)"},{key:"rec_billed",label:"Total System Billed Amount (PKR)"},{key:"rec_notes",label:"Auditor Verification & Notes"}],owner_principals_directory:[{key:"ex_emp_code",label:"Employee Code"},{key:"ex_name",label:"Full Name"},{key:"ex_father",label:"Father / Guardian Name"},{key:"ex_role",label:"Designation / Role Title"},{key:"ex_dept",label:"Department"},{key:"ex_phone",label:"Contact Phone"},{key:"ex_email",label:"Email Address"},{key:"ex_cnic",label:"CNIC Number"},{key:"ex_shift",label:"Duty Shift"},{key:"ex_salary",label:"Monthly Salary (PKR)"},{key:"ex_status",label:"Attendance / Duty Status"},{key:"ex_pin",label:"Portal Security PIN"},{key:"ex_wing_lock",label:"Wing Scope Lock"}],owner_accountants_directory:[{key:"ex_emp_code",label:"Employee Code"},{key:"ex_name",label:"Full Name"},{key:"ex_father",label:"Father / Guardian Name"},{key:"ex_role",label:"Designation / Role Title"},{key:"ex_dept",label:"Department"},{key:"ex_phone",label:"Contact Phone"},{key:"ex_email",label:"Email Address"},{key:"ex_cnic",label:"CNIC Number"},{key:"ex_shift",label:"Duty Shift"},{key:"ex_salary",label:"Monthly Salary (PKR)"},{key:"ex_status",label:"Attendance / Duty Status"},{key:"ex_pin",label:"Portal Security PIN"},{key:"ex_wing_lock",label:"Wing Scope Lock"}],owner_support_staff_directory:[{key:"ex_emp_code",label:"Employee Code"},{key:"ex_name",label:"Full Name"},{key:"ex_father",label:"Father / Guardian Name"},{key:"ex_role",label:"Designation / Role Title"},{key:"ex_dept",label:"Department"},{key:"ex_phone",label:"Contact Phone"},{key:"ex_email",label:"Email Address"},{key:"ex_cnic",label:"CNIC Number"},{key:"ex_shift",label:"Duty Shift"},{key:"ex_salary",label:"Monthly Salary (PKR)"},{key:"ex_status",label:"Attendance / Duty Status"}],owner_fee_structure_catalog:[{key:"fp_grade",label:"Class / Grade Tier"},{key:"fp_admission",label:"Admission (PKR)"},{key:"fp_tuition",label:"Tuition / Mo"},{key:"fp_lab",label:"Lab Fee"},{key:"fp_exam",label:"Exam Fee"},{key:"fp_sports",label:"Sports / Misc"}],owner_overview_branch_comparison:[{key:"br_code",label:"Branch Code"},{key:"br_name",label:"Campus Branch Name"},{key:"br_city",label:"City"},{key:"br_principal",label:"Campus Principal"},{key:"br_phone",label:"Phone"},{key:"br_address",label:"Campus Address"}],owner_wing_breakdown:[{key:"wg_name",label:"Wing Name"},{key:"wg_type",label:"Wing Category"},{key:"wg_grades",label:"Grade Range"},{key:"wg_head",label:"Wing Coordinator / Head"}],petty_vouchers:[{key:"pv_fields",label:"Voucher Category, Payee, Description & Amount"}],owner_homework_log:[{key:"hw_title",label:"Assignment Title & Type"},{key:"hw_subject",label:"Subject & Topic / Chapter"},{key:"hw_class",label:"Class / Grade & Section"},{key:"hw_dates",label:"Assigned Date, Due Date & Time"},{key:"hw_submission_mode",label:"Submission Mode, Priority & Est. Time"},{key:"hw_marks",label:"Max Marks & Status"},{key:"hw_desc",label:"Instructions & Problem Set"},{key:"hw_attachment",label:"Worksheet File & Reference Link"}],owner_student_leaves:[{key:"lv_child",label:"Selected Child"},{key:"lv_dates",label:"Date From & Date To"},{key:"lv_reason",label:"Reason for Absence"}],owner_medical:[{key:"rollNo",label:"Roll #"},{key:"studentName",label:"Student Name"},{key:"grade",label:"Class / Grade"},{key:"bloodGroup",label:"Blood Group"},{key:"vaccinationStatus",label:"Vaccination Status"},{key:"allergies",label:"Allergies"},{key:"chronicConditions",label:"Chronic Conditions"},{key:"emergencyContact",label:"Emergency Contact"},{key:"doctorName",label:"Physician Name"}],owner_discipline:[{key:"rollNo",label:"Roll #"},{key:"studentName",label:"Student Name"},{key:"grade",label:"Grade / Class"},{key:"category",label:"Category"},{key:"severity",label:"Severity"},{key:"description",label:"Violation Description"},{key:"actionTaken",label:"Action Taken"},{key:"fineAmount",label:"Fine Amount (PKR)"},{key:"status",label:"Status"}],owner_payroll:[{key:"staffName",label:"Staff / Faculty Name"},{key:"role",label:"Designation / Role"},{key:"month",label:"Payroll Month"},{key:"baseSalary",label:"Base Salary (PKR)"},{key:"allowances",label:"Allowances (PKR)"},{key:"deductions",label:"Deductions (PKR)"},{key:"status",label:"Disbursement Status"}],owner_staff_leaves:[{key:"staffName",label:"Staff Member"},{key:"leaveType",label:"Leave Type"},{key:"fromDate",label:"From Date"},{key:"toDate",label:"To Date"},{key:"totalDays",label:"Total Days"},{key:"reason",label:"Reason"},{key:"status",label:"Approval Status"}],owner_finance_ledger:[{key:"challanNo",label:"Ref / Voucher #"},{key:"title",label:"Particulars / Description"},{key:"studentName",label:"Student / Party Name"},{key:"grade",label:"Class / Section"},{key:"category",label:"Account Head / Gateway"},{key:"paymentMethod",label:"Payment Method"},{key:"type",label:"Entry Type"},{key:"amount",label:"Amount (PKR)"},{key:"date",label:"Date"},{key:"status",label:"Status"}],owner_invoices:[{key:"inv_type",label:"Invoice Category"},{key:"inv_role",label:"Recipient Role"},{key:"inv_recipient",label:"Recipient Name"},{key:"inv_subtext",label:"Recipient Subtext / Class / ID"},{key:"inv_title",label:"Invoice Title / Purpose"},{key:"inv_due",label:"Payment Due Date"},{key:"inv_items",label:"Itemized Particular Line Items"},{key:"inv_discount",label:"Concession / Discount (PKR)"},{key:"inv_notes",label:"Notes & Payment Instructions"}],library_circulation:[{key:"issueNo",label:"Issue Ref #"},{key:"bookTitle",label:"Book Title"},{key:"isbn",label:"ISBN"},{key:"borrowerName",label:"Borrower Name"},{key:"borrowerId",label:"Borrower ID / Roll #"},{key:"gradeOrDept",label:"Class / Department"},{key:"dueDate",label:"Due Date"},{key:"fineAmount",label:"Fine (PKR)"},{key:"status",label:"Status"}],owner_library_circulation:[{key:"issueNo",label:"Issue Ref #"},{key:"bookTitle",label:"Book Title"},{key:"isbn",label:"ISBN"},{key:"borrowerName",label:"Borrower Name"},{key:"borrowerId",label:"Borrower ID / Roll #"},{key:"gradeOrDept",label:"Class / Department"},{key:"dueDate",label:"Due Date"},{key:"fineAmount",label:"Fine (PKR)"},{key:"status",label:"Status"}],owner_library_catalog:[{key:"isbn",label:"ISBN"},{key:"title",label:"Book Title"},{key:"author",label:"Author"},{key:"category",label:"Subject / Category"},{key:"genre",label:"Genre"},{key:"academicGradeLevel",label:"Grade Level"},{key:"rackNo",label:"Rack Location"},{key:"totalCopies",label:"Total Copies"},{key:"availableCopies",label:"Available Copies"}],owner_exams:[{key:"examName",label:"Examination Title"},{key:"class",label:"Assigned Class / Grade"},{key:"startDate",label:"Start Date"},{key:"averageGPA",label:"Average GPA"},{key:"status",label:"Status"}],owner_subjects:[{key:"code",label:"Subject Code"},{key:"title",label:"Subject Name"},{key:"grade",label:"Assigned Class"},{key:"creditHours",label:"Weekly Periods"},{key:"teacher",label:"Lead Teacher"},{key:"passMarks",label:"Passing Marks"},{key:"totalMarks",label:"Total Marks"}],owner_timetable:[{key:"day",label:"Day"},{key:"period",label:"Period"},{key:"time",label:"Time Slot"},{key:"grade",label:"Class"},{key:"subject",label:"Subject"},{key:"teacher",label:"Faculty Teacher"},{key:"room",label:"Classroom / Lab"},{key:"deliveryMode",label:"Session Mode"}],owner_audit_waivers:[{key:"studentName",label:"Student Name & Roll #"},{key:"grade",label:"Class / Section"},{key:"category",label:"Waiver Category"},{key:"originalFee",label:"Original Fee (PKR)"},{key:"concessionLabel",label:"Concession % / Net Amount"},{key:"reason",label:"Justification / Reason"},{key:"authorizingBody",label:"Authorizing Body"},{key:"approvalDate",label:"Approval Date"}],owner_audit_compliance:[{key:"area",label:"Audit Area"},{key:"title",label:"Compliance Title"},{key:"standard",label:"Regulatory Standard"},{key:"status",label:"Status"},{key:"responsiblePerson",label:"Responsible Officer"},{key:"lastCheckedDate",label:"Last Checked"},{key:"nextRenewalDate",label:"Next Renewal"},{key:"notes",label:"Audit Notes"}],slc_certificates:[{key:"certificateNo",label:"Certificate No."},{key:"studentName",label:"Student Name"},{key:"grade",label:"Class / Grade"},{key:"admissionDate",label:"Admission Date"},{key:"leavingDate",label:"Leaving Date"},{key:"reasonForLeaving",label:"Reason for Leaving"},{key:"conductRating",label:"Conduct Rating"},{key:"achievement",label:"Academic Achievement"},{key:"status",label:"Status"}],owner_portal_users:[{key:"pu_name",label:"Full Name"},{key:"pu_role",label:"Portal Role"},{key:"pu_staff_id",label:"Staff / Roll ID"},{key:"pu_designation",label:"Designation"},{key:"pu_department",label:"Department"},{key:"pu_clearance",label:"Clearance Level"},{key:"pu_branch",label:"Branch"},{key:"pu_email",label:"Email / Login"},{key:"pu_phone",label:"Phone"},{key:"pu_linked",label:"Linked Scope"},{key:"pu_pin",label:"Access PIN"},{key:"pu_status",label:"Status"}],owner_expenses:[{key:"exp_title",label:"Expense Title / Description"},{key:"exp_category",label:"Expense Category"},{key:"exp_amount",label:"Amount (PKR)"},{key:"exp_vendor",label:"Vendor / Payee Name"},{key:"exp_method",label:"Payment Mode"},{key:"exp_date",label:"Expense Date"}],owner_transport:[{key:"tr_route",label:"Route Name"},{key:"tr_vehicle",label:"Vehicle #"},{key:"tr_driver",label:"Driver Name"},{key:"tr_phone",label:"Driver Phone"},{key:"tr_fee",label:"Monthly Fee (PKR)"},{key:"tr_capacity",label:"Seat Capacity"},{key:"tr_enrolled",label:"Enrolled Students"},{key:"tr_status",label:"Status"}],owner_hostel:[{key:"hs_room",label:"Room Number & Wing"},{key:"hs_floor",label:"Floor Assignment"},{key:"hs_capacity",label:"Bed Capacity"},{key:"hs_warden",label:"Hostel Warden"},{key:"hs_phone",label:"Warden Phone"},{key:"hs_mess",label:"Monthly Mess Fee (PKR)"}],owner_alumni:[{key:"al_roll",label:"Roll Number"},{key:"al_name",label:"Graduate Name"},{key:"al_year",label:"Passing Batch Year"},{key:"al_class",label:"Matric Class"},{key:"al_slc",label:"SLC Number"},{key:"al_institute",label:"Higher Institute / Career"},{key:"al_phone",label:"Phone"},{key:"al_email",label:"Email"},{key:"al_achievements",label:"Achievements"},{key:"al_gpa",label:"GPA / Marks"}],owner_visitors:[{key:"vs_name",label:"Visitor Full Name"},{key:"vs_cnic_phone",label:"CNIC or Mobile Phone"},{key:"vs_purpose",label:"Purpose of Visit"},{key:"vs_host",label:"Person / Office to Meet"},{key:"vs_badge",label:"Security Badge #"},{key:"vs_vehicle",label:"Vehicle Plate #"},{key:"vs_status",label:"Gate Status"}],owner_assets:[{key:"as_name",label:"Asset Name / Model"},{key:"as_category",label:"Asset Category"},{key:"as_location",label:"Location / Room"},{key:"as_qty",label:"Quantity"},{key:"as_value",label:"Unit Value (PKR)"},{key:"as_custodian",label:"Custodian / Assigned Staff"},{key:"as_condition",label:"Condition"}],owner_stock_movements:[{key:"stk_ref",label:"Voucher Reference #"},{key:"stk_item",label:"Asset Name & Code"},{key:"stk_dir",label:"Movement Direction (IN / OUT)"},{key:"stk_qty",label:"Quantity & Stock Balance"},{key:"stk_val",label:"Total Value (PKR)"},{key:"stk_handler",label:"Handled By & Timestamp"}],events_calendar:[{key:"ev_title",label:"Event Title"},{key:"ev_category",label:"Category"},{key:"ev_date",label:"Date"},{key:"ev_time",label:"Time Slot"},{key:"ev_venue",label:"Venue / Location"},{key:"ev_guest",label:"Chief Guest"},{key:"ev_organizer",label:"Organizer"},{key:"ev_coordinator",label:"Coordinator Teacher"},{key:"ev_budget",label:"Allocated Budget (PKR)"},{key:"ev_desc",label:"Description & Notes"}],owner_payment_gateway:[{key:"pg_student",label:"Student Name"},{key:"pg_grade",label:"Class / Grade"},{key:"pg_challan",label:"Challan / Voucher #"},{key:"pg_gateway",label:"Payment Method / Gateway"},{key:"pg_amount",label:"Amount (PKR)"},{key:"pg_surcharge",label:"Gateway Surcharge (PKR)"},{key:"pg_phone",label:"Sender Mobile / Phone"},{key:"pg_proof_ref",label:"Proof / Slip TID #"},{key:"pg_status",label:"Verification Status"},{key:"pg_notes",label:"Payment Note / Details"},{key:"pg_screenshot",label:"Deposit Slip Screenshot"}],principal_substitutions:[{key:"sub_teachers",label:"Absent Teacher & Assigned Substitute"},{key:"sub_class",label:"Class, Subject, Period & Room"}],principal_inspections:[{key:"ins_location",label:"Location / Wing & Uniform Rating"},{key:"ins_scores",label:"Cleanliness Rating & Faculty Punctuality"},{key:"ins_notes",label:"Inspection Notes & Corrective Action"}],principal_appraisals:[{key:"apr_teacher",label:"Faculty Member & Department"},{key:"apr_metrics",label:"Punctuality, Compliance & Score"},{key:"apr_remarks",label:"Observation Remarks"}],principal_faculty_tasks:[{key:"tsk_meta",label:"Assigned Faculty, Title & Priority"},{key:"tsk_details",label:"Target Date & Scope Instructions"}],attendance_roster_staff:[{key:"st_name",label:"Full Name"},{key:"st_father",label:"Father Name"},{key:"st_cnic",label:"CNIC Number"},{key:"st_role",label:"Role / Designation"},{key:"st_dept",label:"Department"},{key:"st_phone",label:"Phone"},{key:"st_gender",label:"Gender"}],attendance_roster_principals:[{key:"pr_name",label:"Full Name"},{key:"pr_father",label:"Father / Husband Name"},{key:"pr_cnic",label:"CNIC / National ID"},{key:"pr_role",label:"Designation"},{key:"pr_dept",label:"Directorate / Dept"},{key:"pr_phone",label:"Phone"},{key:"pr_gender",label:"Gender"}]},ue=class a{backend=oe(se);portalRole=E("owner");isOwner=ie(()=>this.portalRole()==="owner");schemas=E({});schemaRevision=E(0);columnManagerState=E({open:!1,tableId:"",tableTitle:"",detectedHeaders:[],initialTab:"columns"});rowFormModalState=E({open:!1,tableId:"",tableTitle:"",detectedHeaders:[]});cellEditorState=E(null);addRowRequest=E(null);confirmDialogState=E(null);printBranding=E(h({},L));statementModalState=E({open:!1,tableId:"",title:"",initialFormat:"80mm",directDataset:null});printStudioJumpRequest=E(null);activeTenantId="tenant-root-platform";persistHook=null;hasLoadedFromBackend=!1;statementProviders=new Map;tableRegistry=new Map;constructor(){this.loadFromLocalStorage()}registerPersistHook(n){this.persistHook=n}setTenantId(n){let e=(n||"").trim()||"tenant-root-platform";e!==this.activeTenantId&&(this.activeTenantId=e,this.hasLoadedFromBackend=!1,this.loadFromLocalStorage())}setPortalRole(n){this.portalRole.set(n||"owner"),n!=="owner"&&(this.closeColumnManager(),this.closeCellEditor(),this.closeRowFormModal(),this.cancelConfirm())}openConfirm(n){this.isOwner()&&this.confirmDialogState.set(h({confirmLabel:"Delete",cancelLabel:"Cancel",danger:!0},n))}cancelConfirm(){this.confirmDialogState.set(null)}acceptConfirm(){let n=this.confirmDialogState();this.confirmDialogState.set(null),n?.onConfirm&&n.onConfirm()}resolveCanonicalTableId(n){let e=String(n||"").trim();return ye[e]||e}getPortalTargetsLabel(n){let e=this.resolveCanonicalTableId(n),t=ae.find(o=>o.canonicalId===e||o.tableId===n);return t?t.portals:e.startsWith("principal_")?"Owner, Principal":e.startsWith("teacher_")?"Owner, Teacher":e.startsWith("accountant_")?"Owner, Accountant":e.startsWith("student_")?"Owner, Student":e.startsWith("parent_")?"Owner, Parent":"Owner Portal"}getCatalogTables(){let n=new Map;for(let e of ae)n.set(e.canonicalId,h({},e));for(let[e,t]of this.tableRegistry.entries()){let o=this.resolveCanonicalTableId(e);if(!n.has(o))n.set(o,{tableId:e,canonicalId:o,title:t.title||e.replace(/_/g," "),portals:this.getPortalTargetsLabel(e),defaultHeaders:t.detectedHeaders.map(r=>r.originalLabel)});else if(t.detectedHeaders.length>0){let r=n.get(o);r.defaultHeaders.length||(r.defaultHeaders=t.detectedHeaders.map(i=>i.originalLabel))}}return Array.from(n.values())}getDetectedHeadersForTable(n){let e=this.resolveCanonicalTableId(n),t=this.tableRegistry.get(n);if(t?.detectedHeaders?.length)return t.detectedHeaders;for(let[r,i]of this.tableRegistry.entries())if(this.resolveCanonicalTableId(r)===e&&i.detectedHeaders.length>0)return i.detectedHeaders;let o=ae.find(r=>r.canonicalId===e||r.tableId===n);return o?o.defaultHeaders.map((r,i)=>({index:i,originalLabel:r})):[]}registerTableElement(n,e,t){let o=this.tableRegistry.get(n);this.tableRegistry.set(n,{tableEl:e,title:t,detectedHeaders:o?.detectedHeaders||[],detectedRows:o?.detectedRows||[]})}updateRegisteredHeaders(n,e){let t=this.tableRegistry.get(n);t&&(t.detectedHeaders=e)}updateRegisteredRows(n,e){let t=this.tableRegistry.get(n);t&&(t.detectedRows=e)}unregisterTableElement(n){this.tableRegistry.delete(n)}getDetectedRowsForTable(n){let e=this.resolveCanonicalTableId(n),t=new Set,o=[],r=this.tableRegistry.get(n);if(r?.detectedRows?.length)for(let c of r.detectedRows)c.rowKey&&!t.has(c.rowKey)&&(t.add(c.rowKey),o.push(c));else for(let[c,l]of this.tableRegistry.entries())if(this.resolveCanonicalTableId(c)===e&&l.detectedRows.length>0){for(let u of l.detectedRows)u.rowKey&&!t.has(u.rowKey)&&(t.add(u.rowKey),o.push(u));break}let i=this.getSchema(e);for(let c of i.customRows||[])c.rowKey&&!t.has(c.rowKey)&&(t.add(c.rowKey),o.push({rowKey:c.rowKey,label:c.rowLabel||c.rowKey,isCustom:!0}));return o}getRowPositionOptions(n){let e=this.getDetectedRowsForTable(n),t=[{value:"__first__",label:"Top of table (First)"},{value:"__last__",label:"Bottom of table (Last)"}];for(let o of e){let r=(o.label||o.rowKey).slice(0,48);t.push({value:`after:${o.rowKey}`,label:`After: ${r}${o.isCustom?" (Added)":""}`})}return t}getTableColumnPositionOptions(n,e){let t=this.getSchema(n),o=this.getDetectedHeadersForTable(n),r=new Set((t.hiddenColumnLabels||[]).map(l=>l.trim().toLowerCase())),i=new Set(t.hiddenColumns||[]),c=[{value:"__last__",label:"At End (Default)"},{value:"__first__",label:"At Start (First)"}];for(let l of o){let u=(l.originalLabel||"").trim(),d=u.toLowerCase(),m=t.renamedHeadersByLabel?.[d]??t.renamedHeaders[l.index]??u;i.has(l.index)||d&&r.has(d)||c.push({value:`built:${u}`,label:`After: ${m}`})}for(let l of t.customColumns||[])l.scope!=="form"&&(e&&l.id===e||c.push({value:`custom:${l.id}`,label:`After: ${l.label}`}));return c}getTableManageableColumns(n,e){let t=this.getSchema(n),o=e&&e.length>0?e:this.getDetectedHeadersForTable(n),r=this.resolveOrderedColumns(n,o,t),i=[];for(let c of r)if(c.kind==="builtin"){if(c.hidden)continue;i.push({value:`builtin:${c.header.index}`,key:String(c.header.index),label:c.displayLabel,originalLabel:c.header.originalLabel,index:c.header.index,kind:"builtin"})}else i.push({value:`custom:${c.col.id}`,key:c.col.id,label:c.col.label,originalLabel:c.col.label,kind:"custom"});return i}getHiddenTableColumns(n,e){let t=this.getSchema(n),o=e&&e.length>0?e:this.getDetectedHeadersForTable(n),r=new Set((t.hiddenColumnLabels||[]).map(u=>u.trim().toLowerCase())),i=new Set(t.hiddenColumns||[]),c=t.tableId===n,l=[];for(let u of o){let d=(u.originalLabel||"").trim(),m=d.toLowerCase();if(!(i.has(u.index)||(m?r.has(m):!1)))continue;let b=t.renamedHeadersByLabel?.[m]??(c?t.renamedHeaders[u.index]:void 0);l.push({index:u.index,originalLabel:d,displayLabel:b&&b.trim()?b.trim():d})}return l}getFormAnchorOptions(n,e){let t=this.resolveCanonicalTableId(n),o=this.getSchema(t),r=new Set((o.hiddenFormFields||[]).map(u=>u.trim())),i=(F[n]||F[t]||[]).filter(u=>!r.has(u.key)),c=[{key:"__last__",label:"At Bottom (End of Form)"},{key:"__first__",label:"At Top (First Field)"}];for(let u of i)c.push({key:u.key,label:`After: ${u.label}`});let l=(o.customColumns||[]).filter(u=>(!u.scope||u.scope==="form"||u.scope==="both")&&u.id!==e);for(let u of l)c.push({key:`custom:${u.id}`,label:`After: ${u.label}`});return c}isFormFieldHidden(n,e){return!n||!e?!1:(this.getSchema(n).hiddenFormFields||[]).includes(e.trim())}getFormManageableFields(n){let e=this.resolveCanonicalTableId(n),t=this.getSchema(e),o=new Set((t.hiddenFormFields||[]).map(l=>l.trim())),i=(F[n]||F[e]||[]).filter(l=>!o.has(l.key)).map(l=>({value:`builtin:${l.key}`,key:l.key,label:l.label,kind:"builtin"})),c=(t.customColumns||[]).filter(l=>!l.scope||l.scope==="form"||l.scope==="both");for(let l of c)i.push({value:`custom:${l.id}`,key:l.id,label:l.label,kind:"custom"});return i}getHiddenFormFields(n){let e=this.resolveCanonicalTableId(n),o=this.getSchema(e).hiddenFormFields||[];if(o.length===0)return[];let r=new Map;for(let i of F[e]||[])r.set(i.key,i.label);for(let i of F[n]||[])r.set(i.key,i.label);return o.filter(i=>r.has(i)||!F[n]).map(i=>({key:i,label:r.get(i)||i}))}hideFormField(n,e){if(!this.isOwner())return;let t=(e||"").trim();if(!t)return;let o=this.mutateSchema(n,r=>{let i=new Set(r.hiddenFormFields||[]);return i.add(t),$(h({},r),{hiddenFormFields:Array.from(i)})});this.backend.saveSchoolTableSchema(o,this.getSchema(o))}restoreFormField(n,e){if(!this.isOwner())return;let t=(e||"").trim();if(!t)return;let o=this.mutateSchema(n,r=>$(h({},r),{hiddenFormFields:(r.hiddenFormFields||[]).filter(i=>i!==t)}));this.backend.saveSchoolTableSchema(o,this.getSchema(o))}restoreAllFormFields(n){if(!this.isOwner())return;let e=this.mutateSchema(n,t=>$(h({},t),{hiddenFormFields:[]}));this.backend.saveSchoolTableSchema(e,this.getSchema(e))}hasCustomColumnsAtSlot(n,e){return(this.getSchema(n).customColumns||[]).length===0?!1:this.getCustomColumnsForSlot(n,e).length>0}resolveFormRootSlot(n,e,t){let o=n,r=new Set;for(;o;){let i=(o.insertAfterFormField||"").trim();if(!i||i==="__last__"||i==="__bottom__")return"__bottom__";if(i==="__first__")return"__first__";if(i.startsWith("custom:")){let c=i.slice(7).trim();if(!c||r.has(c))return"__bottom__";r.add(c),o=e.get(c);continue}return t.has(i)?i:"__bottom__"}return"__bottom__"}getCustomColumnsForSlot(n,e){let t=this.resolveCanonicalTableId(n),o=(this.getSchema(t).customColumns||[]).filter(p=>!p.scope||p.scope==="form"||p.scope==="both");if(o.length===0)return[];let r=["sec_01","sec_02","sec_03","sec_04","sec_05","stu_identity","stu_fee","t_sec_1","t_sec_2","t_sec_3","t_sec_4"],i=new Set([...(F[n]||[]).map(p=>p.key),...(F[t]||[]).map(p=>p.key),...r]),c=(e||"__bottom__").trim(),l=c==="__last__"?"__bottom__":c,u=new Map;for(let p of o)u.set(p.id,p);let d=o.filter(p=>this.resolveFormRootSlot(p,u,i)===l);if(d.length<=1)return d;let m=new Set(d.map(p=>p.id)),g=new Map,b=[];for(let p of d){let _=(p.insertAfterFormField||"").trim();if(_.startsWith("custom:")){let T=_.slice(7).trim();if(m.has(T)&&T!==p.id){let v=g.get(T)||[];v.push(p),g.set(T,v);continue}}b.push(p)}let y=[],S=new Set,f=p=>{if(!S.has(p.id)){S.add(p.id),y.push(p);for(let _ of g.get(p.id)||[])f(_)}};for(let p of b)f(p);for(let p of d)f(p);return y}describeColumnTablePosition(n,e){let t=(e.insertAfterColumn||"").trim();if(!t||t==="__last__")return"Table: End (Before Actions)";if(t==="__first__")return"Table: First Column";if(t.startsWith("built:"))return`Table: After ${t.slice(6)}`;if(t.startsWith("custom:")){let o=t.slice(7);return`Table: After ${(this.getSchema(n).customColumns||[]).find(i=>i.id===o)?.label||"Custom Column"}`}return`Table: After ${t}`}describeColumnFormPosition(n,e){let t=(e.insertAfterFormField||"").trim();if(!t||t==="__last__"||t==="__bottom__")return"Form: Bottom";if(t==="__first__")return"Form: Top (First)";let o=this.resolveCanonicalTableId(n);return`Form: After ${((F[n]||F[o]||[]).find(i=>i.key===t)||(F[o]||[]).find(i=>i.key===t))?.label||t}`}resolveOrderedColumns(n,e,t,o){let r=t||this.getSchema(n),i=r.tableId===n,c=new Set((r.hiddenColumnLabels||[]).map(f=>f.trim().toLowerCase())),l=new Set(r.hiddenColumns||[]),u=e.map(f=>{let p=(f.originalLabel||"").trim(),_=p.toLowerCase(),T=r.renamedHeadersByLabel?.[_]??(i?r.renamedHeaders[f.index]:void 0),v=T&&T.trim()?T.trim():p,w=o?o.has(f.index):l.has(f.index)||(_?c.has(_):!1);return{kind:"builtin",header:f,displayLabel:v,hidden:w}}),d=[...r.customColumns||[]].filter(f=>!f.scope||f.scope==="table"||f.scope==="both");if(d.length===0)return u;let m=new Map,g=(f,p)=>{if(f.kind!=="builtin")return!1;let _=p.replace(/^built:/i,"").trim().toLowerCase();if(!_)return!1;let T=f.header.originalLabel.trim().toLowerCase(),v=f.displayLabel.trim().toLowerCase();return T===_||v===_},b=(f,p)=>{let _=(p||"").trim();if(!_||_==="__last__")return u.push({kind:"custom",col:f}),!0;if(_==="__first__"){let w=m.get("__first__")||0;return u.splice(Math.min(w,u.length),0,{kind:"custom",col:f}),m.set("__first__",w+1),!0}if(_.startsWith("custom:")){let w=_.slice(7).trim(),x=u.findIndex(P=>P.kind==="custom"&&P.col.id===w);if(x>=0){let P=m.get(_)||0;return u.splice(Math.min(x+1+P,u.length),0,{kind:"custom",col:f}),m.set(_,P+1),!0}return!1}let T=_.startsWith("built:")?_.slice(6):_,v=u.findIndex(w=>g(w,T));if(v>=0){let w=`built:${T.trim().toLowerCase()}`,x=m.get(w)||0;return u.splice(Math.min(v+1+x,u.length),0,{kind:"custom",col:f}),m.set(w,x+1),!0}return!1},y=[];for(let f of d){let p=(f.insertAfterColumn||"").trim();p.startsWith("custom:")?y.push(f):b(f,p||"__last__")||u.push({kind:"custom",col:f})}let S=y.length+2;for(;y.length>0&&S-- >0;){let f=[],p=!1;for(let _ of y)b(_,_.insertAfterColumn||"__last__")?p=!0:f.push(_);if(y=f,!p)break}for(let f of y)u.push({kind:"custom",col:f});return u}getSchema(n){let e=this.resolveCanonicalTableId(n),t=this.schemas(),o=t[e]||t[n];return o?$(h({},o),{tableId:e,customTitle:o.customTitle||"",hiddenColumns:o.hiddenColumns||[],hiddenColumnLabels:o.hiddenColumnLabels||[],hiddenFormFields:o.hiddenFormFields||[],renamedHeaders:o.renamedHeaders||{},renamedHeadersByLabel:o.renamedHeadersByLabel||{},customColumns:o.customColumns||[],customRows:o.customRows||[],customCells:o.customCells||{},cellMeta:o.cellMeta||{}}):{tableId:e,customTitle:"",hiddenColumns:[],hiddenColumnLabels:[],hiddenFormFields:[],renamedHeaders:{},renamedHeadersByLabel:{},customColumns:[],customRows:[],customCells:{},cellMeta:{}}}exportSchemas(){try{return JSON.parse(JSON.stringify(this.schemas()))}catch{return{}}}importSchemas(n,e=!1){if(!n||typeof n!="object"||Array.isArray(n))return;let t=e?{}:h({},this.schemas());for(let[o,r]of Object.entries(n)){if(!r||typeof r!="object")continue;let i=this.resolveCanonicalTableId(String(r.tableId||o));t[i]=this.normalizeSchemaObject(i,r)}this.schemas.set(t),this.saveToLocalStorageOnly(),this.schemaRevision.update(o=>o+1)}mergeMissingSchemas(n){if(!n||typeof n!="object"||Array.isArray(n))return;let e=h({},this.schemas()),t=!1;for(let[o,r]of Object.entries(n)){if(!r||typeof r!="object")continue;let i=this.resolveCanonicalTableId(String(r.tableId||o));e[i]||(e[i]=this.normalizeSchemaObject(i,r),t=!0)}t&&(this.schemas.set(e),this.saveToLocalStorageOnly(),this.schemaRevision.update(o=>o+1))}normalizeSchemaObject(n,e){return{tableId:n,customTitle:typeof e.customTitle=="string"?e.customTitle:"",hiddenColumns:Array.isArray(e.hiddenColumns)?e.hiddenColumns.map(t=>Number(t)).filter(t=>Number.isInteger(t)&&t>=0):[],hiddenColumnLabels:Array.isArray(e.hiddenColumnLabels)?e.hiddenColumnLabels.map(t=>String(t).trim()).filter(Boolean):[],hiddenFormFields:Array.isArray(e.hiddenFormFields)?e.hiddenFormFields.map(t=>String(t).trim()).filter(Boolean):[],renamedHeaders:e.renamedHeaders&&typeof e.renamedHeaders=="object"?h({},e.renamedHeaders):{},renamedHeadersByLabel:e.renamedHeadersByLabel&&typeof e.renamedHeadersByLabel=="object"?h({},e.renamedHeadersByLabel):{},customColumns:Array.isArray(e.customColumns)?e.customColumns.filter(t=>t&&t.id&&t.label).map(t=>h(h(h({id:String(t.id),label:String(t.label),type:["text","number","date","badge","select"].includes(t.type)?t.type:"text",defaultValue:String(t.defaultValue??""),options:Array.isArray(t.options)?t.options.map(o=>String(o)).filter(Boolean):void 0,required:!!t.required},t.insertAfterColumn?{insertAfterColumn:String(t.insertAfterColumn).trim()}:{}),t.insertAfterFormField?{insertAfterFormField:String(t.insertAfterFormField).trim()}:{}),t.scope&&["table","form","both"].includes(t.scope)?{scope:t.scope}:{})):[],customRows:Array.isArray(e.customRows)?e.customRows.filter(t=>t&&t.rowKey).map(t=>$(h({rowKey:String(t.rowKey),rowLabel:String(t.rowLabel||"")},t.insertAfterRowKey?{insertAfterRowKey:String(t.insertAfterRowKey).trim()}:{}),{values:t.values&&typeof t.values=="object"?h({},t.values):{},submittedByName:String(t.submittedByName||""),submittedByRole:String(t.submittedByRole||"owner"),createdAt:String(t.createdAt||"")})):[],customCells:e.customCells&&typeof e.customCells=="object"?h({},e.customCells):{},cellMeta:e.cellMeta&&typeof e.cellMeta=="object"?h({},e.cellMeta):{}}}async loadFromBackend(){try{let n=await this.backend.getSchoolTableSchemas();n?.ok&&n.schemas&&typeof n.schemas=="object"&&(this.hasLoadedFromBackend=!0,Object.keys(n.schemas).length>0&&this.importSchemas(n.schemas,!0))}catch{}}openColumnManager(n,e,t,o="columns"){if(!this.isOwner())return;let r=t&&t.length>0?t:this.getDetectedHeadersForTable(n);this.columnManagerState.set({open:!0,tableId:n,tableTitle:e||n,detectedHeaders:r,initialTab:o})}switchManagedTable(n){if(!this.isOwner())return;let e=this.getDetectedHeadersForTable(n.tableId);this.columnManagerState.set({open:!0,tableId:n.tableId,tableTitle:n.title,detectedHeaders:e,initialTab:this.columnManagerState().initialTab||"columns"})}closeColumnManager(){let n=this.columnManagerState();n.open&&this.columnManagerState.set($(h({},n),{open:!1}))}openRowFormModal(n,e,t){this.openColumnManager(n,e,t,"rows")}closeRowFormModal(){let n=this.rowFormModalState();n.open&&this.rowFormModalState.set($(h({},n),{open:!1}))}openCellEditor(n){this.isOwner()&&this.cellEditorState.set($(h({},n),{open:!0}))}closeCellEditor(){this.cellEditorState.set(null)}triggerAddRow(n,e){this.isOwner()&&this.addRowRequest.set({tableId:n,tableTitle:e,seq:Date.now()})}updateTableTitle(n,e){if(!this.isOwner())return;let t=(e||"").trim(),o=this.mutateSchema(n,r=>$(h({},r),{customTitle:t}));this.backend.saveSchoolTableSchema(o,this.getSchema(o))}toggleColumnVisibility(n,e,t){if(!this.isOwner())return;let o=this.mutateSchema(n,r=>{let i=new Set(r.hiddenColumns),c=new Set((r.hiddenColumnLabels||[]).map(u=>u.toLowerCase())),l=(t||"").trim().toLowerCase();return i.has(e)||l&&c.has(l)?(i.delete(e),l&&c.delete(l)):(i.add(e),l&&c.add(l)),$(h({},r),{hiddenColumns:Array.from(i).sort((u,d)=>u-d),hiddenColumnLabels:Array.from(c)})});this.backend.saveSchoolTableSchema(o,this.getSchema(o))}hideTableColumn(n,e,t){if(!this.isOwner())return;let o=this.mutateSchema(n,r=>{let i=new Set(r.hiddenColumns),c=new Set((r.hiddenColumnLabels||[]).map(u=>u.toLowerCase())),l=(t||"").trim().toLowerCase();return i.add(e),l&&c.add(l),$(h({},r),{hiddenColumns:Array.from(i).sort((u,d)=>u-d),hiddenColumnLabels:Array.from(c)})});this.backend.saveSchoolTableSchema(o,this.getSchema(o))}restoreTableColumn(n,e,t){if(!this.isOwner())return;let o=this.mutateSchema(n,r=>{let i=new Set(r.hiddenColumns),c=new Set((r.hiddenColumnLabels||[]).map(u=>u.toLowerCase())),l=(t||"").trim().toLowerCase();return i.delete(e),l&&c.delete(l),$(h({},r),{hiddenColumns:Array.from(i).sort((u,d)=>u-d),hiddenColumnLabels:Array.from(c)})});this.backend.saveSchoolTableSchema(o,this.getSchema(o))}restoreAllTableColumns(n){if(!this.isOwner())return;let e=this.mutateSchema(n,t=>$(h({},t),{hiddenColumns:[],hiddenColumnLabels:[]}));this.backend.saveSchoolTableSchema(e,this.getSchema(e))}renameColumn(n,e,t,o){if(!this.isOwner())return;let r=(t||"").trim(),i=(o||"").trim().toLowerCase(),c=this.mutateSchema(n,l=>{let u=h({},l.renamedHeaders),d=h({},l.renamedHeadersByLabel||{});return!r||r===o?(delete u[e],i&&delete d[i]):(u[e]=r,i&&(d[i]=r)),$(h({},l),{renamedHeaders:u,renamedHeadersByLabel:d})});this.backend.saveSchoolTableSchema(c,this.getSchema(c))}mapFormAnchorToTableColumn(n,e){let t=this.resolveCanonicalTableId(n),o=(e||"").trim();if(!o||o==="__last__"||o==="__bottom__")return"__last__";if(o==="__first__")return"__first__";if(o.startsWith("custom:"))return o;let r={adm_roll:"built:Roll #",stu_roll:"built:Roll #",adm_name:"built:Student Name",stu_name:"built:Student Name",stu_identity:"built:Student Name",adm_gender:"built:Gender",stu_gender:"built:Gender",adm_dob:"built:Date of Birth",stu_dob:"built:Date of Birth",adm_bform:"built:B-Form / CNIC",stu_bform:"built:B-Form / CNIC",adm_blood:"built:Blood Group",stu_blood:"built:Blood Group",adm_class:"built:Class / Grade",stu_grade:"built:Class / Grade",adm_section:"built:Section",stu_section:"built:Section",adm_prev_school:"built:Previous School",stu_prev_school:"built:Previous School",adm_score:"built:Merit Score",stu_score:"built:Merit Score",adm_father:"built:Father / Guardian",stu_guardian:"built:Father / Guardian",adm_relation:"built:Relation",stu_relation:"built:Relation",adm_cnic:"built:Guardian CNIC",stu_cnic:"built:Guardian CNIC",adm_phone:"built:Mobile & WhatsApp",stu_phone:"built:Mobile & WhatsApp",adm_email:"built:Guardian Email",stu_email:"built:Guardian Email",adm_occupation:"built:Occupation",stu_occupation:"built:Occupation",adm_address:"built:Residential Address",stu_address:"built:Residential Address",adm_emergency:"built:Emergency Contact",stu_emergency:"built:Emergency Contact",adm_fee:"built:Admission Fee",stu_adm_fee:"built:Admission Fee",adm_tuition:"built:Monthly Tuition",stu_fee_amount:"built:Monthly Tuition",stu_fee:"built:Monthly Tuition",adm_discount:"built:Concession %",stu_discount:"built:Concession %",stu_bakaya:"built:Due Bakaya",adm_pay_status:"built:Fee Status",stu_fee_status:"built:Fee Status",adm_medical:"built:Medical Notes",stu_medical:"built:Medical Notes"};if(t==="owner_admissions"||t==="students_master")return r[o]||"__last__";let i={t_name:"built:Faculty Member",t_gender:"built:Gender",t_cnic:"built:CNIC",t_phone:"built:Phone",t_email:"built:Email",t_address:"built:Address",t_emergency:"built:Emergency Contact",t_qual:"built:Qualification",t_prev:"built:Previous Institute",t_exp:"built:Experience",t_role:"built:Designation / Role",t_subject:"built:Subjects / Dept",t_grade:"built:Assigned Grade",t_incharge:"built:In-Charge Class",t_periods:"built:Weekly Periods",t_contract:"built:Contract Type",t_salary:"built:Salary",t_bank:"built:Bank & IBAN",t_account:"built:Bank & IBAN",t_sec_1:"built:Emergency Contact",t_sec_2:"built:Experience",t_sec_3:"built:Weekly Periods",t_sec_4:"built:Bank & IBAN"};if(t==="teachers_master"&&i[o])return i[o];let c={pu_name:"built:Full Name",pu_role:"built:Role",pu_staff_id:"built:Staff / Roll ID",pu_designation:"built:Designation",pu_department:"built:Department",pu_clearance:"built:Clearance Level",pu_branch:"built:Branch",pu_email:"built:Email / Login",pu_phone:"built:Phone",pu_linked:"built:Linked Scope",pu_pin:"built:Access PIN",pu_status:"built:Status"};if(t==="owner_portal_users"&&c[o])return c[o];let l={events_calendar:{ev_title:"built:Event Title",ev_category:"built:Category",ev_date:"built:Date",ev_time:"built:Time",ev_venue:"built:Venue",ev_guest:"built:Chief Guest",ev_organizer:"built:Organizer",ev_coordinator:"built:Coordinator",ev_budget:"built:Budget (PKR)",ev_desc:"built:Description"},owner_homework_log:{hw_title:"built:Title & Type",hw_subject:"built:Subject",hw_meta:"built:Subject",hw_class:"built:Class & Section",hw_dates:"built:Due Date & Time",hw_submission_mode:"built:Submission Mode",hw_marks:"built:Max Marks",hw_desc:"built:Title & Type",hw_attachment:"built:Files & Links"},owner_transport:{tr_route:"built:Route Name",tr_vehicle:"built:Vehicle #",tr_driver:"built:Driver Name",tr_phone:"built:Driver Phone",tr_fee:"built:Monthly Fee",tr_capacity:"built:Capacity",tr_enrolled:"built:Enrolled",tr_status:"built:Status"},owner_hostel:{hs_room:"built:Room #",hs_floor:"built:Floor / Wing",hs_capacity:"built:Capacity",hs_warden:"built:Warden",hs_phone:"built:Warden Phone",hs_mess:"built:Mess Fee (PKR)"},owner_alumni:{al_roll:"built:Roll #",al_name:"built:Graduate Name",al_year:"built:Batch Year",al_class:"built:Matric Class",al_slc:"built:SLC #",al_institute:"built:Institute / Career",al_phone:"built:Phone",al_email:"built:Email",al_achievements:"built:Achievements",al_gpa:"built:GPA"},owner_visitors:{vs_name:"built:Visitor Name",vs_cnic_phone:"built:CNIC / Phone",vs_purpose:"built:Purpose",vs_host:"built:Host / Whom to Meet",vs_badge:"built:Badge #",vs_vehicle:"built:Vehicle #",vs_status:"built:Status"},owner_assets:{as_name:"built:Asset Name",as_category:"built:Category",as_location:"built:Location / Room",as_qty:"built:Qty",as_value:"built:Unit Value (PKR)",as_custodian:"built:Custodian",as_condition:"built:Condition"},attendance_roster_staff:{st_name:"built:Member Details",st_father:"built:Father / Guardian",st_cnic:"built:CNIC / B-Form",st_role:"built:Role / Dept",st_dept:"built:Role / Dept",st_phone:"built:Mobile / Phone",st_gender:"built:Gender"},attendance_roster_principals:{pr_name:"built:Member Details",pr_father:"built:Father / Guardian",pr_cnic:"built:CNIC / B-Form",pr_role:"built:Role / Dept",pr_dept:"built:Role / Dept",pr_phone:"built:Mobile / Phone",pr_gender:"built:Gender"},principal_substitutions:{sub_teachers:"built:Assigned Substitute",sub_class:"built:Period & Room"},principal_inspections:{ins_location:"built:Campus Location",ins_scores:"built:Teacher Punctuality",ins_notes:"built:Notes & Action Items"},principal_appraisals:{apr_teacher:"built:Subject & Dept",apr_metrics:"built:Punctuality & Compliance",apr_remarks:"built:Observation Remarks"},principal_faculty_tasks:{tsk_meta:"built:Duty Title & Scope",tsk_details:"built:Target Date"},owner_subjects:{code:"built:Subject Code",title:"built:Subject Name",grade:"built:Assigned Class",creditHours:"built:Weekly Periods",teacher:"built:Lead Teacher",passMarks:"built:Total / Passing Marks",totalMarks:"built:Total / Passing Marks"},owner_exams:{examName:"built:Exam Title",class:"built:Class",startDate:"built:Start Date",averageGPA:"built:Average GPA",status:"built:Status"},owner_timetable:{day:"built:Period & Time",period:"built:Period & Time",time:"built:Period & Time",grade:"built:Class",subject:"built:Subject",teacher:"built:Faculty Teacher",room:"built:Classroom / Lab",deliveryMode:"built:Session Mode"},owner_library_catalog:{isbn:"built:ISBN",title:"built:Book Title & Author",author:"built:Book Title & Author",category:"built:Category / Genre",genre:"built:Category / Genre",academicGradeLevel:"built:Grade Level",rackNo:"built:Rack Location",totalCopies:"built:Copies (Avail / Total)",availableCopies:"built:Copies (Avail / Total)"},library_circulation:{issueNo:"built:Issue #",bookTitle:"built:Book Title",isbn:"built:ISBN",borrowerName:"built:Borrower",borrowerId:"built:Borrower",gradeOrDept:"built:Class / Dept",dueDate:"built:Due Date",fineAmount:"built:Fine",status:"built:Status"},slc_certificates:{certificateNo:"built:Certificate No.",studentName:"built:Student Name",grade:"built:Class",admissionDate:"built:Admission Date",leavingDate:"built:Leaving Date",reasonForLeaving:"built:Reason for Leaving",conductRating:"built:Conduct & Standing",achievement:"built:Achievement",status:"built:Status"},campus_notices_feed:{feed_target:"built:Target & Urgency",feed_priority:"built:Target & Urgency",feed_title:"built:Notice Title",feed_body:"built:Notice Content"},owner_medical:{rollNo:"built:Roll #",studentName:"built:Student",grade:"built:Student",bloodGroup:"built:Blood Group",vaccinationStatus:"built:Vaccination",allergies:"built:Allergies",chronicConditions:"built:Chronic Conditions",emergencyContact:"built:Emergency",doctorName:"built:Physician"},owner_discipline:{rollNo:"built:Student",studentName:"built:Student",grade:"built:Student",category:"built:Category",severity:"built:Severity",description:"built:Description",actionTaken:"built:Action Taken",fineAmount:"built:Fine",status:"built:Status"},owner_payroll:{staffName:"built:Staff Member",role:"built:Staff Member",month:"built:Month",baseSalary:"built:Base Salary",allowances:"built:Allowances",deductions:"built:Deductions",status:"built:Status"},owner_staff_leaves:{staffName:"built:Staff Member",leaveType:"built:Leave Type",fromDate:"built:Dates",toDate:"built:Dates",totalDays:"built:Days",reason:"built:Reason",status:"built:Status"},fee_challans_invoices:{ch_student:"built:Student",ch_amounts:"built:Due Date",invoiceNo:"built:Invoice #",type:"built:Challan Type",recipientName:"built:Student / Recipient",title:"built:Billing Title",issueDate:"built:Due Date",dueDate:"built:Due Date",amount:"built:Net Payable",discount:"built:Net Payable",status:"built:Status"},fee_receipts_cashiering:{fee_student:"built:Student Details",fee_payment:"built:Fee & Channel",fee_notes:"built:Ref / Notes"},owner_payment_gateway:{pg_student:"built:Student & Depositor",pg_grade:"built:Student & Depositor",pg_challan:"built:Deposit Date & TXN / Challan",pg_gateway:"built:Bank / Wallet & Proof TID",pg_amount:"built:Deposit Breakdown",pg_surcharge:"built:Deposit Breakdown",pg_phone:"built:Student & Depositor",pg_proof_ref:"built:Bank / Wallet & Proof TID",pg_status:"built:Verification & Receipt",pg_notes:"built:Verification & Receipt",pg_screenshot:"built:Slip Screenshot",pg_title:"built:Deposit Breakdown",pg_details:"built:Bank / Wallet & Proof TID"},owner_invoices:{inv_type:"built:Invoice Reference & Type",inv_role:"built:Recipient Role",inv_recipient:"built:Recipient & Particulars",inv_subtext:"built:Recipient & Particulars",inv_title:"built:Recipient & Particulars",inv_due:"built:Issue & Due Date",inv_items:"built:Gross Subtotal",inv_discount:"built:Discount",inv_notes:"built:Notes"},owner_audit_reconciliation:{rec_date:"built:Closing Date",rec_cashier:"built:Closing Date",rec_cash:"built:Counter Cash",rec_meezan:"built:Meezan Bank",rec_hbl:"built:HBL Branch",rec_kuickpay:"built:KuickPay Digital",rec_billed:"built:System Billed",rec_notes:"built:Owner Status"},owner_expenses:{exp_title:"built:TITLE & PURPOSE",exp_category:"built:CATEGORY",exp_vendor:"built:VENDOR / PAYEE",exp_description:"built:DESCRIPTION",exp_date:"built:DATE",exp_method:"built:MODE",exp_amount:"built:AMOUNT",exp_status:"built:STATUS"},owner_finance_ledger:{challanNo:"built:Ref / Voucher #",title:"built:Particulars / Description",studentName:"built:Particulars / Description",grade:"built:Particulars / Description",category:"built:Account Head",paymentMethod:"built:Payment Mode",type:"built:Debit (Kharcha)",amount:"built:Credit (Aamdani)",date:"built:Date",status:"built:Date"},owner_principals_directory:{ex_emp_code:"built:Emp Code",ex_name:"built:Principal Name",ex_father:"built:Father / Guardian",ex_role:"built:Designation",ex_dept:"built:Department",ex_phone:"built:Phone",ex_email:"built:Email",ex_cnic:"built:CNIC",ex_shift:"built:Shift",ex_salary:"built:Monthly Salary",ex_status:"built:Duty Status",ex_pin:"built:Portal PIN",ex_wing_lock:"built:Clearance Level"},owner_accountants_directory:{ex_emp_code:"built:Emp Code",ex_name:"built:Accountant / Clerk Name",ex_father:"built:Accountant / Clerk Name",ex_role:"built:Role",ex_dept:"built:Department",ex_phone:"built:Phone",ex_email:"built:Email",ex_cnic:"built:CNIC",ex_shift:"built:Counter Shift",ex_salary:"built:Monthly Salary",ex_status:"built:Desk Status",ex_pin:"built:PIN",ex_wing_lock:"built:Clearance Level"},owner_support_staff_directory:{ex_emp_code:"built:Emp Code",ex_name:"built:Staff Member Name",ex_father:"built:Father / Guardian",ex_role:"built:Role",ex_dept:"built:Department",ex_phone:"built:Phone",ex_email:"built:Email",ex_cnic:"built:CNIC",ex_shift:"built:Shift",ex_salary:"built:Monthly Salary",ex_status:"built:Today Status"},owner_fee_structure_catalog:{fp_grade:"built:CLASS / GRADE TIER",fp_admission:"built:ADMISSION",fp_tuition:"built:TUITION (MO)",fp_lab:"built:LAB",fp_exam:"built:EXAM",fp_sports:"built:TOTAL MO."},owner_overview_branch_comparison:{br_code:"built:Campus Branch",br_name:"built:Campus Branch",br_city:"built:Campus Branch",br_principal:"built:Campus Principal",br_phone:"built:Campus Principal",br_address:"built:Campus Branch"},owner_wing_breakdown:{wg_name:"built:Wing & Campus",wg_type:"built:Wing & Campus",wg_grades:"built:Wing & Campus",wg_head:"built:Coordinator"}};if(l[n]?.[o])return l[n][o];if(l[t]?.[o])return l[t][o];let d=(F[n]||F[t]||[]).find(m=>m.key===o);if(d){let m=this.getDetectedHeadersForTable(n).length?this.getDetectedHeadersForTable(n):this.getDetectedHeadersForTable(t),g=p=>p.toLowerCase().replace(/[^a-z0-9]+/g," ").trim(),b=g(d.label),y=m.find(p=>g(p.originalLabel)===b);if(y)return`built:${y.originalLabel}`;let S=b.split(" ").filter(p=>p.length>2),f=m.find(p=>{let _=g(p.originalLabel);return _.includes(b)||b.includes(_)||S.length>0&&S.some(T=>_.includes(T))});if(f)return`built:${f.originalLabel}`}return"__last__"}mapTableColumnToFormAnchor(n,e){let t=this.resolveCanonicalTableId(n),o=(e||"").trim();if(!o||o==="__last__"||o==="__bottom__")return"__last__";if(o==="__first__")return"__first__";if(o.startsWith("custom:"))return o;let r=o.startsWith("built:")?o.slice(6).trim():o,i=F[n]||F[t]||[];if(i.length===0)return"__last__";let c=g=>g.toLowerCase().replace(/[^a-z0-9]+/g," ").trim(),l=c(r);for(let g of i){let b=this.mapFormAnchorToTableColumn(n,g.key);if(b.startsWith("built:")&&c(b.slice(6))===l)return g.key}let u=i.find(g=>c(g.label)===l);if(u)return u.key;let d=l.split(" ").filter(g=>g.length>2),m=i.find(g=>{let b=c(g.label);return b.includes(l)||l.includes(b)||d.length>0&&d.some(y=>b.includes(y))});return m?m.key:"__last__"}addCustomColumn(n,e,t="text",o="",r,i=!1,c="__last__",l="__last__",u="both"){if(!this.isOwner())return null;let d=(e||"").trim();if(!d)return null;let m=Array.isArray(r)?r.map(f=>f.trim()).filter(Boolean):typeof r=="string"?r.split(",").map(f=>f.trim()).filter(Boolean):void 0,g=(c||"__last__").trim()||"__last__",b=(l||"__last__").trim()||"__last__",y=$(h(h({id:`col_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,label:d,type:t,defaultValue:String(o??"")},m&&m.length>0?{options:m}:{}),i?{required:!0}:{}),{insertAfterColumn:g,insertAfterFormField:b,scope:u}),S=this.mutateSchema(n,f=>$(h({},f),{customColumns:[...f.customColumns,y]}));if(this.backend.saveSchoolTableSchema(S,this.getSchema(S)),S==="owner_admissions"||S==="students_master"){let f=S==="owner_admissions"?"students_master":"owner_admissions",p=b!=="__last__"?this.mapFormAnchorToTableColumn(f,b):g,_=g!=="__last__"&&b==="__last__"?this.mapTableColumnToFormAnchor(f,g):b,T=$(h({},y),{insertAfterColumn:p,insertAfterFormField:_,scope:"both"});this.mutateSchema(f,v=>v.customColumns.some(w=>w.id===T.id)?v:$(h({},v),{customColumns:[...v.customColumns,T]})),this.backend.saveSchoolTableSchema(f,this.getSchema(f))}return y}updateCustomColumn(n,e,t){if(!this.isOwner())return!1;let o=this.mutateSchema(n,r=>$(h({},r),{customColumns:r.customColumns.map(i=>i.id===e?$(h({},i),{label:t.label!==void 0&&t.label.trim()?t.label.trim():i.label,type:t.type??i.type,defaultValue:t.defaultValue!==void 0?t.defaultValue:i.defaultValue,options:t.options!==void 0?t.options:i.options,required:t.required!==void 0?t.required:i.required,insertAfterColumn:t.insertAfterColumn!==void 0?t.insertAfterColumn.trim()||"__last__":i.insertAfterColumn||"__last__",insertAfterFormField:t.insertAfterFormField!==void 0?t.insertAfterFormField.trim()||"__last__":i.insertAfterFormField||"__last__"}):i)}));if(this.backend.saveSchoolTableSchema(o,this.getSchema(o)),o==="owner_admissions"||o==="students_master"){let r=o==="owner_admissions"?"students_master":"owner_admissions";if(this.getSchema(r).customColumns.some(c=>c.id===e)){let c=t.insertAfterColumn!==void 0?t.insertAfterColumn.trim()||"__last__":t.insertAfterFormField!==void 0?this.mapFormAnchorToTableColumn(r,t.insertAfterFormField):void 0,l=t.insertAfterFormField!==void 0?t.insertAfterFormField.trim()||"__last__":t.insertAfterColumn!==void 0?this.mapTableColumnToFormAnchor(r,t.insertAfterColumn):void 0;this.mutateSchema(r,u=>$(h({},u),{customColumns:u.customColumns.map(d=>d.id===e?h(h($(h({},d),{label:t.label!==void 0&&t.label.trim()?t.label.trim():d.label,type:t.type??d.type,defaultValue:t.defaultValue!==void 0?t.defaultValue:d.defaultValue,options:t.options!==void 0?t.options:d.options}),c?{insertAfterColumn:c}:{}),l?{insertAfterFormField:l}:{}):d)})),this.backend.saveSchoolTableSchema(r,this.getSchema(r))}}return!0}deleteCustomColumn(n,e){if(!this.isOwner())return;let t=this.mutateSchema(n,o=>{let r={};for(let[c,l]of Object.entries(o.customCells)){if(!l||typeof l!="object")continue;let u=h({},l);delete u[e],Object.keys(u).length>0&&(r[c]=u)}let i=(o.customRows||[]).map(c=>{let l=h({},c.values||{});return delete l[e],$(h({},c),{values:l})});return $(h({},o),{customColumns:o.customColumns.filter(c=>c.id!==e),customRows:i,customCells:r})});if(this.backend.deleteSchoolTableColumn(t,e),t==="owner_admissions"||t==="students_master"){let o=t==="owner_admissions"?"students_master":"owner_admissions";this.getSchema(o).customColumns.some(i=>i.id===e)&&(this.mutateSchema(o,i=>$(h({},i),{customColumns:i.customColumns.filter(c=>c.id!==e)})),this.backend.deleteSchoolTableColumn(o,e))}}deleteAllCustomColumns(n,e){if(!this.isOwner())return;let t=this.getSchema(n),o=new Set(t.customColumns.filter(i=>!e||!i.scope||i.scope===e||i.scope==="both").map(i=>i.id)),r=this.mutateSchema(n,i=>{let c=(i.customRows||[]).map(u=>{let d={};for(let[m,g]of Object.entries(u.values||{}))o.has(m)||(d[m]=g);return $(h({},u),{values:d})}),l={};for(let[u,d]of Object.entries(i.customCells||{})){if(!d||typeof d!="object")continue;let m={};for(let[g,b]of Object.entries(d))o.has(g)||(m[g]=b);Object.keys(m).length>0&&(l[u]=m)}return $(h({},i),{customColumns:i.customColumns.filter(u=>!o.has(u.id)),customCells:l,customRows:c})});if(this.backend.saveSchoolTableSchema(r,this.getSchema(r)),(r==="owner_admissions"||r==="students_master")&&o.size>0){let i=r==="owner_admissions"?"students_master":"owner_admissions";this.mutateSchema(i,c=>$(h({},c),{customColumns:c.customColumns.filter(l=>!o.has(l.id))})),this.backend.saveSchoolTableSchema(i,this.getSchema(i))}}setCustomCellValue(n,e,t,o){if(!this.isOwner())return;let r=(e||"").trim();if(!r)return;let i=this.mutateSchema(n,c=>{let l=h({},c.customCells),u=h({},l[r]||{});u[t]=String(o??""),l[r]=u;let d=(c.customRows||[]).map(m=>m.rowKey===r?$(h({},m),{values:$(h({},m.values),{[t]:String(o??"")})}):m);return $(h({},c),{customCells:l,customRows:d})});this.backend.updateSchoolTableRow(i,r,{values:{[t]:String(o??"")},upsertRow:!1})}deleteCustomCellValue(n,e,t){if(!this.isOwner())return;let o=(e||"").trim();if(!o||!t)return;let r=this.mutateSchema(n,i=>{let c=h({},i.customCells);if(c[o]){let u=h({},c[o]);delete u[t],Object.keys(u).length>0?c[o]=u:delete c[o]}let l=(i.customRows||[]).map(u=>{if(u.rowKey!==o)return u;let d=h({},u.values||{});return delete d[t],$(h({},u),{values:d})});return $(h({},i),{customCells:c,customRows:l})});this.backend.deleteSchoolTableCell(r,o,t)}submitFormCustomInputs(n,e,t,o){if(!t||typeof t!="object")return;let r=Object.entries(t).filter(([g,b])=>g&&b!==void 0&&b!==null&&String(b).trim()!=="");if(r.length===0)return;let i=(Array.isArray(e)?e:[e]).map(g=>String(g||"").trim()).filter(Boolean);if(i.length===0)return;let c={};for(let[g,b]of r)c[g]=String(b).trim();let l=this.resolveCanonicalTableId(n),u=new Date().toISOString(),d=o?.submittedByName||this.portalRole(),m=o?.submittedByRole||this.portalRole();this.mutateSchema(l,g=>{let b=h({},g.customCells),y=h({},g.cellMeta||{});for(let S of i){b[S]=h(h({},b[S]||{}),c),y[S]=h({},y[S]||{});for(let f of Object.keys(c))y[S][f]={submittedByName:d,submittedByRole:m,updatedAt:u}}return $(h({},g),{customCells:b,cellMeta:y})}),this.backend.submitSchoolTableRows(l,{cellsOnly:!0,submittedByName:d,submittedByRole:m,rows:i.map(g=>({rowKey:g,rowLabel:o?.rowLabel||g,values:c,isStandaloneRow:!1}))})}addCustomRowsBatch(n,e,t="School Business Owner",o="__first__"){if(!this.isOwner()||!Array.isArray(e)||e.length===0)return 0;let r=this.resolveCanonicalTableId(n),i=new Date().toISOString(),c=(o||"__first__").trim()||"__first__",l=e.map((u,d)=>{let m={};for(let[S,f]of Object.entries(u.values||{}))m[S]=String(f??"").trim();let g=Object.values(m).find(S=>S.length>0)||`Custom Row ${d+1}`,b=`crow_${Date.now()}_${d}_${Math.random().toString(36).slice(2,5)}`,y=(u.insertAfterRowKey||c).trim()||"__first__";return{rowKey:b,rowLabel:u.rowLabel||g,insertAfterRowKey:y,values:m,submittedByName:t,submittedByRole:"owner",createdAt:i}}).filter(u=>Object.values(u.values).some(d=>d!==""));return l.length===0?0:(this.mutateSchema(r,u=>{let d=h({},u.customCells);for(let m of l){let g={};for(let[b,y]of Object.entries(m.values))b.startsWith("col_")&&y!==""&&(g[b]=y);Object.keys(g).length>0&&(d[m.rowKey]=g)}return $(h({},u),{customRows:[...l,...u.customRows||[]],customCells:d})}),this.backend.submitSchoolTableRows(r,{submittedByName:t,submittedByRole:"owner",rows:l.map(u=>({rowKey:u.rowKey,rowLabel:u.rowLabel,insertAfterRowKey:u.insertAfterRowKey,values:u.values,isStandaloneRow:!0}))}),l.length)}updateCustomRow(n,e,t,o,r){if(!this.isOwner()||!e)return;let i=this.mutateSchema(n,c=>{let l=(c.customRows||[]).map(m=>m.rowKey===e?$(h({},m),{rowLabel:o??m.rowLabel,insertAfterRowKey:r!==void 0?r.trim()||"__first__":m.insertAfterRowKey,values:h({},t)}):m),u=h({},c.customCells),d=h({},u[e]||{});for(let[m,g]of Object.entries(t))m.startsWith("col_")&&(d[m]=String(g??""));return Object.keys(d).length>0&&(u[e]=d),$(h({},c),{customRows:l,customCells:u})});this.backend.updateSchoolTableRow(i,e,$(h({values:t,rowLabel:o},r!==void 0?{insertAfterRowKey:r.trim()||"__first__"}:{}),{upsertRow:!0}))}deleteCustomRow(n,e){if(!this.isOwner()||!e)return;let t=this.mutateSchema(n,o=>{let r=h({},o.customCells);delete r[e];let i=h({},o.cellMeta||{});return delete i[e],$(h({},o),{customRows:(o.customRows||[]).filter(c=>c.rowKey!==e),customCells:r,cellMeta:i})});this.backend.deleteSchoolTableRow(t,e)}clearRowCustomData(n,e){if(!this.isOwner())return;let t=(Array.isArray(e)?e:[e]).map(l=>String(l||"").trim()).filter(Boolean);if(t.length===0)return;let o=this.resolveCanonicalTableId(n),r=this.getSchema(o),i=!1;for(let l of t)if(r.customCells[l]||(r.customRows||[]).some(u=>u.rowKey===l)){i=!0;break}if(!i)return;let c=new Set(t);this.mutateSchema(o,l=>{let u=h({},l.customCells),d=h({},l.cellMeta||{});for(let m of t)delete u[m],delete d[m];return $(h({},l),{customRows:(l.customRows||[]).filter(m=>!c.has(m.rowKey)),customCells:u,cellMeta:d})});for(let l of t)this.backend.deleteSchoolTableRow(o,l)}resetTableSchema(n){if(!this.isOwner())return;let e=this.resolveCanonicalTableId(n),t=h({},this.schemas());delete t[e],delete t[n],this.schemas.set(t),this.persistAll(),this.schemaRevision.update(o=>o+1),this.backend.deleteSchoolTableSchema(e)}getPortalRoleLabel(){switch(this.portalRole()){case"owner":return"School Owner Portal";case"principal":return"Principal Portal";case"teacher":return"Teacher Portal";case"student":return"Student Portal";case"parent":return"Parent Portal";case"accountant":return"Accountant Portal";default:return"School Portal"}}extractCellExportText(n){let e=n.querySelector("input, select, textarea");if(e)if(typeof HTMLSelectElement<"u"&&e instanceof HTMLSelectElement){let o=e.options[e.selectedIndex]?.text||e.value||"";if(o.trim())return o.replace(/\s+/g," ").trim()}else{if(typeof HTMLInputElement<"u"&&e instanceof HTMLInputElement&&e.type==="checkbox")return e.checked?"Yes":"No";if((e.value||"").trim())return e.value.replace(/\s+/g," ").trim()}let t=n.cloneNode(!0);return t.querySelectorAll("[data-scs-ignore-export]").forEach(o=>o.remove()),(t.textContent||"").replace(/\s+/g," ").trim()}extractVisibleTableData(n,e){let t=this.tableRegistry.get(n);if(!t)return null;let{tableEl:o,title:r}=t,c=(this.getSchema(n).customTitle||e||r||n.replace(/_/g," ")).trim(),l=this.getPortalRoleLabel(),u=this.portalRole()||"school",d=c.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")||n,m=new Date().toISOString().slice(0,10),g=`${u}_${d}_${m}`,b=o.querySelector("thead tr"),y=[],S=[],f=new Set(["actions","action","quick actions","remove","scope action","focus","manage"]);b&&Array.from(b.children).forEach((v,w)=>{let x=v;if(x.style.display==="none")return;let P=(x.textContent||"").replace(/\s+/g," ").trim();f.has(P.toLowerCase())||(y.push(w),S.push(P||`Column ${w+1}`))});let p=[],_=[];return Array.from(o.querySelectorAll("tbody tr")).forEach(v=>{if(v.hasAttribute("data-scs-row-detail"))return;let w=Array.from(v.children);if(w.length===1&&(w[0].hasAttribute("colspan")||w[0].hasAttribute("data-scs-empty-row")))return;let x=[],P=[];if(y.length>0?y.forEach((N,I)=>{let D=w[N];if(!D||D.style.display==="none"){x.push("");return}let z=this.extractCellExportText(D);x.push(z),P.push({label:S[I]||`Field ${I+1}`,value:z||"-"})}):w.forEach((N,I)=>{if(N.style.display==="none")return;let D=this.extractCellExportText(N);x.push(D),P.push({label:`Field ${I+1}`,value:D||"-"})}),x.length===0)return;p.push(x);let A=(v.getAttribute("data-scs-resolved-label")||"").trim(),k=x.filter(N=>N&&N!=="\u2014"&&N!=="-"),R=A||k[0]||`Record #${p.length}`,C=P.find(N=>/status|grade|result|fee|state/i.test(N.label));_.push({title:R,subtitle:`${l} | ${c} | Record #${p.length}`,badgeText:C?.value&&C.value!=="-"?C.value:`#${p.length}`,fields:P})}),{title:c,roleLabel:l,roleSlug:u,safeBaseName:g,headers:S,rows:p,cards:_}}setPrintBranding(n){let e=O(n,n?.schoolName||L.schoolName);this.printBranding.set(e)}requestOpenPrintStudio(n="table_statement",e){let t=String(e||"").trim().replace(/_single_record$/,""),o=t?this.resolveCanonicalTableId(t):"",r=(this.printStudioJumpRequest()?.seq||0)+1;this.printStudioJumpRequest.set({docType:n,tableId:o||t||void 0,seq:r})}clearPrintStudioJumpRequest(){this.printStudioJumpRequest()&&this.printStudioJumpRequest.set(null)}getPdfBranding(n){let e=String(n||"").trim().replace(/_single_record$/,""),o=(e?V(this.printBranding(),e,this.resolveCanonicalTableId(e)):V(this.printBranding())).branding;return{schoolName:o.schoolName||L.schoolName,headerAccentColor:o.headerAccentColor||L.headerAccentColor,footerNote:o.footerNote||L.footerNote}}registerStatementDataProvider(n,e){let t=(n||"").trim();t&&this.statementProviders.set(t,e)}unregisterStatementDataProvider(n){let e=(n||"").trim();e&&this.statementProviders.delete(e)}openStatementModal(n,e,t){let o=(n||"").trim();if(!o)return;let r=this.getSchema(o),i=this.tableRegistry.get(o),c=(r.customTitle||e||i?.title||o.replace(/_/g," ")).trim(),l=V(this.printBranding(),o,this.resolveCanonicalTableId(o)),u=t?.initialFormat||l.defaultFormat||"80mm",d=u==="58mm"||u==="whatsapp"?u:"80mm";this.statementModalState.set({open:!0,tableId:o,title:c,presetFromDate:t?.presetFromDate||"",presetToDate:t?.presetToDate||"",presetSearch:t?.presetSearch||"",initialFormat:d,directDataset:null})}openDirectStatement(n,e){let t=(n.tableId||"custom_statement").replace(/_single_record$/,""),o=V(this.printBranding(),t,this.resolveCanonicalTableId(t)),r=e?.initialFormat||o.defaultFormat||"80mm",i=r==="58mm"||r==="whatsapp"?r:"80mm";this.statementModalState.set({open:!0,tableId:n.tableId||"custom_statement",title:n.title||"School Statement",presetFromDate:e?.presetFromDate||"",presetToDate:e?.presetToDate||"",presetSearch:e?.presetSearch||"",initialFormat:i,directDataset:n})}openSingleRecordStatement(n){let e=(n.tableTitle||n.tableId||"Record Slip").trim(),t=(n.recordLabel||"").trim(),o=t&&!e.toLowerCase().includes(t.toLowerCase())?`${e} \u2014 ${t}`:e,r=(n.tableId||"").trim(),i=V(this.printBranding(),r,this.resolveCanonicalTableId(r)),c=n.initialFormat||i.defaultFormat||"80mm",l=c==="58mm"||c==="whatsapp"?c:"80mm";this.openDirectStatement({tableId:`${n.tableId}_single_record`,title:o,subtitle:`Individual Record Print \xB7 ${e}`,roleLabel:this.getPortalRoleLabel(),headers:n.headers,rows:[n.values]},{initialFormat:l})}closeStatementModal(){let n=this.statementModalState();n.open&&this.statementModalState.set($(h({},n),{open:!1}))}resolveStatementDataset(n,e,t){let o=this.getPortalRoleLabel(),r=this.portalRole()||"school",i=new Date().toISOString().slice(0,10),c=(m,g)=>{let b=m.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")||g;return`${r}_${b}_${i}`};if(t&&t.headers.length>0){let m=(t.title||e||"Statement").trim();return{tableId:t.tableId||n,title:m,subtitle:t.subtitle||o,roleLabel:t.roleLabel||o,safeBaseName:c(m,t.tableId||n),headers:t.headers,rows:t.rows,dateColHint:t.dateColHint}}let l=this.resolveCanonicalTableId(n),u=this.statementProviders.get(n)||this.statementProviders.get(l);if(u){let m=u();if(m&&m.headers.length>0){let g=this.getSchema(n),b=(g.customTitle||m.title||e||n.replace(/_/g," ")).trim(),y=m.headers.map((x,P)=>({index:P,originalLabel:String(x||"")})),S=this.resolveOrderedColumns(n,y,g),f=S.filter(x=>x.kind==="custom"||!x.hidden),p=f.length>0?f:S,_=p.map(x=>x.kind==="builtin"?x.displayLabel:x.col.label),T=m.dateColHint!==void 0?(()=>{let x=p.findIndex(P=>P.kind==="builtin"&&P.header.index===m.dateColHint);return x>=0?x:void 0})():void 0,v=(m.rows||[]).map((x,P)=>{let A=String(m.rowKeys?.[P]??x[0]??P),k=p.map(R=>{if(R.kind==="builtin")return String(x[R.header.index]??"");let C=g.customCells?.[A]?.[R.col.id];return String(C!==void 0&&C!==""?C:R.col.defaultValue??"\u2014")});return{rowKey:A,cells:k}}),w=g.customRows||[];if(w.length>0)for(let x of w){let P=p.map(k=>{if(k.kind==="builtin"){let C=k.header.originalLabel,N=x.values?.[`built:${C}`]??x.values?.[`col_${k.header.index}`]??x.values?.[C]??x.values?.[k.displayLabel]??(k.header.index===0?x.rowLabel:"");return String(N||"\u2014")}let R=x.values?.[k.col.id]??g.customCells?.[x.rowKey]?.[k.col.id]??k.col.defaultValue??"\u2014";return String(R||"\u2014")}),A=(x.insertAfterRowKey||"__last__").trim();if(A==="__first__")v.unshift({rowKey:x.rowKey,cells:P});else if(!A||A==="__last__")v.push({rowKey:x.rowKey,cells:P});else{let k=v.findIndex(R=>R.rowKey===A);k>=0?v.splice(k+1,0,{rowKey:x.rowKey,cells:P}):v.push({rowKey:x.rowKey,cells:P})}}return{tableId:n,title:b,subtitle:m.subtitle||o,roleLabel:m.roleLabel||o,safeBaseName:c(b,n),headers:_,rows:v.map(x=>x.cells),dateColHint:T}}}let d=this.extractVisibleTableData(n,e);return d?{tableId:n,title:d.title,subtitle:d.roleLabel,roleLabel:d.roleLabel,safeBaseName:d.safeBaseName,headers:d.headers,rows:d.rows}:null}exportTableCsv(n,e){let t=this.extractVisibleTableData(n,e);if(!t||typeof document>"u")return;let o=[];t.headers.length>0&&o.push(t.headers),o.push(...t.rows);let r=o.map(u=>u.map(d=>`"${String(d).replace(/"/g,'""')}"`).join(",")).join(`
`),i=new Blob([r],{type:"text/csv;charset=utf-8;"}),c=URL.createObjectURL(i),l=document.createElement("a");l.href=c,l.download=`${t.safeBaseName}.csv`,l.click(),setTimeout(()=>URL.revokeObjectURL(c),1e3)}exportTablePdf(n,e){let t=this.extractVisibleTableData(n,e);if(!t)return;let o=V(this.printBranding(),n,this.resolveCanonicalTableId(n)),r=this.getPdfBranding(n),i=o.customHeading||t.title;ce({title:`${i} (Row & Column Register)`,subtitle:`${t.roleLabel} | ${t.rows.length} Record(s) | ${t.headers.length} Column(s)`,headers:t.headers,rows:t.rows,filename:`${t.safeBaseName}_table.pdf`,footerLabel:`${r.schoolName||"SoftCode School ERP"} | ${t.roleLabel} | Table PDF`,emptyMessage:"No records found in this table view.",branding:r})}exportTableCardsPdf(n,e){let t=this.extractVisibleTableData(n,e);if(!t)return;let o=V(this.printBranding(),n,this.resolveCanonicalTableId(n)),r=this.getPdfBranding(n),i=o.customHeading||t.title;de({title:`${i} (Card / Widget-Wise)`,subtitle:`${t.roleLabel} | ${t.cards.length} Record Card(s) | ${t.headers.length} Field(s) Each`,cards:t.cards,filename:`${t.safeBaseName}_cards.pdf`,footerLabel:`${r.schoolName||"SoftCode School ERP"} | ${t.roleLabel} | Cards PDF`,emptyMessage:"No records found in this table view.",branding:r})}getSummaryBadge(n,e){let t=this.getSchema(n);return{hiddenCount:t.hiddenColumns.filter(o=>o<e).length,customCount:t.customColumns.length,renamedCount:Object.keys(t.renamedHeaders).length,customRowCount:(t.customRows||[]).length}}mutateSchema(n,e){let t=this.resolveCanonicalTableId(n),o=this.getSchema(t),r=e(o),i=$(h({},this.schemas()),{[t]:$(h({},r),{tableId:t})});return n!==t&&i[n]&&delete i[n],this.schemas.set(i),this.persistAll(),this.schemaRevision.update(c=>c+1),t}getScopedStorageKey(){let n=this.activeTenantId;try{let e=typeof localStorage<"u"?localStorage.getItem("user_data"):null;if(e){let t=JSON.parse(e);(t?.tenantId||t?.tenant_id)&&(n=String(t.tenantId||t.tenant_id).trim())}}catch{}return`${fe}_${n||"default"}`}saveToLocalStorageOnly(){try{typeof localStorage<"u"&&localStorage.setItem(this.getScopedStorageKey(),JSON.stringify(this.schemas()))}catch{}}persistAll(){if(this.saveToLocalStorageOnly(),this.persistHook)try{this.persistHook()}catch{}}loadFromLocalStorage(){try{if(typeof localStorage>"u")return;let n=localStorage.getItem(this.getScopedStorageKey());n&&this.importSchemas(JSON.parse(n))}catch{}}static \u0275fac=function(e){return new(e||a)};static \u0275prov=ne({token:a,factory:a.\u0275fac,providedIn:"root"})};export{Z as a,be as b,L as c,Q as d,O as e,V as f,xe as g,Se as h,Ce as i,we as j,ke as k,Te as l,Pe as m,$e as n,Ae as o,Re as p,Ne as q,De as r,Ie as s,ce as t,Fe as u,de as v,ye as w,ae as x,ue as y};
