import{c as j,e as F}from"./chunk-O3NALVAZ.js";function t(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function v(e,c="PKR"){let s=Number(e||0);return Number.isFinite(s)?c==="PKR"?s.toLocaleString("en-PK"):s.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"0"}function P(e,c="PKR"){let s=String(c||"PKR").toUpperCase();return`${s} ${v(e,s)}`}function G(e){return new Promise(c=>{if(typeof document>"u"){c(!1);return}let s=document.createElement("iframe");s.setAttribute("aria-hidden","true"),s.style.position="fixed",s.style.left="-9999px",s.style.top="0",s.style.width="794px",s.style.height="1123px",s.style.border="0",s.style.opacity="0.001",s.style.pointerEvents="none";let n=!1,i=null,r=o=>{n||(n=!0,i!==null&&(clearTimeout(i),i=null),c(o),setTimeout(()=>{try{s.remove()}catch{}},2e3))};i=setTimeout(()=>{r(!1)},4500),s.onload=()=>{setTimeout(()=>{try{let o=s.contentWindow;if(!o){r(!1);return}o.focus(),o.print(),r(!0)}catch{r(!1)}},110)},s.srcdoc=e,document.body.appendChild(s)})}function X(e,c){if(typeof document>"u"||typeof Blob>"u")return!1;try{let s=(c||"document_printable.html").replace(/[^a-zA-Z0-9._-]+/g,"_"),n=s.endsWith(".html")?s:`${s}.html`,i=new Blob([e],{type:"text/html;charset=utf-8"}),r=URL.createObjectURL(i),o=document.createElement("a");return o.href=r,o.download=n,o.style.display="none",document.body.appendChild(o),o.click(),setTimeout(()=>{try{document.body.removeChild(o),URL.revokeObjectURL(r)}catch{}},1e3),!0}catch{return!1}}function Y(e=0){return new Uint8Array([27,112,e,25,250])}function K(e){let c=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(c)?c:""}function Z(e,c=200){return new Promise(s=>{let n=K(e);if(!n||typeof document>"u"||typeof Image>"u"){s(null);return}let i=new Image;i.onerror=()=>s(null),i.onload=()=>{try{let r=i.naturalWidth||120,o=i.naturalHeight||120,d=Math.max(48,Math.min(384,Math.round(c))),y=Math.min(1,d/Math.max(1,r)),p=Math.max(8,Math.round(r*y)),h=Math.ceil(p/8)*8,b=Math.max(8,Math.min(240,Math.round(o*y))),a=document.createElement("canvas");a.width=h,a.height=b;let l=a.getContext("2d");if(!l){s(null);return}l.fillStyle="#ffffff",l.fillRect(0,0,h,b);let w=Math.floor((h-p)/2);l.drawImage(i,w,0,p,b);let x=l.getImageData(0,0,h,b).data,R=h/8,T=[];for(let N=0;N<b;N++)for(let $=0;$<R;$++){let S=0;for(let E=0;E<8;E++){let k=$*8+E,C=(N*h+k)*4,D=x[C],L=x[C+1],O=x[C+2],B=x[C+3],I=.299*D+.587*L+.114*O;B>96&&I<168&&(S|=1<<7-E)}T.push(S)}s({widthBytes:R,height:b,data:T})}catch{s(null)}},i.src=n})}function q(e,c,s){let n=String(e.currency||"PKR").toUpperCase(),i=e.challanNo||e.txnRef||`CH-2026-${e.rollNo}`,r=F(i,c==="58mm"?28:34,"#000000"),o=e.qrPayload||`CHALLAN:${i}|TXN:${e.txnRef}|ROLL:${e.rollNo}|AMT:${n} ${Number(e.totalAmount||0)}|STATUS:${e.status}`,d=j(o,c==="58mm"?40:48,"#000000",2,"M"),y=e.showBarcode!==!1,p=e.showQr!==!1,h=(e.monogramInitials||"").trim().slice(0,4),b=(e.stampLabel||"").trim(),a=K(e.logoDataUrl),l=e.logoShape==="circle"?"circle":"square",w=l==="circle"?"9999px":"7px",x=l==="circle"?"9999px":"10px",R=Math.min(82,Math.max(46,Number(e.logoSizePx||44)+14)),T=e.headerAlign||"center",N=e.verificationOrder||"barcode_first",$=new Set(e.hiddenSections||[]),S=["header","meta","person","amounts","verification","footer"],E=e.sectionOrder&&e.sectionOrder.length>0?e.sectionOrder:S,k=s||e.copyLabel||"",C=a?`<div class="logo-frame" style="border-radius:${w};overflow:hidden;"><img src="${a}" alt="Logo" style="width:${R}px;height:${R}px;object-fit:contain;border-radius:${w};display:block;" /></div>`:h?`<div class="crest" style="border-radius:${x};">${t(h)}</div>`:"",D=`
    ${C?`<div class="hdr-logo-center">${C}</div>`:""}
    <div class="hdr-center" style="text-align:${T};">
      <div class="title">${t(e.schoolName||"SoftCode Premier Academy")}</div>
      ${e.campusTagline?`<div class="tagline">${t(e.campusTagline)}</div>`:""}
    </div>`,L=`
    <div class="contact-block" style="text-align:${T};">
      ${e.branchName?`<div class="sub">${t(e.branchName)}</div>`:""}
      ${e.registrationNo?`<div class="sub-muted">${t(e.registrationNo)}</div>`:""}
      ${e.campusAddress?`<div class="sub-muted">${t(e.campusAddress)}</div>`:""}
      ${e.campusPhone?`<div class="sub-phone">Tel: ${t(e.campusPhone)}</div>`:""}
    </div>`,O=Number(e.previousArrears||0),B=Number(e.discountAmount||0),I=Number(e.lateFine||0),U=Number(e.gatewayFee||0),z=Number(e.balanceRemaining||0),H=String(e.status||"").trim().toUpperCase(),M=b.toUpperCase(),m=M&&M!=="NONE"?b:H||"PAID",f=z>0&&m.toUpperCase()!=="PARTIAL",g={header:`
      <div class="sec-header">
        ${k?`<div class="copy-strip">${t(k)}</div>`:""}
        ${D}
        ${L}
        <div class="doc-rule">
          <span class="doc-title">${t(e.receiptTitle||"FEE PAYMENT RECEIPT")}</span>
          <span class="badge-pill">${t(m)}</span>
        </div>
        ${f?'<div class="badge-row"><span class="badge-outline">PARTIAL PAYMENT</span></div>':""}
      </div>`,meta:`
      <div class="sec-block sec-meta">
        <div class="kv-row"><span class="lbl">Receipt No</span><span class="val">${t(e.txnRef)}</span></div>
        <div class="kv-row"><span class="lbl">Challan Ref</span><span class="val">${t(e.challanNo)}</span></div>
        ${e.billingMonth?`<div class="kv-row"><span class="lbl">Fee Month</span><span class="val">${t(e.billingMonth)}</span></div>`:""}
        <div class="kv-row"><span class="lbl">Date</span><span class="val">${t(e.paidAtLabel)}</span></div>
      </div>`,person:`
      <div class="sec-block">
        <div class="sec-cap">STUDENT DETAILS</div>
        <div class="kv-row"><span class="lbl">Student Name</span><span class="val">${t(e.studentName)}</span></div>
        <div class="kv-row"><span class="lbl">Roll / ID</span><span class="val">#${t(e.rollNo)}</span></div>
        <div class="kv-row"><span class="lbl">Class</span><span class="val">${t(e.grade)}</span></div>
        ${e.guardianName?`<div class="kv-row"><span class="lbl">Guardian</span><span class="val">${t(e.guardianName)}</span></div>`:""}
        ${e.cashierName?`<div class="kv-row"><span class="lbl">Received By</span><span class="val">${t(e.cashierName)}</span></div>`:""}
      </div>`,amounts:`
      <div class="sec-block">
        <div class="tbl-head">
          <span>PARTICULARS</span>
          <span>AMOUNT (${t(n)})</span>
        </div>
        <div class="kv-row"><span class="lbl">Payment Mode</span><span class="val">${t(e.gatewayName)}</span></div>
        ${e.proofReference?`<div class="kv-row"><span class="lbl">Ref / Slip No</span><span class="val">${t(e.proofReference)}</span></div>`:""}
        <div class="kv-row"><span class="lbl">Tuition &amp; Academic Fee</span><span class="val">${v(e.baseAmount,n)}</span></div>
        ${O>0?`<div class="kv-row"><span class="lbl">Previous Arrears</span><span class="val">+${v(O,n)}</span></div>`:""}
        ${I>0?`<div class="kv-row"><span class="lbl">Late Fee Fine</span><span class="val">+${v(I,n)}</span></div>`:""}
        ${B>0?`<div class="kv-row"><span class="lbl">Concession / Discount</span><span class="val">-${v(B,n)}</span></div>`:""}
        ${U>0?`<div class="kv-row"><span class="lbl">Gateway / Service Fee</span><span class="val">${v(U,n)}</span></div>`:""}
        <div class="total-box">
          <div class="total-row">
            <span>TOTAL PAID</span>
            <span>${P(e.totalAmount,n)}</span>
          </div>
          ${z>0?`<div class="bal-row"><span>BALANCE REMAINING</span><span>${P(z,n)}</span></div>`:""}
        </div>
        ${e.verifiedBy?`<div class="kv-row"><span class="lbl">Authorized By</span><span class="val">${t(e.verifiedBy)}</span></div>`:""}
      </div>`,verification:(()=>{if(!y&&!p)return"";let u=y?`<div class="barcode-wrap">${r}<div class="barcode-label">${t(i)}</div></div>`:"",A=p?`<div class="qr-wrap">${d}<div class="qr-cap">SCAN TO VERIFY</div></div>`:"";return N==="qr_first"?`<div class="ver-box">
          <div class="ver-cap">VERIFICATION</div>
          <div class="ver-stack">${A}${u}</div>
        </div>`:N==="side_by_side"?`<div class="ver-box">
          <div class="ver-cap">VERIFICATION</div>
          <div class="ver-row">${u}${A}</div>
        </div>`:`<div class="ver-box">
        <div class="ver-cap">VERIFICATION</div>
        <div class="ver-stack">${u}${A}</div>
      </div>`})(),footer:`
      <div class="sec-footer">
        ${e.signatoryTitle?`<div class="sign-line">${t(e.signatoryTitle)}</div>`:""}
        <div class="footer">
          <div>${t(e.footerNote||"Computer-generated official receipt. Verify barcode or QR at Campus Accounts.")}</div>
          <div class="foot-meta">${e.campusWebsite?`${t(e.campusWebsite)} \xB7 `:""}${c.toUpperCase()} POS</div>
        </div>
      </div>`};return E.filter(u=>!$.has(u)).map(u=>g[u]||"").join(`
`)}function J(e,c="80mm"){let s=c||e.paperWidth||"80mm",n=s==="58mm"?"58mm":"80mm",i=s==="58mm"?"9.5px":"10.5px",r=e.dualCopy?`${q(e,s,"STUDENT / GUARDIAN COPY")}
       <div class="tear-line"><span>\u2702 TEAR / CUT \u2014 OFFICE COPY BELOW</span></div>
       ${q(e,s,"OFFICE / ACCOUNTS COPY")}`:q(e,s);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${t(e.txnRef)}</title>
  <style>
    @page { size: ${n} auto; margin: 2mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; padding: 14px 8px 8px; width: ${n}; max-width: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ${i}; line-height: 1.4; color: #0f172a; background: #fff; font-variant-numeric: tabular-nums; }
    .sec-header { margin-bottom: 6px; }
    .copy-strip { display: inline-block; font-size: 8px; font-weight: 900; letter-spacing: 0.8px; padding: 2px 8px; margin-bottom: 6px; border-radius: 5px; text-transform: uppercase; background: linear-gradient(90deg, #059669, #0d9488); color: #fff; }
    .hdr-logo-center { display: flex; align-items: center; justify-content: center; padding-top: 14px; margin-bottom: 12px; }
    .hdr-center { margin-top: 8px; text-align: center; }
    .logo-frame { border: 1px solid #e2e8f0; border-radius: 7px; padding: 3px; background: #fff; flex-shrink: 0; }
    .crest { display: inline-flex; align-items: center; justify-content: center; border: 1px solid #cbd5e1; border-radius: 10px; width: ${s==="58mm"?"48px":"54px"}; height: ${s==="58mm"?"48px":"54px"}; font-size: ${s==="58mm"?"12px":"13px"}; font-weight: 900; letter-spacing: 1px; flex-shrink: 0; background: #f8fafc; color: #0f172a; }
    .title { font-size: ${s==="58mm"?"11.5px":"13px"}; font-weight: 900; text-transform: uppercase; letter-spacing: -0.2px; line-height: 1.2; color: #020617; }
    .tagline { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.25px; margin-top: 2px; color: #64748b; }
    .contact-block { margin-top: 4px; line-height: 1.35; }
    .sub { font-size: 9px; font-weight: 700; color: #1e293b; }
    .sub-muted { font-size: 8.5px; color: #475569; }
    .sub-phone { font-size: 8.5px; font-weight: 700; color: #0f172a; }
    .doc-rule { margin-top: 8px; border-top: 1px solid #f1f5f9; padding-top: 7px; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .doc-title { font-size: 8.5px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; background: linear-gradient(90deg, #059669, #0d9488); color: #fff; padding: 3px 8px; border-radius: 5px; }
    .badge-pill { background: #eef2ff; color: #4338ca; padding: 2px 7px; font-size: 8px; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.5px; text-transform: uppercase; border-radius: 5px; }
    .badge-row { display: flex; justify-content: center; gap: 5px; margin-top: 4px; }
    .badge-outline { border: 1px solid #fecdd3; background: #fff1f2; color: #be123c; padding: 2px 7px; font-size: 8px; font-weight: 900; text-transform: uppercase; border-radius: 5px; }
    .sec-block { margin: 8px 0; border-top: 1px solid #f1f5f9; padding-top: 7px; }
    .sec-meta { border-top: none; padding-top: 2px; }
    .sec-cap { font-size: 8.5px; font-weight: 900; letter-spacing: 0.8px; text-transform: uppercase; margin-bottom: 5px; color: #94a3b8; }
    .tbl-head { display: flex; justify-content: space-between; font-size: 8.5px; font-weight: 900; letter-spacing: 0.7px; text-transform: uppercase; color: #94a3b8; padding-bottom: 4px; margin-bottom: 4px; }
    .kv-row { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; padding: 2.5px 0; font-size: ${s==="58mm"?"9px":"10px"}; }
    .kv-row .lbl { font-weight: 700; color: #64748b; flex-shrink: 0; }
    .kv-row .val { font-weight: 800; color: #020617; text-align: right; }
    .total-box { border-radius: 9px; border: 1px solid #d1fae5; background: linear-gradient(90deg, #eef2ff 0%, #ecfdf5 60%, #fff1f2 100%); margin: 8px 0 4px; overflow: hidden; }
    .total-row { display: flex; justify-content: space-between; align-items: center; color: #1e1b4b; padding: 7px 9px; font-size: ${s==="58mm"?"11px":"12px"}; font-weight: 900; }
    .bal-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 9px; font-size: 9.5px; font-weight: 900; background: #fff1f2; color: #be123c; border-top: 1px solid #fecdd3; }
    .ver-box { border-top: 1px solid #f1f5f9; padding-top: 7px; margin-top: 7px; text-align: center; }
    .ver-cap { font-size: 8px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px; }
    .barcode-wrap { text-align: center; }
    .barcode-label { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9px; font-weight: 800; color: #475569; letter-spacing: 1px; margin-top: 2px; }
    .ver-stack { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .ver-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
    .qr-wrap { display: flex; flex-direction: column; align-items: center; }
    .qr-cap { font-size: 7.5px; font-weight: 800; letter-spacing: 0.5px; margin-top: 2px; color: #64748b; }
    .sec-footer { border-top: 1px solid #f1f5f9; padding-top: 6px; margin-top: 7px; }
    .sign-line { margin-top: 18px; border-top: 1px solid #cbd5e1; padding-top: 3px; font-size: 8.5px; font-weight: 800; color: #475569; text-align: center; text-transform: uppercase; letter-spacing: 0.4px; }
    .footer { font-size: 8px; text-align: center; margin-top: 6px; line-height: 1.35; color: #64748b; }
    .foot-meta { font-weight: 800; margin-top: 2px; letter-spacing: 0.5px; color: #94a3b8; }
    .tear-line { border-top: 1.5px dashed #cbd5e1; margin: 14px 0 12px; text-align: center; font-size: 8px; font-weight: 900; color: #64748b; letter-spacing: 0.6px; padding-top: 4px; }
  </style>
</head>
<body>
  ${r}
</body>
</html>`}function ee(e,c="80mm"){let s=e.currency||"USD",n=s==="USD"?"$":`${t(s)} `,i=e.barcodeValue||e.receiptNo||`POS-${Date.now()}`,r=F(i,c==="58mm"?28:34,"#000000"),o=e.qrPayload||`RECEIPT:${e.receiptNo}|TOTAL:${s}${Number(e.total||0).toFixed(2)}|METHOD:${e.paymentMethod}|CUSTOMER:${e.customerName}`,d=j(o,c==="58mm"?58:70,"#000000",2,"M"),y=c==="58mm"?"58mm":"80mm",p=c==="58mm"?"10px":"11px",h=e.logoDataUrl&&/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(e.logoDataUrl.trim())?e.logoDataUrl.trim():"",b=e.showLogoCrest!==!1&&(!!h||!!e.monogramInitials),a=e.logoShape==="circle"?"border-radius:9999px;":"border-radius:8px;",l=t((e.monogramInitials||e.businessName?.slice(0,2)||"SC").toUpperCase().slice(0,4)),w=b?h?`<div style="display:flex;justify-content:center;margin-bottom:5px;"><img src="${h}" alt="Logo" referrerpolicy="no-referrer" style="width:40px;height:40px;object-fit:contain;border:1px solid #cbd5e1;padding:2px;background:#fff;${a}" /></div>`:`<div style="display:flex;justify-content:center;margin-bottom:5px;"><div style="width:36px;height:36px;border:1.5px solid #000;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;${a}">${l}</div></div>`:"",x=e.stampLabel&&e.stampLabel!=="NONE"?`<div style="display:inline-block;margin-top:3px;padding:1.5px 6px;border:1.5px solid #000;font-size:9px;font-weight:900;letter-spacing:0.8px;">${t(e.stampLabel)}</div>`:"",R=(e.items||[]).map($=>{let S=Number($.unitPrice||0)*Number($.qty||1);return`<div class="item">
        <div class="item-name">${t($.name)}${$.meta?` <span class="sub">[${t($.meta)}]</span>`:""}</div>
        <div class="row">
          <span>${Number($.qty||1)} x ${n}${v($.unitPrice,s)}</span>
          <span>${n}${v(S,s)}</span>
        </div>
      </div>`}).join(""),T=$=>`
  <div class="center">
    ${$?`<div style="font-size:8.5px;font-weight:900;letter-spacing:0.7px;text-transform:uppercase;margin-bottom:4px;border:1px solid #000;display:inline-block;padding:1px 6px;">${t($)}</div>`:""}
    ${w}
    <div class="title">${t(e.businessName)}</div>
    ${e.branchName?`<div class="sub">${t(e.branchName)}</div>`:""}
    ${e.campusAddress?`<div class="sub">${t(e.campusAddress)}</div>`:""}
    ${e.campusPhone?`<div class="sub">Tel: ${t(e.campusPhone)}</div>`:""}
    <div class="sub" style="margin-top:2px;"><strong>${t(e.receiptTitle||"SALES TAX INVOICE / RECEIPT")}</strong></div>
    ${x}
  </div>
  <div class="hr"></div>
  <div class="row"><span>Receipt #:</span><span>${t(e.receiptNo)}</span></div>
  <div class="row"><span>Date/Time:</span><span>${t(e.timestampLabel)}</span></div>
  <div class="row"><span>Customer:</span><span>${t(e.customerName||"Walk-in Customer")}</span></div>
  ${e.cashierName?`<div class="row"><span>Cashier:</span><span>${t(e.cashierName)}</span></div>`:""}
  <div class="row"><span>Method:</span><span>${t(e.paymentMethod)}</span></div>
  <div class="hr"></div>
  ${R}
  <div class="hr"></div>
  <div class="row"><span>Subtotal:</span><span>${n}${v(e.subtotal,s)}</span></div>
  ${e.discount?`<div class="row"><span>Discount:</span><span>-${n}${v(e.discount,s)}</span></div>`:""}
  ${e.tax?`<div class="row"><span>GST / Tax:</span><span>${n}${v(e.tax,s)}</span></div>`:""}
  <div class="total-box">
    <div class="total-row">
      <span>TOTAL PAID</span>
      <span>${n}${v(e.total,s)}</span>
    </div>
  </div>
  ${e.cashTendered!==void 0&&e.cashTendered>0?`<div class="row"><span>Cash Tendered:</span><span>${n}${v(e.cashTendered,s)}</span></div>`:""}
  ${e.changeDue!==void 0&&e.changeDue>0?`<div class="row"><span>Change Return:</span><span>${n}${v(e.changeDue,s)}</span></div>`:""}
  ${e.showBarcode!==!1?`<div class="barcode-wrap">${r}<div class="barcode-label">${t(i)}</div></div>`:""}
  ${e.showQr!==!1?`<div class="qr-wrap">${d}</div>`:""}
  <div class="footer">
    ${t(e.footerNote||"*** THANK YOU FOR YOUR BUSINESS ***")}<br/>
    SoftCode POS Hardware Engine (${c})
  </div>`,N=e.dualCopy?`${T("STUDENT / CUSTOMER COPY")}<div class="hr" style="margin:12px 0;border-top:1.5px dashed #000;"></div><div class="center sub" style="margin-bottom:8px;">\u2702 TEAR / OFFICE RECORD COPY</div>${T("OFFICE / COUNTER COPY")}`:T();return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${t(e.receiptNo)}</title>
  <style>
    @page { size: ${y} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 4px 6px; width: ${y}; max-width: 100%; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: ${p}; line-height: 1.35; color: #000; background: #fff; }
    .center { text-align: center; }
    .title { font-size: 13px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; }
    .sub { font-size: 9px; color: #333; }
    .hr { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; }
    .row span:last-child { text-align: right; font-weight: 700; }
    .item { margin-bottom: 4px; }
    .item-name { font-weight: 700; }
    .total-box { border: 1.5px solid #000; padding: 5px 6px; margin: 6px 0; }
    .total-row { display: flex; justify-content: space-between; font-size: 12px; font-weight: 900; }
    .barcode-wrap { margin-top: 7px; text-align: center; }
    .barcode-label { font-size: 9px; font-weight: 800; letter-spacing: 1px; margin-top: 2px; }
    .qr-wrap { margin-top: 6px; display: flex; flex-direction: column; align-items: center; }
    .footer { font-size: 9px; text-align: center; margin-top: 8px; }
  </style>
</head>
<body>
  ${N}
</body>
</html>`}function te(e,c="80mm"){let s=e.ticketNo||"KOT-001",n=F(s,c==="58mm"?24:30,"#000000"),i=c==="58mm"?"58mm":"80mm",r=(e.items||[]).map(o=>`<div class="kot-item">
        <div class="kot-line">
          <span class="qty">${Number(o.qty||1)}x</span>
          <span class="name">${t(o.name)}</span>
        </div>
        ${o.notes?`<div class="notes">>> NOTE: ${t(o.notes)}</div>`:""}
        ${o.station?`<div class="station">Station: ${t(o.station)}</div>`:""}
      </div>`).join("");return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KOT ${t(e.ticketNo)}</title>
  <style>
    @page { size: ${i} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 5px 6px; width: ${i}; max-width: 100%; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; color: #000; background: #fff; }
    .banner { background: #000; color: #fff; text-align: center; padding: 5px 4px; font-weight: 900; font-size: 13px; letter-spacing: 0.8px; }
    .meta { margin: 6px 0; font-size: 11px; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .table-box { border: 2px solid #000; text-align: center; padding: 4px; font-size: 15px; font-weight: 900; margin: 6px 0; text-transform: uppercase; }
    .hr { border-top: 2px dashed #000; margin: 6px 0; }
    .kot-item { padding: 5px 0; border-bottom: 1px dotted #888; }
    .kot-line { display: flex; gap: 6px; font-size: 13px; font-weight: 900; }
    .qty { min-width: 28px; }
    .notes { font-size: 11px; font-weight: 800; padding-left: 34px; margin-top: 2px; }
    .station { font-size: 9px; padding-left: 34px; text-transform: uppercase; }
    .barcode-wrap { margin-top: 8px; text-align: center; }
    .footer { text-align: center; font-size: 9px; margin-top: 6px; }
  </style>
</head>
<body>
  <div class="banner">KITCHEN ORDER TICKET (KOT)</div>
  <div class="table-box">${t(e.tableOrOrder)}</div>
  <div class="meta">
    <div class="row"><span><strong>KOT #:</strong></span><span><strong>${t(e.ticketNo)}</strong></span></div>
    <div class="row"><span>Venue:</span><span>${t(e.businessName)}</span></div>
    ${e.station?`<div class="row"><span>Station:</span><span><strong>${t(e.station)}</strong></span></div>`:""}
    ${e.waiterOrCashier?`<div class="row"><span>Server:</span><span>${t(e.waiterOrCashier)}</span></div>`:""}
    ${e.orderType?`<div class="row"><span>Mode:</span><span>${t(e.orderType)}</span></div>`:""}
    <div class="row"><span>Time:</span><span>${t(e.timestampLabel)}</span></div>
  </div>
  <div class="hr"></div>
  ${r}
  <div class="barcode-wrap">${n}</div>
  <div class="footer">${t(e.footerNote||"FIRE ORDER IMMEDIATELY \xB7 CHEF COPY")} (${c})</div>
</body>
</html>`}function se(e){let c=e.trackingNo||`EXP-PK-${Date.now()}`,s=F(c,56,"#000000"),n=`WAYBILL:${c}|FROM:${e.origin}|TO:${e.destination}|KG:${e.weightKg}|COD:${Number(e.codAmount||0)}`,i=j(n,86,"#000000",2,"M"),r=e.currency||"PKR";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Waybill 4x6 - ${t(c)}</title>
  <style>
    @page { size: 100mm 150mm; margin: 3mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; width: 94mm; font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif; color: #000; background: #fff; }
    .label { border: 2px solid #000; width: 100%; min-height: 142mm; display: flex; flex-direction: column; justify-content: space-between; }
    .hdr { background: #000; color: #fff; padding: 6px 8px; display: flex; justify-content: space-between; align-items: center; }
    .hdr-brand { font-size: 13px; font-weight: 900; letter-spacing: 0.6px; text-transform: uppercase; }
    .hdr-service { font-size: 10px; font-weight: 800; border: 1px solid #fff; padding: 2px 6px; text-transform: uppercase; }
    .route-strip { display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-bottom: 2px solid #000; background: #f8fafc; }
    .hub { font-size: 14px; font-weight: 900; text-transform: uppercase; }
    .arrow { font-size: 16px; font-weight: 900; }
    .parties { display: grid; grid-template-columns: 1fr; border-bottom: 2px solid #000; }
    .box { padding: 6px 8px; border-bottom: 1px dashed #666; }
    .box:last-child { border-bottom: none; }
    .lbl { font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #444; }
    .val { font-size: 11px; font-weight: 800; margin-top: 2px; }
    .subval { font-size: 9px; color: #222; margin-top: 1px; }
    .metrics { display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 2px solid #000; text-align: center; }
    .metric { padding: 6px 4px; border-right: 1px solid #000; }
    .metric:last-child { border-right: none; }
    .metric-val { font-size: 12px; font-weight: 900; margin-top: 2px; }
    .barcode-zone { padding: 8px; text-align: center; border-bottom: 2px solid #000; }
    .track-no { font-family: monospace; font-size: 13px; font-weight: 900; letter-spacing: 1.5px; margin-top: 4px; }
    .qr-footer { padding: 6px 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .meta-col { font-size: 9px; line-height: 1.45; }
  </style>
</head>
<body>
  <div class="label">
    <div>
      <div class="hdr">
        <div class="hdr-brand">${t(e.companyName||"SoftCode Express Cargo")}</div>
        <div class="hdr-service">${t(e.serviceType||"PRIORITY 4x6 WAYBILL")}</div>
      </div>

      <div class="route-strip">
        <span class="hub">${t(e.origin)}</span>
        <span class="arrow">&rarr;</span>
        <span class="hub">${t(e.destination)}</span>
      </div>

      <div class="parties">
        <div class="box">
          <div class="lbl">From / Shipper</div>
          <div class="val">${t(e.senderName)}</div>
          ${e.senderPhone?`<div class="subval">Tel: ${t(e.senderPhone)}</div>`:""}
        </div>
        <div class="box">
          <div class="lbl">To / Consignee</div>
          <div class="val">${t(e.consigneeName)}</div>
          ${e.consigneePhone?`<div class="subval">Tel: ${t(e.consigneePhone)}</div>`:""}
        </div>
      </div>

      <div class="metrics">
        <div class="metric">
          <div class="lbl">Weight</div>
          <div class="metric-val">${Number(e.weightKg||1).toFixed(1)} KG</div>
        </div>
        <div class="metric">
          <div class="lbl">Pieces</div>
          <div class="metric-val">${Number(e.pieces||1)} PCS</div>
        </div>
        <div class="metric">
          <div class="lbl">COD Collect</div>
          <div class="metric-val">${Number(e.codAmount||0)>0?`${t(r)} ${v(Number(e.codAmount||0),r)}`:"PREPAID"}</div>
        </div>
      </div>

      <div class="barcode-zone">
        ${s}
        <div class="track-no">${t(c)}</div>
      </div>
    </div>

    <div class="qr-footer">
      <div class="meta-col">
        <div><strong>Booked:</strong> ${t(e.bookedDate)}</div>
        <div><strong>Status:</strong> ${t(e.status)}</div>
        ${e.riderOrCarrier?`<div><strong>Carrier:</strong> ${t(e.riderOrCarrier)}</div>`:""}
        ${e.notes?`<div><strong>Notes:</strong> ${t(e.notes)}</div>`:""}
        <div>Scan 2D QR for live POD &amp; Tracking</div>
      </div>
      <div>${i}</div>
    </div>
  </div>
</body>
</html>`}function ne(e,c,s,n){let i=K(s),r=/^#[0-9a-fA-F]{6}$/.test(String(n?.accentColor||"").trim())?String(n?.accentColor).trim():"#0f172a",o=n?.showLogoCrest!==!1,d=String(n?.monogramInitials||"SPA").trim().slice(0,4)||"SPA",y=String(n?.footerNote||"").trim(),p=n?.logoShape==="circle"?"9999px":"2px",h=n?.logoShape==="circle"?"9999px":"3px",b=c.map(a=>{let l=F(a.code,40,"#000000");return`<div class="sticker">
        <div style="display:flex;align-items:center;justify-content:center;gap:4px;">
          ${i?`<img src="${i}" alt="" style="width:14px;height:14px;object-fit:contain;border-radius:${p};overflow:hidden;flex-shrink:0;" />`:o?`<span style="display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:${h};background:${r};color:#fff;font-size:6.5px;font-weight:900;flex-shrink:0;">${t(d)}</span>`:""}
          <div class="s-school">${t(e)}</div>
        </div>
        <div class="s-title">${t(a.title)}</div>
        <div class="s-sub">${t(a.subtitle)}</div>
        <div class="s-bar">${l}</div>
        <div class="s-code">${t(a.code)}</div>
        <div class="s-meta">${t(a.meta)}</div>
        ${y?`<div class="s-foot">${t(y)}</div>`:""}
      </div>`}).join("");return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Barcode Labels - ${t(e)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #fff; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; }
    .sticker { border: 1px dashed #94a3b8; border-radius: 6px; padding: 6px 8px; text-align: center; page-break-inside: avoid; }
    .s-school { font-size: 8px; font-weight: 800; text-transform: uppercase; color: #475569; }
    .s-title { font-size: 11px; font-weight: 900; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s-sub { font-size: 9px; font-weight: 700; color: #334155; margin-bottom: 4px; }
    .s-bar { margin: 2px 0; }
    .s-code { font-family: monospace; font-size: 9px; font-weight: 900; letter-spacing: 0.8px; }
    .s-meta { font-size: 8px; color: #64748b; margin-top: 2px; }
    .s-foot { font-size: 7px; font-weight: 700; color: #64748b; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="grid">${b}</div>
</body>
</html>`}function ie(e,c=!1){let s=new TextEncoder,n=[],i=e.paperWidth||"80mm",r=i==="58mm"?32:48,o=String(e.currency||"PKR").toUpperCase(),d=c||!!e.kickDrawer,y=e.autoCut!==!1,p="-".repeat(r),h="=".repeat(r),b=m=>String(m||"").replace(/[^\x20-\x7E]/g," ").replace(/\s+/g," ").trim(),a=(...m)=>n.push(...m),l=m=>{let f=b(m);for(let g of s.encode(f+`
`))n.push(g)},w=m=>{let f=b(m).split(" ").filter(Boolean),g="";for(let u of f)g?g.length+1+u.length<=r?g+=" "+u:(l(g),g=u.slice(0,r)):g=u.slice(0,r);g&&l(g)},x=(m,f)=>{let g=b(m),u=b(f);if(g.length+u.length+1<=r)l(`${g}${" ".repeat(r-g.length-u.length)}${u}`);else{let A=Math.max(8,r-u.length-1),W=g.slice(0,A),Q=Math.max(1,r-W.length-u.length);l(`${W}${" ".repeat(Q)}${u}`)}},R=m=>{if(!m||!m.widthBytes||!m.height||!m.data?.length)return;let f=m.widthBytes&255,g=m.widthBytes>>8&255,u=m.height&255,A=m.height>>8&255;a(27,97,1),a(29,118,48,0,f,g,u,A,...m.data),a(10)},T=m=>{let f=Array.from(s.encode(b(m).slice(0,220)));if(f.length===0)return;let g=f.length+3,u=g&255,A=g>>8&255;a(29,40,107,4,0,49,65,50,0),a(29,40,107,3,0,49,67,i==="58mm"?4:5),a(29,40,107,3,0,49,69,49),a(29,40,107,u,A,49,80,48,...f),a(29,40,107,3,0,49,81,48),l("")},N=m=>{let f=(m||"").replace(/[^\x20-\x7E]/g,"").slice(0,24);if(!f)return;a(29,104,i==="58mm"?44:54,29,119,2,29,72,2);let g=Array.from(s.encode(`{B${f}`));a(29,107,73,g.length,...g),l("")},$=new Set(e.hiddenSections||[]),S=["header","meta","person","amounts","verification","footer"],E=e.sectionOrder&&e.sectionOrder.length>0?e.sectionOrder:S,k=Number(e.previousArrears||0),C=Number(e.discountAmount||0),D=Number(e.lateFine||0),L=Number(e.balanceRemaining||0),O=b(e.stampLabel),B=e.verificationOrder||"barcode_first",I=e.showBarcode!==!1,U=e.showQr!==!1,z=e.challanNo||e.txnRef||`CH-2026-${e.rollNo}`,H=e.qrPayload||`CHALLAN:${z}|TXN:${e.txnRef}|ROLL:${e.rollNo}|AMT:${o} ${Number(e.totalAmount||0)}|STATUS:${e.status}`,M=m=>{for(let f of E)if(!$.has(f))if(f==="header"){a(27,97,1),m&&(a(27,69,1),l(`[ ${m} ]`),a(27,69,0)),R(e.logoRasterBitmap),a(27,69,1,27,33,24),w(e.schoolName||"SOFTCODE ENTERPRISE"),a(27,33,0,27,69,0),e.campusTagline&&w(e.campusTagline),e.branchName&&w(e.branchName),e.registrationNo&&w(`Reg: ${e.registrationNo}`),e.campusAddress&&w(e.campusAddress),e.campusPhone&&w(`Helpline: ${e.campusPhone}`),l(h),a(27,69,1),l(e.receiptTitle||"OFFICIAL THERMAL FEE RECEIPT");let g=[`STATUS: ${e.status}`,L>0?"PARTIAL":"",O&&O.toUpperCase()!=="NONE"?`[${O}]`:""].filter(Boolean).join(" ");l(g),a(27,69,0)}else f==="meta"?(a(27,97,0),l(p),x("Receipt Ref:",e.txnRef),x("Challan #:",e.challanNo),e.billingMonth&&x("Billing Month:",e.billingMonth),x("Date / Time:",e.paidAtLabel)):f==="person"?(a(27,97,0),l(p),x("Student:",e.studentName),x("Roll / Class:",`#${e.rollNo} (${e.grade})`),e.guardianName&&x("Guardian:",e.guardianName),e.cashierName&&x("Cashier:",e.cashierName)):f==="amounts"?(a(27,97,0),l(p),x("Channel:",e.gatewayName),e.proofReference&&x("TID / Slip:",e.proofReference),x("Tuition & Fee:",P(e.baseAmount,o)),k>0&&x("Prev Arrears:",`+${P(k,o)}`),D>0&&x("Late Fine:",`+${P(D,o)}`),C>0&&x("Discount:",`-${P(C,o)}`),x("Charges:",P(e.gatewayFee,o)),l(h),a(27,69,1,27,33,16),x("TOTAL PAID:",P(e.totalAmount,o)),a(27,33,0,27,69,0),L>0&&x("BAL REMAINING:",P(L,o)),l(h),e.verifiedBy&&x("Verified By:",e.verifiedBy)):f==="verification"?(a(27,97,1),B==="qr_first"?(U&&T(H),I&&N(z)):(I&&N(z),U&&T(H))):f==="footer"&&(a(27,97,1),e.signatoryTitle&&(l(""),l(""),l("------------------------"),l(e.signatoryTitle)),l(p),w(e.footerNote||"Thank you - Verified Institutional Receipt"),e.campusWebsite&&w(e.campusWebsite))};return a(27,64),d&&a(...Y(0)),e.dualCopy?(M("STUDENT / GUARDIAN COPY"),a(10,10),y?a(29,86,66,16):(a(27,97,1),l(p),l("TEAR HERE - OFFICE COPY"),l(p)),M("OFFICE / ACCOUNTS COPY")):M(e.copyLabel),a(10,10,10),y&&a(29,86,65,16),new Uint8Array(n)}function oe(e,c=!1){let s=new TextEncoder,n=[],i=e.currency||"USD",r=i==="PKR"?"PKR ":"$",o=(...p)=>n.push(...p),d=p=>{let h=String(p||"").replace(/[^\x20-\x7E]/g," ");for(let b of s.encode(h+`
`))n.push(b)};o(27,64),c&&o(...Y(0)),o(27,97,1),o(27,69,1),d(e.businessName||"SOFTCODE POS"),o(27,69,0),d(e.receiptTitle||"SALES RECEIPT"),d("--------------------------------"),o(27,97,0),d(`Receipt:  ${e.receiptNo}`),d(`Date:     ${e.timestampLabel}`),d(`Customer: ${e.customerName}`),d(`Method:   ${e.paymentMethod}`),d("--------------------------------");for(let p of e.items||[])d(String(p.name||"").slice(0,32)),d(`  ${p.qty} x ${r}${v(p.unitPrice,i)} = ${r}${v(p.qty*p.unitPrice,i)}`);d("--------------------------------"),o(27,69,1),d(`TOTAL: ${r}${v(e.total,i)}`),o(27,69,0),e.cashTendered&&d(`Cash:  ${r}${v(e.cashTendered,i)}`),e.changeDue&&d(`Chg:   ${r}${v(e.changeDue,i)}`),d("--------------------------------"),o(27,97,1);let y=(e.barcodeValue||e.receiptNo).replace(/[^\x20-\x7E]/g,"").slice(0,24);if(y.length>0){o(29,104,46,29,119,2,29,72,2);let p=Array.from(s.encode(`{B${y}`));o(29,107,73,p.length,...p),d("")}return d(e.footerNote||"Thank you!"),o(10,10,10,29,86,65,16),new Uint8Array(n)}function re(e){let c=new TextEncoder,s=[],n=(...r)=>s.push(...r),i=r=>{let o=String(r||"").replace(/[^\x20-\x7E]/g," ");for(let d of c.encode(o+`
`))s.push(d)};n(27,64,27,97,1,27,69,1),i("*** KITCHEN ORDER TICKET ***"),i(e.tableOrOrder.toUpperCase()),n(27,69,0,27,97,0),i(`KOT #:  ${e.ticketNo}`),i(`Venue:  ${e.businessName}`),e.station&&i(`Station:${e.station}`),i(`Time:   ${e.timestampLabel}`),i("================================");for(let r of e.items||[])n(27,69,1),i(`${r.qty}x ${r.name}`),n(27,69,0),r.notes&&i(`   NOTE: ${r.notes}`);return i("================================"),n(10,10,10,29,86,65,16),new Uint8Array(s)}export{G as a,X as b,Y as c,Z as d,J as e,ee as f,te as g,se as h,ne as i,ie as j,oe as k,re as l};
