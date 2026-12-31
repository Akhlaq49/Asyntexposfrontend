import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getParties, type Party } from '../../services/PRTY/partyService';
import QuickAddSupplierModal from '../../components/PRTY/QuickAddSupplierModal';
import ProfitLine from '../../components/INVT/ProfitLine';
import { profitOf } from '../../utils/profit';
import { PAYMENT_METHODS, apiError } from '../../services/PRCH/purchasePaymentService';
import { getProducts, type ProductResponse } from '../../services/INVT/productService';
import AddProduct from './AddProduct';
import { receiveAccessoryStock, type AccessoryStockReceipt } from '../../services/INVT/accessoryStockService';
import { showError } from '../../utils/alertUtils';

/** One product on the list, before it is saved */
interface Line {
  productId: number;
  productName: string;
  sku: string;
  inStock: number;
  quantity: string;
  unitCost: string;
  salePrice: string;
}

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (s: string) => (s.trim() === '' ? 0 : Number(s) || 0);
const today = () => new Date().toISOString().split('T')[0];

/**
 * Purchases > Accessories Stock In: items counted by quantity (chargers, covers, cables, handsfree...).
 * Saves a purchase from the supplier and adds the quantities to stock. Phones go through Mobile Stock In.
 */
const AccessoryStockIn: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  /** popup to add a supplier without leaving this page */
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [supplierId, setSupplierId] = useState('');
  const [supplierRef, setSupplierRef] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState('Cash');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  // Create Product popup: the product made is added to the list
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<AccessoryStockReceipt | null>(null);

  const loadProducts = () => {
    setLoadingProducts(true);
    getProducts()
      .then((p) => setProducts(p.filter((x) => !x.isMobileDevice)))
      .catch(() => setProducts([]))
      .finally(() => setLoadingProducts(false));
  };

  useEffect(() => {
    getParties('Supplier').then(setSuppliers).catch(() => setSuppliers([]));
    loadProducts();
  }, []);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) =>
        [p.productName, p.sku, p.itemBarcode, p.brand, p.category].some((v) => (v || '').toLowerCase().includes(q)))
      .slice(0, 8);
  }, [search, products]);

  const add = (p: ProductResponse) => {
    const id = Number(p.id);
    setLines((prev) => {
      const found = prev.find((l) => l.productId === id);
      if (found) return prev.map((l) => (l.productId === id ? { ...l, quantity: String(num(l.quantity) + 1) } : l));
      return [...prev, {
        productId: id,
        productName: p.productName,
        sku: p.sku || '',
        inStock: p.quantity ?? 0,
        quantity: '1',
        // the last real cost is filled in; a product never bought before starts empty so the cost is typed in
        unitCost: p.purchasePriceSet && p.purchasePrice ? String(p.purchasePrice) : '',
        salePrice: p.price ? String(p.price) : '',
      }];
    });
    setSearch('');
  };

  /** Enter in the search box: a scanned barcode / SKU adds its product straight away */
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    const exact = products.find((p) => (p.itemBarcode || '').toLowerCase() === q || (p.sku || '').toLowerCase() === q);
    if (exact) add(exact);
    else if (matches.length === 1) add(matches[0]);
  };

  const update = (productId: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
  const remove = (productId: number) => setLines((prev) => prev.filter((l) => l.productId !== productId));

  const total = useMemo(() => lines.reduce((s, l) => s + num(l.quantity) * num(l.unitCost), 0), [lines]);
  // the profit on the lines that have both prices, for their quantity
  const profit = useMemo(() => lines.reduce((s, l) => s + (profitOf(l.unitCost, l.salePrice, num(l.quantity))?.total ?? 0), 0), [lines]);
  const pieces = useMemo(() => lines.reduce((s, l) => s + num(l.quantity), 0), [lines]);
  const supplier = suppliers.find((s) => String(s.id) === supplierId);

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!supplier) p.push('Choose the supplier.');
    if (lines.length === 0) p.push('Add at least one product.');
    lines.forEach((l) => {
      const q = num(l.quantity);
      if (!Number.isInteger(q) || q < 1) p.push(`${l.productName}: enter the quantity (a whole number).`);
      if (l.unitCost.trim() === '' || !(num(l.unitCost) > 0)) p.push(`${l.productName}: enter the purchase price (cost per piece).`);
      if (l.salePrice.trim() === '' || !(num(l.salePrice) > 0)) p.push(`${l.productName}: enter the sale price.`);
    });
    if (num(paid) < 0) p.push("Paid can't be negative.");
    if (num(paid) > total + 0.001) p.push('Paid is more than the total.');
    return p;
  }, [lines, supplier, paid, total]);

  const save = async () => {
    if (problems.length) {
      showError(problems.join('\n'));
      return;
    }
    setSaving(true);
    try {
      const result = await receiveAccessoryStock({
        supplierId: supplier!.id,
        supplierName: supplier!.fullName,
        supplierRef: supplierRef || undefined,
        date: date ? new Date(`${date}T12:00:00`).toISOString() : undefined,
        paid: Math.max(0, num(paid)),
        paymentMethod: method,
        notes: notes || undefined,
        lines: lines.map((l) => ({
          productId: l.productId,
          quantity: num(l.quantity),
          unitCost: num(l.unitCost),
          salePrice: num(l.salePrice),
        })),
      });
      setReceipt(result);
      setLines([]);
      setPaid('');
      setNotes('');
      setSupplierRef('');
      loadProducts();
    } catch (err) {
      showError(apiError(err, 'The items could not be received.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">Accessories Stock In</h4>
            <h6>Receive chargers, covers, cables and other items by quantity: saves the purchase and adds the stock</h6>
          </div>
        </div>
        <div className="page-btn d-flex gap-2">
          <button type="button" className="btn btn-outline-primary" onClick={() => setCreating(true)}><i className="ti ti-circle-plus me-1"></i>Create Product</button>
          <Link to="/purchase-list" className="btn btn-secondary"><i className="ti ti-shopping-bag me-1"></i>Purchases</Link>
        </div>
      </div>

      {receipt && (
        <div className="alert alert-success d-flex justify-content-between align-items-center flex-wrap">
          <div>
            <strong>{receipt.lines.reduce((s, l) => s + l.quantity, 0)} piece(s) received</strong> from {receipt.supplierName} - purchase {receipt.reference}, total {money(receipt.total)}
            {receipt.paid > 0 ? `, paid ${money(receipt.paid)}` : ''} ({receipt.paymentStatus}).
            <div className="small">{receipt.lines.map((l) => `${l.productName}: now ${l.inStock} in stock`).join(' · ')}</div>
          </div>
          <button type="button" className="btn btn-sm btn-outline-success" onClick={() => setReceipt(null)}>Receive more</button>
        </div>
      )}

      <div className="row">
        <div className="col-xl-4">
          <div className="card border">
            <div className="card-header"><h5 className="card-title mb-0">Supplier</h5></div>
            <div className="card-body">
              <div className="mb-3">
                <label className="form-label">Supplier <span className="text-danger">*</span></label>
                <div className="input-group">
                  <select className="form-select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Select</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.fullName || s.phone || 'Unnamed supplier'}</option>)}
                  </select>
                  <button type="button" className="btn btn-outline-primary text-nowrap" onClick={() => setShowAddSupplier(true)}>
                    Add New Supplier
                  </button>
                </div>
                {suppliers.length === 0 && <small className="text-muted">No suppliers yet: press Add New Supplier.</small>}
                <QuickAddSupplierModal
                  show={showAddSupplier}
                  onClose={() => setShowAddSupplier(false)}
                  onCreated={(s) => {
                    setSuppliers((list) => [s, ...list.filter((x) => x.id !== s.id)]);
                    setSupplierId(String(s.id));
                    setShowAddSupplier(false);
                  }}
                />
              </div>
              <div className="row">
                <div className="col-6 mb-3">
                  <label className="form-label">Supplier bill no.</label>
                  <input className="form-control" value={supplierRef} maxLength={50} onChange={(e) => setSupplierRef(e.target.value)} />
                </div>
                <div className="col-6 mb-3">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-control" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
              <div className="mb-0">
                <label className="form-label">Notes</label>
                <textarea className="form-control" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
          </div>
        </div>

        <div className="col-xl-8">
          <div className="card border">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h5 className="card-title mb-0">Items to receive <span className="badge bg-primary ms-1">{lines.length}</span></h5>
              <span className="fw-semibold">Total {money(total)}</span>
              {lines.length > 1 && lines.some((l) => profitOf(l.unitCost, l.salePrice)) && (
                <span className={`badge fs-6 ms-2 ${profit >= 0 ? 'bg-success' : 'bg-danger'}`}>{profit >= 0 ? 'Profit' : 'Loss'} {money(Math.abs(profit))}</span>
              )}
            </div>
            <div className="card-body">
              <div className="position-relative mb-3">
                <div className="input-group">
                  <span className="input-group-text"><i className="ti ti-search"></i></span>
                  <input
                    className="form-control"
                    placeholder={loadingProducts ? 'Loading products...' : 'Search product by name, SKU or scan barcode'}
                    value={search}
                    disabled={loadingProducts}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={onSearchKey}
                  />
                </div>
                {matches.length > 0 && (
                  <div className="list-group position-absolute w-100 shadow" style={{ zIndex: 10 }}>
                    {matches.map((p) => (
                      <button key={p.id} type="button" className="list-group-item list-group-item-action d-flex justify-content-between" onClick={() => add(p)}>
                        <span>{p.productName}{p.sku ? <small className="text-muted ms-2">{p.sku}</small> : null}</span>
                        <small className="text-muted">In stock {p.quantity ?? 0}</small>
                      </button>
                    ))}
                  </div>
                )}
                {search.trim() && matches.length === 0 && !loadingProducts && (
                  <small className="text-muted">No product found. <a href="#" onClick={(e) => { e.preventDefault(); setCreating(true); }}>Create Product</a> first (it starts with 0 stock).</small>
                )}
              </div>

              {lines.length === 0 ? (
                <div className="text-center text-muted py-5">
                  <i className="ti ti-package-import fs-1 d-block mb-2"></i>
                  Search or scan each product in the delivery, enter the quantity, the purchase price and the sale price of one piece, then save.
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-sm align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th style={{ width: 100 }}>Quantity</th>
                        <th style={{ width: 130 }}>Purchase price <span className="text-danger">*</span></th>
                        <th style={{ width: 130 }}>Sale price <span className="text-danger">*</span></th>
                        <th className="text-end" style={{ width: 120 }}>Line total</th>
                        <th style={{ width: 40 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => (
                        <React.Fragment key={l.productId}>
                        <tr>
                          <td>
                            <div className="fw-semibold">{l.productName}</div>
                            <small className="text-muted">{l.sku ? `${l.sku} · ` : ''}in stock {l.inStock} → {l.inStock + Math.max(0, Math.floor(num(l.quantity)))}</small>
                          </td>
                          <td><input type="number" min={1} step={1} className="form-control form-control-sm" value={l.quantity} onChange={(e) => update(l.productId, { quantity: e.target.value })} /></td>
                          <td><input type="number" min={0} step="0.01" className="form-control form-control-sm" value={l.unitCost} placeholder="0" onChange={(e) => update(l.productId, { unitCost: e.target.value })} /></td>
                          <td><input type="number" min={0} step="0.01" className="form-control form-control-sm" value={l.salePrice} onChange={(e) => update(l.productId, { salePrice: e.target.value })} /></td>
                          <td className="text-end">{money(num(l.quantity) * num(l.unitCost))}</td>
                          <td>
                            <button type="button" className="btn btn-sm btn-link text-danger p-0" title="Remove" onClick={() => remove(l.productId)}>
                              <i className="ti ti-trash"></i>
                            </button>
                          </td>
                        </tr>
                        {/* what the shop makes on these pieces at the sale price typed */}
                        <tr>
                          <td colSpan={6} className="border-top-0 pt-0">
                            <ProfitLine purchase={l.unitCost} sale={l.salePrice} quantity={Math.max(0, Math.floor(num(l.quantity)))} />
                          </td>
                        </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {lines.length > 0 && (
              <div className="card-footer">
                <div className="row g-2 align-items-end">
                  <div className="col-md-3">
                    <label className="form-label mb-0">Paid now</label>
                    <input type="number" min={0} step="0.01" className="form-control" value={paid} placeholder="0" onChange={(e) => setPaid(e.target.value)} />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label mb-0">Method</label>
                    <select className="form-select" value={method} onChange={(e) => setMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="col-md-3 text-md-center">
                    <div className="small text-muted">Due to supplier</div>
                    <div className="fw-bold">{money(Math.max(0, total - num(paid)))}</div>
                  </div>
                  <div className="col-md-3">
                    <button type="button" className="btn btn-primary w-100" disabled={saving} onClick={save}>
                      {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>Saving...</> : <><i className="ti ti-check me-1"></i>Receive {pieces} piece(s)</>}
                    </button>
                  </div>
                </div>
                {problems.length > 0 && <div className="small text-danger mt-2">{problems[0]}{problems.length > 1 ? ` (+${problems.length - 1} more)` : ''}</div>}
              </div>
            )}
          </div>
        </div>
      </div>
      {creating && (
        <AddProduct
          modal
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            setProducts((prev) => [...prev, p]);
            add(p);   // straight onto the stock-in list
            setSearch('');
          }}
        />
      )}
    </>
  );
};

export default AccessoryStockIn;
