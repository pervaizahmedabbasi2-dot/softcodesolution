import{c as D,d as it,f as tt}from"./chunk-QWP42QHF.js";import{c as ot,e as nt}from"./chunk-O3NALVAZ.js";var at={jan:0,january:0,feb:1,february:1,mar:2,march:2,apr:3,april:3,may:4,jun:5,june:5,jul:6,july:6,aug:7,august:7,sep:8,sept:8,september:8,oct:9,october:9,nov:10,november:10,dec:11,december:11};function n(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function _(t,i,e){if(!Number.isFinite(t)||!Number.isFinite(i)||!Number.isFinite(e)||t<1990||t>2100||i<0||i>11||e<1||e>31)return null;let o=new Date(t,i,e,0,0,0,0);return Number.isFinite(o.getTime())?o.getTime():null}function et(t){let i=String(t??"").replace(/\s+/g," ").trim();if(!i||i==="-"||i==="\u2014")return null;let e=i.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);if(e)return _(Number(e[1]),Number(e[2])-1,Number(e[3]));let o=i.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);if(o){let s=Number(o[1]),c=Number(o[2]),u=Number(o[3]);if(c<=12)return _(u,c-1,s);if(s<=12)return _(u,s-1,c)}let r=i.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/);if(r){let s=at[r[2].toLowerCase()];if(s!==void 0)return _(Number(r[3]),s,Number(r[1]))}let a=i.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);if(a){let s=at[a[1].toLowerCase()];if(s!==void 0)return _(Number(a[3]),s,Number(a[2]))}let p=i.match(/\b([A-Za-z]{3,9})\s+(\d{4})\b/);if(p){let s=at[p[1].toLowerCase()];if(s!==void 0)return _(Number(p[2]),s,1)}return null}function ct(t,i,e){if(typeof e=="number"&&e>=0&&e<i.length){let o=et(i[e]);if(o!==null)return o}for(let o=0;o<t.length;o++){let r=(t[o]||"").toLowerCase();if(/date|time|month|session|issued|due|sent|created|appointment|period/.test(r)){let a=et(i[o]);if(a!==null)return a}}for(let o=0;o<i.length;o++){let r=et(i[o]);if(r!==null)return r}return null}function xt(t,i,e,o){let r=String(e.searchQuery||"").trim().toLowerCase(),a=r?r.split(/\s+/).filter(Boolean):[],p=e.fromDate?et(e.fromDate):null,s=e.toDate?et(e.toDate):null,c=s!==null?s+86399999:null,u=0;return{filteredRows:i.filter(g=>{if(a.length>0){let d=g.join(" ").toLowerCase();for(let $ of a)if(!d.includes($))return!1}let f=ct(t,g,o);return f!==null&&u++,!((p!==null||c!==null)&&(f===null||p!==null&&f<p||c!==null&&f>c))}),datedRowCount:u}}function dt(t){let i=String(t??"").trim();if(!i||i==="-"||i==="\u2014"||/^\+?\d{2,4}[\s-]\d{3}[\s-]\d{4,}/.test(i)||/%/.test(i)||/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/.test(i))return null;let e=i.match(/(?:PKR|USD|AED|SAR|GBP|RS\.?)\s*([+-]?\s*[\d,]+(?:\.\d+)?)/i);if(e){let o=e[1].replace(/[\s,]/g,""),r=Number(o);return Number.isFinite(r)?r:null}if(/^[+-]?\s*[\d,]+(?:\.\d+)?$/.test(i)){let o=Number(i.replace(/[\s,]/g,""));return Number.isFinite(o)?o:null}return null}function j(t,i="PKR"){let e=Number(t||0);return Number.isFinite(e)?String(i||"PKR").toUpperCase()==="PKR"?Math.round(e).toLocaleString("en-PK"):e.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"0"}function rt(t,i,e="PKR"){let o=String(e||"PKR").toUpperCase(),r=[];for(let l=0;l<t.length;l++){let g=String(t[l]||"").trim(),f=g.toLowerCase();if(/roll|phone|cnic|ref|slip|challan|receipt|voucher|code|id\b|count|students|months|rate\b|%/i.test(f)&&!/amount|pkr|bakaya|arrears|salary|billed|collected|debit|credit|inflow|outflow|fee|balance|fine|margin|expense|income|deposit|total/i.test(f))continue;let d=/amount|pkr|debit|credit|aamdani|kharcha|inflow|outflow|fee|bakaya|arrears|salary|billed|collected|balance|margin|nafa|expense|income|fine|total|variance|deposit|cash|meezan|hbl|digital|petty|pay/i.test(f),$=0,S=0,h=0;for(let b of i){let v=b[l]??"",k=String(v);(/\b(?:PKR|USD|AED|SAR|GBP|RS\.?)\s*[+-]?\s*\d/i.test(k)||/\d\s*(?:PKR|USD|AED|SAR|GBP|RS\.?)\b/i.test(k))&&S++;let z=dt(v);z!==null&&($++,h+=z)}if(d&&$>0||S>0){let b=/debit|kharcha|outflow|expense|petty|bakaya|arrears|fine/.test(f),v=/credit|aamdani|inflow|income|collected|receipt|deposit|salary|billed|fee|cash|meezan|hbl|digital|margin|nafa/.test(f);r.push({colIndex:l,label:g,total:h,kind:b&&!v?"debit":v&&!b?"credit":"neutral"})}}let a=0,p=0;for(let l of r)l.kind==="credit"?a+=l.total:l.kind==="debit"&&(p+=l.total);let s=a>0&&p>0,c=s?a-p:r[0]?.total??0,u=s?c:r.find(l=>/net|total|amount|collected|bakaya|arrears|balance/i.test(l.label))?.total??r[0]?.total??0;return{amountColumns:r,totalCredit:a,totalDebit:p,netBalance:c,primaryTotal:u,hasInflowOutflowSplit:s,currency:o}}function pt(t,i,e){let o=[];return t.fromDate&&t.toDate?o.push(`Period: ${t.fromDate} to ${t.toDate}`):t.fromDate?o.push(`From: ${t.fromDate}`):t.toDate?o.push(`Up to: ${t.toDate}`):o.push("Period: All Dates"),t.searchQuery?.trim()&&o.push(`Filter: "${t.searchQuery.trim()}"`),o.push(`Records: ${i}${e>i?` of ${e}`:""}`),o.join(" \xB7 ")}function st(t,i,e,o){return i?`<img src="${i}" alt="" style="width:12px;height:12px;object-fit:contain;border-radius:2px;flex-shrink:0;opacity:0.85;" />`:`<span style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:3px;background:${o};color:#fff;font-size:6.5px;font-weight:900;flex-shrink:0;">${n(e.slice(0,2))}</span>`}function ht(t){let i=tt(t.branding,t.tableId,t.canonicalTableId),e=i.branding,o=i.customHeading||t.title,r=String(e.currencySymbol||"PKR").toUpperCase(),a=it(e.logoDataUrl),p=(e.monogramInitials||"SPA").trim().slice(0,4),s=Math.min(64,Math.max(28,Number(e.logoSizePx||42))),c=rt(t.headers,t.rows,r),u=t.totalUnfilteredCount??t.rows.length,l=pt(t.criteria,t.rows.length,u),g=t.statementRef||`STM-${new Date().toISOString().slice(0,10).replace(/-/g,"")}`,f=new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),d=/^#[0-9a-fA-F]{6}$/.test(e.headerAccentColor||"")?e.headerAccentColor:"#0f172a",$=nt(g,30,"#0f172a"),S=t.qrPayload&&t.qrPayload.trim()?t.qrPayload.trim():`STATEMENT:${g}|TITLE:${o}|RECORDS:${t.rows.length}|FROM:${t.criteria.fromDate||"ALL"}|TO:${t.criteria.toDate||"ALL"}|NET:${r} ${Math.round(c.primaryTotal)}`,h=ot(S,60,d,2,"M"),b=e.logoShape==="circle"?"9999px":"10px",v=e.showLogoCrest===!1?"":a?`<div class="logo-box" style="border-radius:${b};overflow:hidden;"><img src="${a}" alt="School Logo" style="width:${s}px;height:${s}px;object-fit:contain;border-radius:${b};display:block;" /></div>`:`<div class="crest-box" style="border-radius:${b};">${n(p)}</div>`,k=i.showFieldLogos?st(e,a,p,d):"",z=t.rows.length===1,E=e.stampLabel&&e.stampLabel!=="NONE"?e.stampLabel:"VERIFIED",N=new Set(c.amountColumns.map(m=>m.colIndex)),R=new Map(c.amountColumns.map(m=>[m.colIndex,m])),U=new Set(e.hiddenSections||[]),V=e.logoPlacement==="top"?`brand-col align-${e.headerAlign||"center"}`:e.logoPlacement==="right"?"brand-row rev":"brand-row",Y=`text-align:${e.logoPlacement==="top"?e.headerAlign||"center":e.headerAlign||"left"};`,L=[e.address,e.phone?`Tel: ${e.phone}`:""].filter(Boolean).map(n).join(" \xB7 "),q=`
    <div class="hdr">
      <div class="brand-wrap ${V}">
        ${v}
        <div style="${Y}flex:1;min-width:0;">
          <span class="badge">${n(E)} ${z?"RECORD SLIP":"STATEMENT"}</span>
          <div class="school-name">${n(e.schoolName||D.schoolName)}</div>
          ${L?`<div class="contact">${L}</div>`:""}
        </div>
      </div>
      <div class="hdr-right">
        <div class="ref-chip">Ref: ${n(g)}</div>
        <div class="meta-line">${n(f)}</div>
      </div>
    </div>`,G=`
    <div class="doc-head-row">
      <div class="min-w-0">
        <div class="stmt-title">${n(o)}</div>
        <div class="stmt-sub">${n(z?t.roleLabel||"Official Campus Record":`${l}${t.roleLabel?` \xB7 ${t.roleLabel}`:""}`)}</div>
      </div>
      <div class="orient-tag">${n(i.a4Orientation==="portrait"?"Portrait":"Landscape")}</div>
    </div>`,W=c.amountColumns.slice(0,4).map(m=>`
    <div class="amt-chip">
      <span class="amt-chip-lbl">${k?`<span class="lbl-row">${k}<span>${n(m.label)}</span></span>`:n(m.label)}</span>
      <span class="amt-chip-val ${m.kind==="debit"?"debit":m.kind==="credit"?"credit":""}">${n(r)} ${j(m.total,r)}</span>
    </div>`).join(""),Z=c.amountColumns.length>0?`<div class="amt-highlight">
        <div class="amt-main">
          <div>
            <div class="amt-main-lbl">${z?"Total Amount":c.hasInflowOutflowSplit?"Net Statement Balance":"Statement Total"}</div>
            ${c.amountColumns.length>1||c.hasInflowOutflowSplit?`<div class="amt-chips">${W}</div>`:""}
          </div>
          <div class="amt-main-val">${n(r)} ${j(c.primaryTotal,r)}</div>
        </div>
      </div>`:"",J=t.headers.map((m,M)=>`<th class="${N.has(M)?"num":""}">${n(m)}</th>`).join(""),H=t.rows.length===0?`<tr><td colspan="${Math.max(1,t.headers.length)}" class="empty">No records matched the selected search or date range.</td></tr>`:t.rows.map((m,M)=>`
      <tr class="${M%2===1?"alt":""}">
        ${t.headers.map((B,I)=>{let lt=m[I]??"-";return`<td class="${N.has(I)?"num":""}">${n(lt||"-")}</td>`}).join("")}
      </tr>`).join(""),K=c.amountColumns.length>0&&t.rows.length>0?`<tfoot>
        <tr>
          ${t.headers.map((m,M)=>{if(M===0)return`<td>TOTAL (${t.rows.length} Rows)</td>`;let B=R.get(M);return B?`<td class="num">${n(r)} ${j(B.total,r)}</td>`:"<td></td>"}).join("")}
        </tr>
      </tfoot>`:"",w=z?`<div class="particulars-card">
        <div class="particulars-hdr">
          <span>Record Particulars</span>
          <span class="particulars-count">${t.headers.length} Field(s)</span>
        </div>
        <div class="particulars-grid">
          ${t.headers.map((m,M)=>{let B=String(t.rows[0]?.[M]??"").trim()||"\u2014",I=N.has(M);return`<div class="p-row">
              <div class="p-lbl">${k?`<span class="lbl-row">${k}<span>${n(m||`Field ${M+1}`)}</span></span>`:n(m||`Field ${M+1}`)}</div>
              <div class="p-val ${I?"num":""}">${n(B)}</div>
            </div>`}).join("")}
        </div>
      </div>`:"",O=z&&i.slipLayout==="voucher_grid"?w:`<div class="tbl-wrap"><table>
        <thead><tr>${J}</tr></thead>
        <tbody>${H}</tbody>
        ${K}
      </table></div>`,x=e.showBarcodeVerification!==!1,C=e.showQrVerification!==!1,y=e.verificationOrder==="qr_first"?`${C?`<div>${h}</div>`:""}${x?`<div class="bar-box">${$}<div class="bar-ref">${n(g)}</div></div>`:""}`:`${x?`<div class="bar-box">${$}<div class="bar-ref">${n(g)}</div></div>`:""}${C?`<div>${h}</div>`:""}`,T=x||C?`<div class="ver-strip ${e.verificationOrder==="side_by_side"?"side":""}">${y}</div>`:"",X=`
    <div class="footer-grid">
      <div class="foot-note">${n(e.footerNote||D.footerNote)}</div>
      <div class="sign-block">
        <div class="sign-line">${n(e.signatoryTitle||"Principal & Accounts Directorate")}</div>
        ${e.website?`<div class="foot-note">${n(e.website)}</div>`:""}
      </div>
    </div>`,Q={header:q,meta:G,person:O,amounts:Z,verification:T,footer:X},F=(e.sectionOrder||D.sectionOrder).filter(m=>!U.has(m)).map(m=>Q[m]||"").filter(Boolean).join(`
