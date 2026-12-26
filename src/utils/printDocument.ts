import { REPORT_FOOTER } from '../components/common/LetterheadLogos';
import { BRAND } from '../config/brand';

/** Escape text for safe use inside generated print HTML */
export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export const printMoney = (n: number) =>
  `Rs ${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Open the print window straight away (inside the click) when the content still has to be loaded */
export function openPrintWindow(): Window | null {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (w) w.document.write('<p style="font-family:sans-serif;padding:24px">Preparing document...</p>');
  return w;
}

/**
 * Writes a document on the company letterhead into a print window and prints it:
 * shop name | heading + subheading, then the given body HTML, with the address band at the bottom of each page.
 * `bodyHtml` must already be escaped (use `esc` for any user data).
 * Pass `target` (from openPrintWindow) when the window was opened before the data loaded.
 */
/** The shop's round stamp (drawn, no image), printed on the "Authorised signature" line of documents sent to customers / suppliers */
const stampHtml = () =>
  `<span id="co-stamp" class="stamp-corner"><span class="stamp-in"><b>${esc(BRAND.name)}</b><i>${esc(BRAND.city)}</i></span></span>`;

export function printDocument(title: string, heading: string, subheading: string, bodyHtml: string, target?: Window | null,
  options?: { /** print the company stamp on the authorised signature (else the company's signature line) */ stamp?: boolean }) {
  const w = target ?? window.open('', '_blank', 'width=900,height=1000');
  if (!w) {
    alert('Please allow pop-ups for this site to print.');
    return;
  }
  const origin = window.location.origin;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    *{box-sizing:border-box}
    body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#222;margin:24px;font-size:13px}
    .lh{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:16px}
    .lh .brand{font-size:26px;font-weight:800;letter-spacing:.5px;color:${BRAND.color};line-height:1.1}
    .lh .brand small{display:block;font-size:13px;font-weight:400;letter-spacing:0;color:#555;margin-top:2px}
    .page{width:100%;border:none}.page>tbody>tr>td,.page>tfoot>tr>td{border:none;padding:0}
    .ft-space{height:110px}
    /* company stamp: on the signature line (moved there by the script below); bottom-left only if the document has no signature line */
    .stamp-sign,.stamp-corner{width:104px;height:104px;border:3px double ${BRAND.color};border-radius:50%;color:${BRAND.color};display:flex;align-items:center;justify-content:center;opacity:.9;pointer-events:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .stamp-sign{position:absolute;left:50%;bottom:calc(100% - 26px);transform:translateX(-50%) rotate(-8deg)}
    .stamp-corner{position:fixed;left:26px;bottom:98px}
    .stamp-in{display:block;text-align:center;line-height:1.15}.stamp-in b{display:block;font-size:10px;letter-spacing:0}.stamp-in i{display:block;font-style:normal;font-size:9px;text-transform:uppercase;letter-spacing:1px}
    .has-stamp .sign{margin-top:84px}
    .ft{position:fixed;left:0;right:0;bottom:20px;height:50px;background:${REPORT_FOOTER.color};color:#fff;display:flex;align-items:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .ft .addr{display:flex;align-items:center;gap:8px;margin-left:56px;font-size:15px;line-height:1.2}
    .ft .addr img,.ft .wa img{width:22px;height:22px}
    .ft .wa{margin-left:auto;margin-right:56px;display:flex;align-items:center;gap:8px;font-size:20px}
    .lh .t{text-align:center}.lh .t h1{font-size:24px;letter-spacing:1px;margin:0}.lh .t div{font-size:15px;margin-top:4px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:6px 8px;vertical-align:top}
    th{background:#f2f2f2;text-align:left}.r{text-align:right}.c{text-align:center}
    .info td,.info th{border:none;padding:3px 0}.info th{background:none;width:120px;color:#555}
    .total th,.total td{font-size:17px}
    .sign{display:flex;justify-content:space-between;margin-top:60px;break-inside:avoid;page-break-inside:avoid}
    .sign div{border-top:1px solid #333;width:220px;text-align:center;padding-top:4px}
    @media print{body{margin:10mm}}
  </style></head><body${options?.stamp ? ' class="has-stamp"' : ''}>
    <div class="lh">
      <div class="brand">${esc(BRAND.name)}<small>${esc(BRAND.city)}</small></div>
      <div class="t"><h1>${esc(heading)}</h1>${subheading ? `<div>${esc(subheading)}</div>` : ''}</div>
      <div></div>
    </div>
    <table class="page"><tbody><tr><td>${bodyHtml}</td></tr></tbody><tfoot><tr><td><div class="ft-space"></div></td></tr></tfoot></table>
    ${options?.stamp ? stampHtml() : ''}
    <div class="ft">
      <div class="addr"><img src="${origin}${REPORT_FOOTER.pinIcon}" alt=""><div>${REPORT_FOOTER.addressLines.map(esc).join('<br>')}</div></div>
      <div class="wa"><img src="${origin}${REPORT_FOOTER.whatsappIcon}" alt="">${esc(REPORT_FOOTER.whatsapp)}</div>
    </div>
    <script>
      // put the stamp on "Authorised signature"; else on the first signature line (the company's: Received by / Returned by)
      (function(){
        var s=document.getElementById('co-stamp'); if(!s) return;
        var t=null, all=document.querySelectorAll('div');
        for(var i=0;i<all.length;i++){ var d=all[i]; if(!d.children.length && /^authori[sz]ed signature$/i.test((d.textContent||'').trim())){ t=d; break; } }
        if(!t) t=document.querySelector('.sign > div');
        if(!t) return;
        t.style.position='relative'; t.appendChild(s); s.className='stamp-sign';
      })();
      window.onload=function(){setTimeout(function(){window.print();},100);}
    <\/script>
  </body></html>`);
  w.document.close();
}
