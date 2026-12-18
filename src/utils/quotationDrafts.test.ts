import { describe, expect, it } from 'vitest';
import { mergeDrafts, DraftDetail, QuotationPayload, QuotationPayloadItem } from './quotationDrafts';

const line = (productId: number, productName: string, quantity: number, purchasePrice: number, extra: Partial<QuotationPayloadItem> = {}): QuotationPayloadItem => ({
  productId, productName, quantity, purchasePrice, discount: 0, taxPercent: 0, taxAmount: 0, unitCost: purchasePrice, totalCost: purchasePrice * quantity, ...extra,
});
const draft = (id: number, name: string, q: Partial<QuotationPayload>): DraftDetail => ({
  id, name, customerId: q.customerId ?? null, customerName: q.customerName ?? '', grandTotal: 0, itemCount: q.items?.length ?? 0,
  status: 'Open', mergedInto: null, mergedIntoQuotationId: null, mergedAt: null, createdByName: null, createdAt: '', updatedAt: '',
  quotation: {
    reference: '', customerId: null, customerName: '', customerImage: null, productId: null, productName: '', productImage: null,
    orderTax: 0, discount: 0, shipping: 0, installationCharges: 0, taxes: [], grandTotal: 0, status: 'Pending', description: null,
    quotationDate: '2026-12-16', items: [], ...q,
  },
});

describe('merging draft quotations', () => {
  const ground = draft(1, 'Ahmad house ground floor', {
    customerId: 7, customerName: 'Ahmad', installationCharges: 50000, discount: 1000,
    description: 'Premium solution, ground floor',
    items: [line(10, 'Smart switch', 6, 12000), line(11, 'Curtain motor', 2, 33292), line(0, 'Matter gateway', 1, 117000)],
  });
  const first = draft(2, 'Ahmad house first floor', {
    customerId: 7, customerName: 'Ahmad', installationCharges: 30000, shipping: 2000,
    items: [line(10, 'Smart switch', 4, 12000), line(12, 'IR blaster', 3, 11985), line(0, 'matter gateway', 2, 0)],
  });

  it('adds up the quantities of the same product and keeps one line per product', () => {
    const { quotation } = mergeDrafts([ground, first]);
    const byName = Object.fromEntries(quotation.items.map((i) => [i.productName, i]));
    expect(quotation.items).toHaveLength(4);
    expect(byName['Smart switch'].quantity).toBe(10);
    expect(byName['Smart switch'].totalCost).toBe(120000);
    expect(byName['Curtain motor'].quantity).toBe(2);
    expect(byName['IR blaster'].quantity).toBe(3);
  });

  it('combines typed-in lines (no inventory product) by name, keeping the price that was entered', () => {
    const gateway = mergeDrafts([ground, first]).quotation.items.find((i) => i.productId === 0)!;
    expect(gateway.quantity).toBe(3);
    expect(gateway.purchasePrice).toBe(117000);
    expect(gateway.totalCost).toBe(351000);
  });

  it('adds up discount, shipping and installation; has no number and keeps the customer', () => {
    const { quotation, notes } = mergeDrafts([ground, first]);
    expect(quotation.installationCharges).toBe(80000);
    expect(quotation.discount).toBe(1000);
    expect(quotation.shipping).toBe(2000);
    expect(quotation.reference).toBe('');
    expect(quotation.customerId).toBe(7);
    expect(quotation.description).toContain('Merged from: Ahmad house ground floor; Ahmad house first floor');
    expect(notes).toEqual([]);
  });

  it('reports a product priced differently on two drafts and different customers', () => {
    const other = draft(3, 'Bilal house', { customerId: 9, customerName: 'Bilal', items: [line(10, 'Smart switch', 1, 13000)] });
    const { quotation, notes } = mergeDrafts([ground, other]);
    expect(quotation.items.find((i) => i.productId === 10)!.purchasePrice).toBe(12000);
    expect(notes.some((n) => n.includes('Smart switch') && n.includes('different unit price'))).toBe(true);
    expect(notes.some((n) => n.includes('different customers'))).toBe(true);
  });

  it('applies each tax once', () => {
    const gst = { taxTypeId: 1, taxName: 'GST', percent: 18, amount: 100 };
    const { quotation } = mergeDrafts([draft(1, 'a', { taxes: [gst], items: [line(1, 'x', 1, 10)] }), draft(2, 'b', { taxes: [{ ...gst, amount: 50 }], items: [line(1, 'x', 1, 10)] })]);
    expect(quotation.taxes).toHaveLength(1);
  });
});
