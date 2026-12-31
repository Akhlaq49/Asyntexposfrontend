import { REPORT_LOGOS, REPORT_FOOTER } from '../components/common/LetterheadLogos';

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
 * left logo | heading + subheading | right logo, then the given body HTML.
 * `bodyHtml` must already be escaped (use `esc` for any user data).
 * Pass `target` (from openPrintWindow) when the window was opened before the data loaded.
 */
/** The company's round stamp, printed on the "Authorised signature" line of documents sent to customers / suppliers */
const COMPANY_STAMP = '/assets/img/company-stamp.png';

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
    .lh{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:16px}
    .lh img{height:120px;width:174px;object-fit:contain}
    .lh img.r-logo{height:auto;width:140px}
    .page{width:100%;border:none}.page>tbody>tr>td,.page>tfoot>tr>td{border:none;padding:0}
    .ft-space{height:110px}
    /* totals (subtotal / grand total) print once, after the last item, not again at the bottom of every page the item table spans;
       only the outer .page footer (the space kept for the green band) repeats on each page */
    .page td tfoot{display:table-row-group}
    .page td tfoot tr{break-inside:avoid;page-break-inside:avoid}
    /* company stamp: on the signature line (moved there by the script below); bottom-left only if the document has no signature line */
    .stamp-sign{position:absolute;left:50%;bottom:calc(100% - 26px);transform:translateX(-50%) rotate(-8deg);width:92px;height:92px;opacity:.9;pointer-events:none}
    .stamp-corner{position:fixed;left:26px;bottom:98px;width:92px;height:92px;opacity:.9;pointer-events:none}
    /* the stamp rises ~66px above the signature line: keep that room as padding (not margin) so stamp + lines are one
       unbreakable block, printed whole either before the footer or at the top of the next page, never split by a page break */
    .has-stamp .sign{margin-top:12px;padding-top:74px}
    .sign,.sign div{break-inside:avoid;page-break-inside:avoid}
    .stamp-sign{break-inside:avoid}
    .ft{position:fixed;left:0;right:0;bottom:20px;height:50px;background:${REPORT_FOOTER.color};color:#fff;display:flex;align-items:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .ft .badge{width:88px;height:88px;margin-left:56px;flex:none}
    .ft .addr{display:flex;align-items:center;gap:8px;margin-left:24px;font-size:15px;line-height:1.2}
    .ft .addr img{width:22px;height:22px}
    /* number and email: same size, icons in one column, text starting at the same point */
    .ft .contact{margin-left:auto;margin-right:56px;display:grid;grid-template-columns:22px auto;column-gap:8px;row-gap:3px;align-items:center;font-size:15px;line-height:1.15}
    .ft .wa,.ft .mail{display:contents}
    .ft .contact img,.ft .contact svg{width:20px;height:20px;justify-self:center}
    .ft .mail svg{height:15px}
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
      <img src="${origin}${REPORT_LOGOS.left}" alt="">
      <div class="t"><h1>${esc(heading)}</h1>${subheading ? `<div>${esc(subheading)}</div>` : ''}</div>
      <img class="r-logo" src="${origin}${REPORT_LOGOS.right}" alt="">
    </div>
    <table class="page"><tbody><tr><td>${bodyHtml}</td></tr></tbody><tfoot><tr><td><div class="ft-space"></div></td></tr></tfoot></table>
    ${options?.stamp ? `<img id="co-stamp" class="stamp-corner" src="${origin}${COMPANY_STAMP}" alt="">` : ''}
    <div class="ft">
      <img class="badge" src="${origin}${REPORT_FOOTER.badge}" alt="">
      <div class="addr"><img src="${origin}${REPORT_FOOTER.pinIcon}" alt=""><div>${REPORT_FOOTER.addressLines.map(esc).join('<br>')}</div></div>
      <div class="contact">
        <div class="wa"><img src="${origin}${REPORT_FOOTER.whatsappIcon}" alt="">${esc(REPORT_FOOTER.whatsapp)}</div>
        <div class="mail"><svg viewBox="0 0 22 16" fill="none" stroke="#fff" stroke-width="1.8"><rect x="1" y="1" width="20" height="14" rx="1.5"/><path d="M1.5 1.8L11 9l9.5-7.2"/></svg>${esc(REPORT_FOOTER.email)}</div>
      </div>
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
