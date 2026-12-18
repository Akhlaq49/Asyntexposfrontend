import api from '../services/api';
import type { AppliedTax } from '../components/common/TaxSelector';

/**
 * Draft quotations (Sales > Quotations > Draft Quotations).
 * A new quotation is submitted either as FINAL (a normal quotation, numbered QT-0001, QT-0002 ... straight away)
 * or as a named DRAFT with no number, e.g. one floor of a house read in Drawing to Solution. The drafts of the
 * same house are later selected and merged into one final quotation, which then gets the next number.
 * Backend: Controllers/SALE/QuotationDraftsController.cs (table SALE_QDRF).
 */

/** the quotation form as it is posted to api/quotations (and kept as the draft) */
export interface QuotationPayload {
  termsContent?: string | null;
  reference: string;
  customerId: number | null; customerName: string; customerImage: string | null;
  productId: number | null; productName: string; productImage: string | null;
  orderTax: number; discount: number; shipping: number; installationCharges: number;
  taxes: AppliedTax[];
  grandTotal: number; status: string; description: string | null; quotationDate: string;
  items: QuotationPayloadItem[];
}
export interface QuotationPayloadItem {
  productId: number; productName: string; quantity: number;
  purchasePrice: number; discount: number; taxPercent: number; taxAmount: number; unitCost: number; totalCost: number;
}

export interface DraftSummary {
  id: number; name: string; customerId: number | null; customerName: string; grandTotal: number; itemCount: number;
  status: 'Open' | 'Merged'; mergedInto: string | null; mergedIntoQuotationId: number | null; mergedAt: string | null;
  createdByName: string | null; createdAt: string; updatedAt: string;
}
export interface DraftDetail extends DraftSummary { quotation: QuotationPayload }

export const draftService = {
  list: (all = false) => api.get<DraftSummary[]>('/quotation-drafts', { params: all ? { all: true } : {} }).then((r) => r.data),
  get: (id: number) => api.get<DraftDetail>(`/quotation-drafts/${id}`).then((r) => r.data),
  /** sourceDraftIds: drafts combined into this one (they are marked merged) */
  create: (name: string, quotation: QuotationPayload, sourceDraftIds?: number[]) =>
    api.post<DraftSummary>('/quotation-drafts', { name, quotation, sourceDraftIds }).then((r) => r.data),
  update: (id: number, name: string, quotation: QuotationPayload, sourceDraftIds?: number[]) =>
    api.put<DraftSummary>(`/quotation-drafts/${id}`, { name, quotation, sourceDraftIds }).then((r) => r.data),
  remove: (id: number) => api.delete(`/quotation-drafts/${id}`),
  /** one final quotation (next number) from these drafts; they are marked merged into it */
  finalize: (draftIds: number[], quotation: QuotationPayload) =>
    api.post<{ id: number; reference: string; merged: string[] }>('/quotation-drafts/finalize', { draftIds, quotation }).then((r) => r.data),
};

const round2 = (n: number) => Math.round(n * 100) / 100;
/** a line's tax, unit cost and total from its price, discount and tax % (as on the quotation form) */
const recalc = (i: QuotationPayloadItem): QuotationPayloadItem => {
  const taxAmount = (i.purchasePrice * i.taxPercent) / 100;
  const unitCost = i.purchasePrice - i.discount + taxAmount;
  return { ...i, taxAmount: round2(taxAmount), unitCost: round2(unitCost), totalCost: round2(unitCost * i.quantity) };
};

export interface MergeResult {
  quotation: QuotationPayload;
  /** things the user should check before submitting (different customers, a product priced differently ...) */
  notes: string[];
}

/**
 * The drafts combined into one quotation:
 * - the same inventory product on several drafts becomes one line with the quantities added up
 *   (its price, discount and tax are the first draft's; a different price on another draft is reported);
 * - a line with no inventory product (typed in) is combined with lines of the same name;
 * - overall discount, shipping and installation charges are added up; the taxes of all drafts are applied once;
 * - customer: the first draft's that has one (different customers are reported);
 * - terms: the first draft's own terms, if any, else the standard terms.
 * The quotation has no reference: it gets the next number when it is submitted as final.
 */
export function mergeDrafts(drafts: DraftDetail[]): MergeResult {
  const notes: string[] = [];
  const lines: QuotationPayloadItem[] = [];
  const keyOf = (i: QuotationPayloadItem) => (i.productId ? `p${i.productId}` : `n${i.productName.trim().toLowerCase()}`);
  const index = new Map<string, number>();
  const priced = new Set<string>();

  for (const d of drafts) {
    for (const raw of d.quotation.items || []) {
      const item = { ...raw, quantity: Number(raw.quantity) || 0 };
      const k = keyOf(item);
      const at = index.get(k);
      if (at === undefined) { index.set(k, lines.length); lines.push(item); continue; }
      const line = lines[at];
      // a line with no price yet (typed-in, price not entered) is not a different price
      if (item.purchasePrice > 0 && line.purchasePrice > 0 && item.purchasePrice !== line.purchasePrice && !priced.has(k)) {
        priced.add(k);
        notes.push(`${line.productName} has a different unit price on "${d.name}" - the first draft's price is used; check it before submitting.`);
      }
      // a typed-in line with no price yet takes the price from another draft
      lines[at] = { ...line, quantity: line.quantity + item.quantity, purchasePrice: line.purchasePrice || item.purchasePrice };
    }
  }

  const sum = (f: (q: QuotationPayload) => number) => drafts.reduce((s, d) => s + (Number(f(d.quotation)) || 0), 0);
  const withCustomer = drafts.filter((d) => d.quotation.customerId || d.quotation.customerName?.trim());
  const customer = withCustomer[0]?.quotation;
  const names = new Set(withCustomer.map((d) => (d.quotation.customerName || '').trim().toLowerCase()));
  if (names.size > 1) notes.push(`The drafts are for different customers (${[...new Set(withCustomer.map((d) => d.quotation.customerName))].join(', ')}) - ${customer?.customerName} is used; change it if needed.`);

  const taxes: AppliedTax[] = [];
  for (const d of drafts) for (const t of d.quotation.taxes || []) {
    if (!taxes.some((x) => x.taxName === t.taxName && x.percent === t.percent)) taxes.push(t);
  }
  const terms = drafts.map((d) => d.quotation.termsContent).find((t) => t && t.trim());
  if (terms && drafts.filter((d) => d.quotation.termsContent?.trim()).length > 1) notes.push(`More than one draft has its own terms - "${drafts.find((d) => d.quotation.termsContent?.trim())!.name}"'s are used.`);

  const descriptions = drafts.map((d) => (d.quotation.description || '').trim()).filter(Boolean);
  const description = [`Merged from: ${drafts.map((d) => d.name).join('; ')}`, ...descriptions].join('\n');
  const first = lines.find((l) => l.productId);
  const items = lines.map(recalc);

  return {
    notes,
    quotation: {
      termsContent: terms ?? null,
      reference: '',
      customerId: customer?.customerId ?? null, customerName: customer?.customerName || '', customerImage: customer?.customerImage ?? null,
      productId: first?.productId ?? null, productName: first?.productName || '', productImage: null,
      orderTax: 0, discount: sum((q) => q.discount), shipping: sum((q) => q.shipping), installationCharges: sum((q) => q.installationCharges),
      taxes,
      grandTotal: 0,   // worked out on the form
      status: 'Pending',
      description: description.length > 1000 ? description.slice(0, 997) + '...' : description,
      quotationDate: new Date().toISOString().slice(0, 10),
      items,
    },
  };
}