`),P=i.showWatermark?`<div class="wm-bg">${n((e.schoolName||p).toUpperCase())}</div>`:"",A=i.a4Orientation==="portrait"?"portrait":"landscape";return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${n(o)} \u2014 ${n(g)}</title>
  <style>
    @page { size: A4 ${A}; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #fff; font-size: 11px; line-height: 1.45; font-variant-numeric: tabular-nums; position: relative; }
    .sheet { position: relative; z-index: 1; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px 20px; background: #fff; }
    .wm-bg { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; opacity: 0.038; font-size: 44px; font-weight: 900; letter-spacing: 6px; transform: rotate(-28deg); color: ${d}; text-align: center; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid ${d}; padding-bottom: 12px; margin-bottom: 12px; }
    .brand-wrap { display: flex; gap: 12px; min-width: 0; flex: 1; }
    .brand-row { flex-direction: row; align-items: center; }
    .brand-row.rev { flex-direction: row-reverse; align-items: center; }
    .brand-col { flex-direction: column; }
    .brand-col.align-center { align-items: center; }
    .brand-col.align-left { align-items: flex-start; }
    .brand-col.align-right { align-items: flex-end; }
    .logo-box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 4px; background: #fff; flex-shrink: 0; }
    .crest-box { border: 2px solid ${d}; border-radius: 10px; padding: 7px 11px; font-size: 13px; font-weight: 900; letter-spacing: 1.4px; color: ${d}; background: #f8fafc; flex-shrink: 0; }
    .badge { display: inline-block; background: ${d}; color: #fff; font-size: 8.5px; font-weight: 900; letter-spacing: 0.9px; text-transform: uppercase; padding: 2px 8px; border-radius: 5px; margin-bottom: 4px; }
    .school-name { font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: -0.2px; color: #0f172a; line-height: 1.2; }
    .contact { font-size: 9.5px; color: #64748b; margin-top: 2px; font-weight: 600; }
    .hdr-right { text-align: right; flex-shrink: 0; }
    .ref-chip { display: inline-block; background: #f1f5f9; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 7px; padding: 3px 8px; font-size: 9.5px; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .meta-line { font-size: 9.5px; font-weight: 600; color: #64748b; margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .doc-head-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 12px; }
    .stmt-title { font-size: 14px; font-weight: 900; color: #0f172a; letter-spacing: -0.2px; }
    .stmt-sub { font-size: 10px; font-weight: 600; color: #64748b; margin-top: 2px; }
    .orient-tag { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #64748b; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 2px 8px; flex-shrink: 0; }
    .particulars-card { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; margin-bottom: 12px; background: #fff; }
    .particulars-hdr { padding: 7px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.7px; color: ${d}; }
    .particulars-count { color: #64748b; font-weight: 700; }
    .particulars-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .p-row { padding: 8px 14px; border-bottom: 1px solid #f1f5f9; display: flex; flex-direction: column; gap: 2px; background: #fff; }
    .p-row:nth-child(odd) { border-right: 1px solid #f1f5f9; }
    .lbl-row { display: inline-flex; align-items: center; gap: 4px; }
    .p-lbl { font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; }
    .p-val { font-size: 11px; font-weight: 800; color: #0f172a; word-break: break-word; }
    .p-val.num { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; font-weight: 900; color: ${d}; }
    .amt-highlight { border-radius: 12px; padding: 11px 14px; margin-bottom: 12px; background: linear-gradient(90deg, #ecfdf5 0%, #f0fdfa 55%, #eef2ff 100%); border: 1px solid #d1fae5; }
    .amt-main { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .amt-main-lbl { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.7px; color: #0f172a; }
    .amt-main-val { font-size: 17px; font-weight: 900; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #065f46; }
    .amt-chips { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 4px; }
    .amt-chip { font-size: 9.5px; color: #475569; font-weight: 700; }
    .amt-chip-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 900; color: #0f172a; margin-left: 3px; }
    .amt-chip-val.credit { color: #047857; }
    .amt-chip-val.debit { color: #be123c; }
    .tbl-wrap { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    thead th { background: #f8fafc; color: #334155; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; text-align: left; padding: 8px 10px; border-bottom: 1.5px solid #cbd5e1; border-right: 1px solid #f1f5f9; }
    thead th:last-child { border-right: none; }
    thead th.num, tbody td.num, tfoot td.num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; }
    tbody td { padding: 7px 10px; font-size: 10.5px; color: #0f172a; border-bottom: 1px solid #f1f5f9; border-right: 1px solid #f8fafc; vertical-align: top; }
    tbody td:last-child { border-right: none; }
    tbody tr.alt { background: #fafbfc; }
    tfoot td { background: ${d}; color: #fff; font-weight: 900; font-size: 10.5px; padding: 8px 10px; }
    .empty { text-align: center; padding: 20px; font-weight: 700; color: #64748b; }
    .ver-strip { margin-top: 10px; padding-top: 10px; border-top: 1px dashed #cbd5e1; display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .ver-strip.side { justify-content: space-between; }
    .bar-box { text-align: center; }
    .bar-ref { font-size: 8.5px; font-weight: 700; color: #475569; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 2px; }
    .footer-grid { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .sign-block { text-align: right; }
    .sign-line { border-top: 1.5px solid #0f172a; padding-top: 3px; min-width: 180px; font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
    .foot-note { font-size: 9px; color: #64748b; max-width: 440px; }
  </style>
</head>
<body>
  ${P}
  <div class="sheet">
    ${F}
  </div>
</body>
</html>`}function vt(t,i="80mm"){let e=tt(t.branding,t.tableId,t.canonicalTableId),o=e.branding,r=e.customHeading||t.title,a=i==="58mm"?"58mm":"80mm",p=a,s=String(o.currencySymbol||"PKR").toUpperCase(),c=it(o.logoDataUrl),u=(o.monogramInitials||"SPA").trim().slice(0,4),l=Math.min(80,Math.max(46,Number(o.logoSizePx||44)+14)),g=rt(t.headers,t.rows,s),f=t.totalUnfilteredCount??t.rows.length,d=t.statementRef||`STM-${new Date().toISOString().slice(0,10).replace(/-/g,"")}`,$=new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),S=o.stampLabel&&o.stampLabel!=="NONE"?o.stampLabel:"VERIFIED",h=nt(d,a==="58mm"?26:32,"#000000"),b=t.qrPayload&&t.qrPayload.trim()?t.qrPayload.trim():`STM:${d}|${r}|ROWS:${t.rows.length}|NET:${s} ${Math.round(g.primaryTotal)}`,v=ot(b,a==="58mm"?40:48,"#000000",2,"M"),k=o.logoShape==="circle"?"9999px":"7px",z=o.logoShape==="circle"?"9999px":"8px",E=o.showLogoCrest===!1?"":c?`<div class="logo-frame" style="border-radius:${k};overflow:hidden;"><img src="${c}" alt="Logo" style="width:${l}px;height:${l}px;object-fit:contain;border-radius:${k};display:block;" /></div>`:`<div class="crest" style="border-radius:${z};">${n(u)}</div>`,N=e.showFieldLogos?'<span style="display:inline-block;width:5px;height:5px;border-radius:1px;background:#000;margin-right:4px;vertical-align:middle;"></span>':"",R=t.rows.length===1,U=new Set(g.amountColumns.map(x=>x.colIndex)),V=g.amountColumns,Y=new Set(o.hiddenSections||[]),L=120,q=t.rows.slice(0,L),G=R?t.headers.map((x,C)=>{let y=String(t.rows[0]?.[C]??"").trim();if(!y||y==="-"||y==="\u2014"||U.has(C))return"";let T=`${N}${n(x||`Field ${C+1}`)}`;return y.length>32?`<div class="kv-stack"><div class="lbl">${T}</div><div class="val-stack">${n(y)}</div></div>`:`<div class="kv-row"><span class="lbl">${T}</span><span class="val">${n(y)}</span></div>`}).filter(Boolean).join(""):"",W=R?G||'<div class="empty">No details available.</div>':q.length===0?'<div class="empty">No matching records found.</div>':q.map((x,C)=>{let y=[],T=[];for(let P=0;P<t.headers.length;P++){let A=String(x[P]??"").trim();!A||A==="-"||A==="\u2014"||(U.has(P)?T.push(`${t.headers[P]}: ${A}`):y.push(A))}let X=y[0]||`Entry #${C+1}`,Q=y.slice(1,4).join(" \xB7 "),F=T.length>0?T[T.length-1]:"";return`<div class="item-row">
            <div class="item-top">
              <span class="item-title">${N}${C+1}. ${n(X)}</span>
              ${F?`<span class="item-amt">${n(F.replace(/^[^:]+:\s*/,""))}</span>`:""}
            </div>
            ${Q?`<div class="item-meta">${n(Q)}</div>`:""}
            ${T.length>1?`<div class="item-meta">${n(T.slice(0,-1).join(" | "))}</div>`:""}
          </div>`}).join(""),Z=!R&&t.rows.length>L?`<div class="item-meta" style="text-align:center;margin-top:4px;">+ ${t.rows.length-L} more rows in A4 / PDF export</div>`:"",J=g.amountColumns.map(x=>`
    <div class="kv-row">
      <span class="lbl">${N}${n(x.label)}</span>
      <span class="val">${n(s)} ${j(x.total,s)}</span>
    </div>`).join(""),H=o.showBarcodeVerification!==!1,K=o.showQrVerification!==!1,w=x=>{let C=o.headerAlign||"center",y=`
      ${x?`<div class="copy-tag">${n(x)}</div>`:""}
      ${E?`<div class="hdr-logo-center">${E}</div>`:""}
      <div class="hdr-center" style="text-align:${C};">
        <div class="title">${n(o.schoolName||D.schoolName)}</div>
        ${o.campusTagline?`<div class="tagline">${n(o.campusTagline)}</div>`:""}
      </div>
      <div class="sub-block" style="text-align:${C};">
        ${o.registrationNo?`<div>${n(o.registrationNo)}</div>`:""}
        ${o.address?`<div>${n(o.address)}</div>`:""}
        ${o.phone?`<div style="font-weight:700;color:#000;">Tel: ${n(o.phone)}</div>`:""}
      </div>
      <div class="doc-rule">
        <span class="doc-title">${n(r)}</span>
        <span class="badge-pill">${n(S)}</span>
      </div>`,T=`
      <div class="sec-block" style="border-top:none;">
        <div class="kv-row"><span class="lbl">${R?"Slip Ref":"Statement Ref"}</span><span class="val">${n(d)}</span></div>
        ${R?"":`<div class="kv-row"><span class="lbl">Date Range</span><span class="val">${n((t.criteria.fromDate||"Start")+" \u2192 "+(t.criteria.toDate||"Latest"))}</span></div>`}
        ${!R&&t.criteria.searchQuery?.trim()?`<div class="kv-row"><span class="lbl">Search Filter</span><span class="val">${n(t.criteria.searchQuery.trim())}</span></div>`:""}
        ${R?"":`<div class="kv-row"><span class="lbl">Records</span><span class="val">${t.rows.length}${f>t.rows.length?` / ${f}`:""}</span></div>`}
        <div class="kv-row"><span class="lbl">Date</span><span class="val">${n($)}</span></div>
      </div>`,X=`
      <div class="sec-block">
        <div class="sec-cap">${R?"RECORD PARTICULARS":"ITEMIZED ENTRIES"}</div>
        ${W}
        ${Z}
      </div>`,Q=V.length>0?`
      <div class="sec-block">
        <div class="amt-hdr">
          <span>PARTICULARS</span>
          <span>AMOUNT (${n(s)})</span>
        </div>
        ${J}
        <div class="total-box">
          <div class="total-row">
            <span>${R?"TOTAL AMOUNT":g.hasInflowOutflowSplit?"NET BALANCE":"STATEMENT TOTAL"}</span>
            <span>${n(s)} ${j(g.primaryTotal,s)}</span>
          </div>
        </div>
      </div>`:"",F=H?`<div>${h}<div class="barcode-label">${n(d)}</div></div>`:"",P=K?`<div class="qr-wrap">${v}<div class="qr-cap">SCAN TO VERIFY</div></div>`:"",A=o.verificationOrder==="qr_first"?`<div class="ver-stack">${P}${F}</div>`:o.verificationOrder==="side_by_side"?`<div class="ver-row">${F}${P}</div>`:`<div class="ver-stack">${F}${P}</div>`,m=H||K?`
      <div class="ver-box">
        <div class="ver-cap">VERIFICATION</div>
        ${A}
      </div>`:"",M=`
      ${o.signatoryTitle?`<div class="sign-line">${n(o.signatoryTitle)}</div>`:""}
      <div class="footer">${n(o.footerNote||D.footerNote)}</div>
      <div class="pos-foot">${o.website?`${n(o.website)} \xB7 `:""}${a.toUpperCase()} POS</div>
      ${e.showWatermark?`<div class="wm-foot">VERIFIED OFFICIAL COPY \xB7 ${n((o.schoolName||u).toUpperCase())}</div>`:""}`,B={header:y,meta:T,person:X,amounts:Q,verification:m,footer:M};return(o.sectionOrder||D.sectionOrder).filter(I=>!Y.has(I)).map(I=>B[I]||"").filter(Boolean).join(`
`)},O=o.thermalDualCopy?`${w("CUSTOMER / STUDENT COPY")}
       <div class="cut-line">\u2702 - - - - - - - - - - - - - - - - - - \u2702</div>
       ${w("OFFICE / ACCOUNTS COPY")}`:w();return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${n(r)} (${a})</title>
  <style>
    @page { size: ${p} auto; margin: 2mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; padding: 14px 8px 8px; width: ${p}; max-width: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ${a==="58mm"?"9.5px":"10.5px"}; line-height: 1.4; color: #0f172a; background: #fff; font-variant-numeric: tabular-nums; }
    .copy-tag { display: inline-block; font-size: 8px; font-weight: 900; letter-spacing: 0.7px; padding: 2px 8px; margin-bottom: 6px; border-radius: 5px; background: linear-gradient(90deg, #059669, #0d9488); color: #fff; text-transform: uppercase; }
    .cut-line { text-align: center; font-size: 8px; font-weight: 800; letter-spacing: 0.5px; margin: 12px 0; border-top: 1px dashed #cbd5e1; color: #64748b; padding-top: 6px; }
    .hdr-logo-center { display: flex; align-items: center; justify-content: center; padding-top: 14px; margin-bottom: 12px; }
    .hdr-center { margin-top: 8px; text-align: center; }
    .logo-frame { border: 1px solid #e2e8f0; border-radius: 7px; padding: 3px; background: #fff; flex-shrink: 0; }
    .crest { display: inline-flex; align-items: center; justify-content: center; border: 1px solid #cbd5e1; border-radius: 10px; width: ${a==="58mm"?"48px":"54px"}; height: ${a==="58mm"?"48px":"54px"}; font-size: ${a==="58mm"?"12px":"13px"}; font-weight: 900; letter-spacing: 1px; flex-shrink: 0; background: #f8fafc; color: #0f172a; }
    .title { font-size: ${a==="58mm"?"11.5px":"13px"}; font-weight: 900; text-transform: uppercase; letter-spacing: -0.2px; color: #020617; }
    .tagline { font-size: 8px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-top: 1px; }
    .sub-block { margin-top: 3px; font-size: 8.5px; line-height: 1.35; color: #475569; }
    .doc-rule { margin-top: 8px; border-top: 1px solid #f1f5f9; padding-top: 7px; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .doc-title { font-size: 8.5px; font-weight: 900; letter-spacing: 0.4px; text-transform: uppercase; background: linear-gradient(90deg, #059669, #0d9488); color: #fff; padding: 3px 8px; border-radius: 5px; }
    .badge-pill { background: #eef2ff; color: #4338ca; padding: 2px 7px; font-size: 8px; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; border-radius: 5px; flex-shrink: 0; }
    .sec-block { margin: 8px 0; border-top: 1px solid #f1f5f9; padding-top: 7px; }
    .sec-cap { font-size: 8.5px; font-weight: 900; letter-spacing: 0.7px; text-transform: uppercase; margin-bottom: 5px; color: #94a3b8; }
    .amt-hdr { display: flex; justify-content: space-between; font-size: 8.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.6px; color: #94a3b8; padding-bottom: 4px; margin-bottom: 4px; }
    .kv-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding: 2.5px 0; font-size: ${a==="58mm"?"9px":"10px"}; }
    .kv-row .lbl { font-weight: 700; color: #64748b; flex-shrink: 0; }
    .kv-row .val { font-weight: 800; color: #020617; text-align: right; }
    .kv-stack { margin: 4px 0; padding: 6px 8px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: ${a==="58mm"?"9px":"10px"}; }
    .kv-stack .lbl { font-weight: 700; color: #64748b; font-size: 8px; text-transform: uppercase; margin-bottom: 2px; }
    .kv-stack .val-stack { font-weight: 600; color: #0f172a; line-height: 1.4; word-break: break-word; }
    .item-row { padding: 4px 0; border-bottom: 1px solid #f1f5f9; }
    .item-row:last-child { border-bottom: none; }
    .item-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; font-size: ${a==="58mm"?"9px":"10px"}; }
    .item-title { font-weight: 800; color: #020617; }
    .item-amt { font-weight: 900; white-space: nowrap; color: #4338ca; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .item-meta { font-size: 8.5px; color: #64748b; line-height: 1.3; margin-top: 1px; }
    .total-box { border-radius: 9px; border: 1px solid #d1fae5; background: linear-gradient(90deg, #eef2ff 0%, #ecfdf5 60%, #fff1f2 100%); margin: 8px 0 4px; overflow: hidden; }
    .total-row { display: flex; justify-content: space-between; align-items: center; color: #1e1b4b; padding: 7px 9px; font-size: ${a==="58mm"?"10.5px":"11.5px"}; font-weight: 900; }
    .ver-box { border-top: 1px solid #f1f5f9; padding-top: 7px; margin-top: 7px; text-align: center; }
    .ver-cap { font-size: 8px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px; }
    .barcode-label { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 8.5px; font-weight: 800; color: #475569; margin-top: 2px; }
    .ver-stack { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .ver-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
    .qr-wrap { display: flex; flex-direction: column; align-items: center; }
    .qr-cap { font-size: 7.5px; font-weight: 800; letter-spacing: 0.5px; margin-top: 2px; color: #64748b; }
    .sign-line { margin-top: 18px; border-top: 1px solid #cbd5e1; padding-top: 3px; font-size: 8px; font-weight: 800; color: #475569; text-align: center; text-transform: uppercase; }
    .footer { font-size: 8px; text-align: center; margin-top: 6px; color: #64748b; }
    .pos-foot { font-size: 7.5px; font-weight: 800; letter-spacing: 0.9px; text-align: center; color: #94a3b8; text-transform: uppercase; margin-top: 3px; }
    .wm-foot { font-size: 7px; text-align: center; font-weight: 900; letter-spacing: 0.8px; color: #cbd5e1; margin-top: 4px; }
    .empty { text-align: center; padding: 10px 4px; font-weight: 700; color: #64748b; }
  </style>
</head>
<body>
  ${O}
</body>
</html>`}function $t(t){let i=tt(t.branding,t.tableId,t.canonicalTableId),e=i.branding,o=i.customHeading||t.title,r=String(e.currencySymbol||"PKR").toUpperCase(),a=rt(t.headers,t.rows,r),p=t.totalUnfilteredCount??t.rows.length,s=t.statementRef||`STM-${new Date().toISOString().slice(0,10).replace(/-/g,"")}`,c=t.criteria.fromDate||t.criteria.toDate?`${t.criteria.fromDate||"Beginning"} to ${t.criteria.toDate||"Today"}`:"All Dates",u=t.rows.length===1,l=[`*${(e.schoolName||D.schoolName).toUpperCase()}*`,`\u{1F4C4} *${o}*`,u?`Slip Ref: ${s}`:`Ref: ${s} | Period: ${c}`,...!u&&t.criteria.searchQuery?.trim()?[`Search Filter: "${t.criteria.searchQuery.trim()}"`]:[],...u?[]:[`Records Matched: ${t.rows.length}${p>t.rows.length?` of ${p}`:""}`],"--------------------------------"],g=35,f=t.rows.slice(0,g);if(f.length===0)l.push("_No records matched the selected filter._");else if(u){let d=f[0];t.headers.forEach(($,S)=>{let h=String(d[S]??"").trim();!h||h==="-"||h==="\u2014"||l.push(`\u2022 *${$||`Field ${S+1}`}:* ${h}`)})}else f.forEach((d,$)=>{let S=d.map((h,b)=>{let v=String(h??"").trim();return!v||v==="-"||v==="\u2014"?"":`${t.headers[b]||`F${b+1}`}: ${v}`}).filter(Boolean).slice(0,5).join(" | ");l.push(`${$+1}. ${S}`)}),t.rows.length>g&&l.push(`... +${t.rows.length-g} more records (see attached PDF/Print).`);if(a.amountColumns.length>0){l.push("--------------------------------"),l.push("*AMOUNT SUMMARY*");for(let d of a.amountColumns)l.push(`\u2022 ${d.label}: *${r} ${j(d.total,r)}*`);a.hasInflowOutflowSplit&&l.push(`\u2022 *Net Balance: ${r} ${j(a.netBalance,r)}*`)}return l.push("--------------------------------"),l.push(`${e.address||""}${e.phone?` \xB7 Tel: ${e.phone}`:""}`),l.filter(d=>d.trim()!=="").join(`
`)}function wt(t){let i=tt(t.branding,t.tableId,t.canonicalTableId),e=i.branding,o=i.customHeading||t.title,r=String(e.currencySymbol||"PKR").toUpperCase(),a=it(e.logoDataUrl),p=(e.monogramInitials||"SPA").trim().slice(0,4),s=Math.min(56,Math.max(28,Number(e.logoSizePx||40))),c=rt(t.headers,t.rows,r),u=t.statementRef||`CRD-${new Date().toISOString().slice(0,10).replace(/-/g,"")}`,l=new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),g=e.stampLabel&&e.stampLabel!=="NONE"?e.stampLabel:"VERIFIED",f=/^#[0-9a-fA-F]{6}$/.test(e.headerAccentColor||"")?e.headerAccentColor:"#0f172a",d=t.rows[0]||[],$=t.qrPayload&&t.qrPayload.trim()?t.qrPayload.trim():`CARD:${u}|${o}|NET:${r} ${Math.round(c.primaryTotal)}`,S=ot($,88,f,2,"M"),h=nt(u,28,"#0f172a"),b=e.logoShape==="circle"?"9999px":"10px",v=e.showLogoCrest===!1?"":a?`<div class="logo-box" style="border-radius:${b};overflow:hidden;"><img src="${a}" alt="School Logo" style="width:${s}px;height:${s}px;object-fit:contain;border-radius:${b};display:block;" /></div>`:`<div class="crest-box" style="border-radius:${b};">${n(p)}</div>`,k=i.showFieldLogos?st(e,a,p,f):"",z=t.headers.map((w,O)=>{let x=String(d[O]??"").trim()||"\u2014";return`<div class="f-box">
      <div class="f-lbl">${k?`<span class="lbl-row">${k}<span>${n(w||`Field ${O+1}`)}</span></span>`:n(w||`Field ${O+1}`)}</div>
      <div class="f-val">${n(x)}</div>
    </div>`}).join(""),E=e.logoPlacement==="right"?"brand rev":e.logoPlacement==="top"?"brand col":"brand",N=new Set(e.hiddenSections||[]),R=e.showQrVerification!==!1,U=e.showBarcodeVerification!==!1,V=`
    <div class="card-top">
      <div class="${E}">
        ${v}
        <div style="text-align:${e.headerAlign||"left"};">
          <div class="s-name">${n(e.schoolName||D.schoolName)}</div>
          ${e.phone?`<div class="s-tag">Tel: ${n(e.phone)}</div>`:""}
        </div>
      </div>
      <div class="badge">${n(g)} PASS</div>
    </div>`,Y=`
    <div class="hero">
      <div>
        <div class="doc-title">${n(o)}</div>
        <div class="doc-sub">Ref: ${n(u)} \xB7 ${n(l)}</div>
        ${t.roleLabel?`<div class="doc-sub">${n(t.roleLabel)}</div>`:""}
      </div>
      ${R?`<div class="qr-panel">${S}<div class="qr-cap">SCAN TO VERIFY</div></div>`:""}
    </div>`,L=t.rows.length>0?`<div class="grid">${z}</div>`:`<div class="doc-sub">Records Included: ${t.rows.length}</div>`,q=c.amountColumns.length>0?`<div class="amt-highlight">
        <div class="amt-row">
          <span class="amt-lbl">Verified Total</span>
          <span class="amt-val">${n(r)} ${j(c.primaryTotal,r)}</span>
        </div>
      </div>`:"",G=U?`<div class="ver-row">${h}<div class="doc-sub" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${n(u)}</div></div>`:"",W=`
    <div class="card-foot">
      <div class="foot-note">${n(e.footerNote||D.footerNote)}</div>
      <div class="sign">${n(e.signatoryTitle||"Principal & Accounts Directorate")}</div>
    </div>`,Z=["meta","person","amounts","verification","footer"],J=(e.sectionOrder||D.sectionOrder).filter(w=>!N.has(w)),H={meta:Y,person:L,amounts:q,verification:G,footer:W},K=J.filter(w=>w!=="header"&&Z.includes(w)).map(w=>H[w]).filter(Boolean).join(`
`);return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${n(o)} \u2014 QR Card (${n(u)})</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #fff; font-variant-numeric: tabular-nums; }
    .card { max-width: 640px; margin: 0 auto; border: 1px solid #e2e8f0; border-top: 4px solid ${f}; border-radius: 16px; overflow: hidden; position: relative; background: #fff; }
    .wm-bg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: 0.035; font-size: 36px; font-weight: 900; letter-spacing: 5px; transform: rotate(-25deg); color: ${f}; }
    .card-top { background: #f8fafc; border-bottom: 1px solid #e2e8f0; color: #0f172a; padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; gap: 14px; position: relative; z-index: 1; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand.rev { flex-direction: row-reverse; }
    .brand.col { flex-direction: column; align-items: flex-start; }
    .logo-box { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 4px; flex-shrink: 0; }
    .crest-box { background: ${f}; color: #fff; border-radius: 10px; padding: 7px 11px; font-weight: 900; font-size: 13px; letter-spacing: 1.4px; flex-shrink: 0; }
    .s-name { font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: -0.2px; color: #0f172a; }
    .s-tag { font-size: 9.5px; color: #64748b; font-weight: 700; margin-top: 2px; }
    .badge { background: ${f}; color: #fff; padding: 4px 10px; border-radius: 7px; font-size: 9px; font-weight: 900; letter-spacing: 0.9px; text-transform: uppercase; white-space: nowrap; }
    .card-body { padding: 16px 18px; position: relative; z-index: 1; }
    .hero { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9; margin-bottom: 12px; }
    .doc-title { font-size: 14.5px; font-weight: 900; color: #0f172a; }
    .doc-sub { font-size: 10.5px; color: #64748b; margin-top: 3px; font-weight: 600; }
    .qr-panel { text-align: center; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px; background: #f8fafc; flex-shrink: 0; }
    .qr-cap { font-size: 7.5px; font-weight: 900; letter-spacing: 0.7px; text-transform: uppercase; color: #475569; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #fff; }
    .lbl-row { display: inline-flex; align-items: center; gap: 4px; }
    .f-box { padding: 8px 12px; border-bottom: 1px solid #f1f5f9; display: flex; flex-direction: column; gap: 2px; background: #fff; }
    .f-box:nth-child(odd) { border-right: 1px solid #f1f5f9; }
    .f-lbl { font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; }
    .f-val { font-size: 10.5px; font-weight: 800; color: #0f172a; word-break: break-word; }
    .amt-highlight { margin-top: 12px; border-radius: 12px; padding: 10px 14px; background: linear-gradient(90deg, #ecfdf5 0%, #f0fdfa 55%, #eef2ff 100%); border: 1px solid #d1fae5; }
    .amt-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .amt-lbl { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.7px; color: #0f172a; }
    .amt-val { font-size: 15px; font-weight: 900; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #065f46; }
    .ver-row { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #cbd5e1; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .card-foot { margin-top: 12px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    .foot-note { font-size: 9px; color: #64748b; }
    .sign { border-top: 1.5px solid #0f172a; padding-top: 4px; min-width: 170px; text-align: right; font-size: 9.5px; font-weight: 800; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="card">
    ${i.showWatermark?`<div class="wm-bg">${n((e.schoolName||p).toUpperCase())}</div>`:""}
    ${N.has("header")?"":V}
    <div class="card-body">
      ${K}
    </div>
  </div>
</body>
</html>`}export{xt as a,dt as b,j as c,rt as d,ht as e,vt as f,$t as g,wt as h};
