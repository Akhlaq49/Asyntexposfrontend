import React, { useEffect, useMemo, useState } from 'react';
import { mediaUrl } from '../../services/api';
import { getWebsiteProducts, updateWebsiteProducts, type UpdateWebsiteProducts, type WebsiteProduct } from '../../services/INVT/websiteProductService';
import { apiError } from '../../services/PRCH/purchasePaymentService';
import { showError } from '../../utils/alertUtils';

/** The shop's public website (the stock shown there is read from here) */
const WEBSITE_URL = 'https://NovaBWP.aanduwholesellerllc.com';

type Kind = 'all' | 'iphone' | 'accessory' | 'other';
type Shown = 'all' | 'on' | 'off';

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const kindOf = (p: WebsiteProduct): Exclude<Kind, 'all'> => (!p.isPhone ? 'accessory' : p.sellable ? 'iphone' : 'other');

/**
 * Inventory > Website Products: pick which products the shop's website lists, and whether it shows their price.
 * A product picked here is listed while it is in stock and leaves the website when it is sold out.
 * The website sells iPhones and accessories only, so other phones cannot be picked.
 */
const WebsiteProducts: React.FC = () => {
  const [items, setItems] = useState<WebsiteProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [shown, setShown] = useState<Shown>('all');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    getWebsiteProducts()
      .then(setItems)
      .catch((e) => { setItems([]); showError(apiError(e, 'Could not load the products.')); })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) =>
      (kind === 'all' || kindOf(p) === kind)
      && (shown === 'all' || (shown === 'on') === p.showOnWebsite)
      && (!inStockOnly || p.inStock > 0)
      && (!q || [p.name, p.sku, p.brand, p.category].some((v) => (v || '').toLowerCase().includes(q))));
  }, [items, search, kind, shown, inStockOnly]);

  const live = items.filter((p) => p.showOnWebsite && p.sellable && p.inStock > 0).length;
  const pickable = rows.filter((p) => p.sellable);
  const allPicked = pickable.length > 0 && pickable.every((p) => selected.has(p.id));

  const save = async (change: UpdateWebsiteProducts) => {
    if (change.productIds.length === 0) return;
    setBusy(true);
    try {
      await updateWebsiteProducts(change);
      const ids = new Set(change.productIds);
      setItems((prev) => prev.map((p) => (ids.has(p.id) ? {
        ...p,
        showOnWebsite: change.showOnWebsite ?? p.showOnWebsite,
        showPrice: change.showPrice ?? p.showPrice,
      } : p)));
    } catch (e) {
      showError(apiError(e, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  const bulk = async (change: Omit<UpdateWebsiteProducts, 'productIds'>) => {
    await save({ ...change, productIds: [...selected] });
    setSelected(new Set());
  };

  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <>
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">Website Products</h4>
            <h6>Choose what your website shows: only the products switched on here are listed, while they are in stock</h6>
          </div>
        </div>
        <div className="page-btn d-flex gap-2">
          <a href={WEBSITE_URL} target="_blank" rel="noreferrer" className="btn btn-outline-primary">
            <i className="ti ti-world me-1"></i>Open website
          </a>
          <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}>
            <i className="ti ti-refresh me-1"></i>Reload
          </button>
        </div>
      </div>

      <div className="alert alert-info d-flex align-items-center gap-2">
        <i className="ti ti-info-circle fs-5"></i>
        <span>
          <strong>{live}</strong> product(s) on the website now. The website sells <strong>iPhones and accessories</strong> only;
          other phones cannot be listed. Price hidden: the website shows "Ask for price" and the customer asks on WhatsApp.
        </span>
      </div>

      <div className="card">
        <div className="card-header d-flex flex-wrap gap-2 align-items-center justify-content-between">
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <input className="form-control" style={{ width: 240 }} placeholder="Search name, SKU, brand" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="form-select" style={{ width: 160 }} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="all">All products</option>
              <option value="iphone">iPhones</option>
              <option value="accessory">Accessories</option>
              <option value="other">Other phones</option>
            </select>
            <select className="form-select" style={{ width: 170 }} value={shown} onChange={(e) => setShown(e.target.value as Shown)}>
              <option value="all">On and off website</option>
              <option value="on">On website</option>
              <option value="off">Not on website</option>
            </select>
            <div className="form-check ms-1">
              <input id="instock" type="checkbox" className="form-check-input" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
              <label htmlFor="instock" className="form-check-label">In stock only</label>
            </div>
          </div>
          {selected.size > 0 && (
            <div className="d-flex flex-wrap gap-2 align-items-center">
              <span className="text-muted small">{selected.size} selected</span>
              <button type="button" className="btn btn-sm btn-success" disabled={busy} onClick={() => bulk({ showOnWebsite: true })}>Show on website</button>
              <button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => bulk({ showOnWebsite: false })}>Remove from website</button>
              <button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={() => bulk({ showPrice: true })}>Show price</button>
              <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => bulk({ showPrice: false })}>Hide price</button>
            </div>
          )}
        </div>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table datanew mb-0 align-middle">
              <thead className="thead-light">
                <tr>
                  <th style={{ width: 40 }}>
                    <input type="checkbox" className="form-check-input" aria-label="Select all" checked={allPicked} disabled={pickable.length === 0}
                      onChange={() => setSelected(allPicked ? new Set() : new Set(pickable.map((p) => p.id)))} />
                  </th>
                  <th>Product</th>
                  <th>Type</th>
                  <th className="text-end">In stock</th>
                  <th className="text-end">Price</th>
                  <th className="text-center">On website</th>
                  <th className="text-center">Show price</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={7} className="text-center text-muted py-4">Loading...</td></tr>}
                {!loading && rows.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">No products match.</td></tr>}
                {!loading && rows.map((p) => {
                  const k = kindOf(p);
                  return (
                    <tr key={p.id} className={p.sellable ? '' : 'opacity-50'}>
                      <td>
                        <input type="checkbox" className="form-check-input" aria-label={`Select ${p.name}`} disabled={!p.sellable}
                          checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <span className="avatar avatar-md bg-light rounded d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                            {p.image
                              ? <img src={mediaUrl(p.image)} alt="" style={{ maxWidth: 40, maxHeight: 40, objectFit: 'contain' }} />
                              : <i className={`ti ${p.isPhone ? 'ti-device-mobile' : 'ti-package'} fs-4 text-muted`}></i>}
                          </span>
                          <div>
                            <div className="fw-medium">{p.name}</div>
                            <small className="text-muted">{[p.brand, p.sku].filter(Boolean).join(' · ')}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        {k === 'iphone' && <span className="badge bg-primary-transparent text-primary">iPhone</span>}
                        {k === 'accessory' && <span className="badge bg-info-transparent text-info">Accessory</span>}
                        {k === 'other' && <span className="badge bg-secondary-transparent text-secondary" title="The website sells iPhones and accessories only">Other phone - not on website</span>}
                      </td>
                      <td className="text-end">{p.inStock > 0 ? p.inStock : <span className="text-danger">Sold out</span>}</td>
                      <td className="text-end">{p.price > 0 ? money(p.price) : <span className="text-muted">No price</span>}</td>
                      <td className="text-center">
                        <div className="form-check form-switch d-inline-block">
                          <input type="checkbox" role="switch" className="form-check-input" aria-label={`Show ${p.name} on the website`}
                            disabled={!p.sellable || busy} checked={p.showOnWebsite && p.sellable}
                            onChange={(e) => save({ productIds: [p.id], showOnWebsite: e.target.checked })} />
                        </div>
                      </td>
                      <td className="text-center">
                        <div className="form-check form-switch d-inline-block">
                          <input type="checkbox" role="switch" className="form-check-input" aria-label={`Show the price of ${p.name} on the website`}
                            disabled={!p.sellable || busy} checked={p.showPrice}
                            onChange={(e) => save({ productIds: [p.id], showPrice: e.target.checked })} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
};

export default WebsiteProducts;
