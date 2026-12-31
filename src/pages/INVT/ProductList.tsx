import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MobileUnits from './MobileUnits';
import { useTranslation } from 'react-i18next';
import { getProducts, deleteProduct, getCategories, getBrands, ProductResponse, DropdownOption } from '../../services/INVT/productService';
import { mediaUrl } from '../../services/api';
import AdminDeleteModal from '../../components/common/AdminDeleteModal';
import WriteOffStockModal from '../../components/INVT/WriteOffStockModal';
import Pagination from '../../components/common/Pagination';
import { usePagination } from '../../utils/usePagination';

const fmt = (n: number) => `PKR ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ProductList: React.FC = () => {
  const { t } = useTranslation();
  // two tabs: the products (one line per model) and the phones (one line per IMEI); ?tab=phones&productId= opens the phones
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'phones' ? 'phones' : 'products';
  const phonesOf = Number(params.get('productId')) || undefined;
  const showTab = (next: 'products' | 'phones', productId?: string) => {
    const p = new URLSearchParams();
    if (next === 'phones') { p.set('tab', 'phones'); if (productId) p.set('productId', productId); }
    setParams(p);
  };
  const [products, setProducts] = useState<ProductResponse[]>([]);
  // Remove from stock (an accessory: here; a phone: on the Phones (IMEI) tab, one by one)
  const [writingOff, setWritingOff] = useState<ProductResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [selectAll, setSelectAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [categoryOptions, setCategoryOptions] = useState<DropdownOption[]>([]);
  const [brandOptions, setBrandOptions] = useState<DropdownOption[]>([]);

  // Delete modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [prods, cats, brands] = await Promise.all([
          getProducts(),
          getCategories(),
          getBrands(),
        ]);
        setProducts(prods);
        setCategoryOptions(cats);
        setBrandOptions(brands);
      } catch {
        setProducts([]);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (typeof (window as any).feather !== 'undefined') {
      (window as any).feather.replace();
    }
  });

  const handleSelectAll = useCallback((checked: boolean) => {
    setSelectAll(checked);
    setSelectedIds(checked ? new Set(filtered.map((p) => p.id)) : new Set());
  }, []);

  const handleSelectOne = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  const openDeleteModal = (id: string) => { setDeleteId(id); setShowDeleteModal(true); };

  // a product with phones still in stock is refused: the dialog shows the server's message (sell, return or Remove from stock first)
  const handleDelete = async () => {
    if (!deleteId) return;
    await deleteProduct(deleteId);
    setProducts((prev) => prev.filter((p) => p.id !== deleteId));
    setShowDeleteModal(false);
    setDeleteId(null);
  };

  const filtered = useMemo(() => products.filter((p) => {
    const q = searchTerm.toLowerCase();
    const matchSearch = !searchTerm || p.productName.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
      || (p.model || '').toLowerCase().includes(q) || (p.color || '').toLowerCase().includes(q) || (p.phoneColors ?? []).some((c) => c.toLowerCase().includes(q));
    const matchCategory = !categoryFilter || p.category === categoryFilter;
    const matchBrand = !brandFilter || p.brand === brandFilter;
    return matchSearch && matchCategory && matchBrand;
  }), [products, searchTerm, categoryFilter, brandFilter]);

  const { paginatedData, currentPage, setCurrentPage, itemsPerPage } = usePagination(filtered);

  return (
    <>
      {/* Page Header */}
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">{t('products.title')}</h4>
            <h6>{t('products.subtitle')}</h6>
          </div>
        </div>
        <ul className="table-top-head">
          <li>
            <a className="btn btn-sm btn-outline-secondary btn-action" href="#" data-bs-toggle="tooltip" data-bs-placement="top" title={t('common.refresh')} onClick={(e) => { e.preventDefault(); window.location.reload(); }}>{t('common.refresh')}</a>
          </li>
        </ul>
      </div>

      {/* Tabs: Products / Phones (IMEI) */}
      <ul className="nav nav-tabs mb-3">
        <li className="nav-item">
          <a href="#" className={`nav-link ${tab === 'products' ? 'active fw-semibold' : ''}`} onClick={(e) => { e.preventDefault(); showTab('products'); }}>
            <i className="ti ti-box me-1"></i>Products
          </a>
        </li>
        <li className="nav-item">
          <a href="#" className={`nav-link ${tab === 'phones' ? 'active fw-semibold' : ''}`} onClick={(e) => { e.preventDefault(); showTab('phones'); }}>
            <i className="ti ti-device-mobile me-1"></i>Phones (IMEI)
          </a>
        </li>
      </ul>

      {tab === 'phones' ? (
        <MobileUnits
          embedded
          productId={phonesOf}
          productName={phonesOf ? products.find((p) => p.id === String(phonesOf))?.productName : undefined}
          onAllPhones={() => showTab('phones')}
        />
      ) : (<>
      {notice && <div className="alert alert-success d-flex justify-content-between"><span>{notice}</span><button type="button" className="btn-close" onClick={() => setNotice(null)}></button></div>}
      {/* Table Card */}
      <div className="card">
        <div className="card-header d-flex align-items-center justify-content-between flex-wrap row-gap-3">
          <div className="search-set">
            <div className="search-input">
              <span className="btn-searchset"><i className="ti ti-search fs-14 feather-search"></i></span>
              <input type="text" className="form-control" placeholder={t('common.search')} value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
          </div>
          <div className="d-flex table-dropdown my-xl-auto right-content align-items-center flex-wrap row-gap-3">
            <div className="dropdown me-2">
              <a href="#" className="dropdown-toggle btn btn-white btn-md d-inline-flex align-items-center" data-bs-toggle="dropdown" onClick={(e) => e.preventDefault()}>
                {categoryFilter || t('common.category')}
              </a>
              <ul className="dropdown-menu dropdown-menu-end p-3">
                <li><a href="#" className="dropdown-item rounded-1" onClick={(e) => { e.preventDefault(); setCategoryFilter(''); }}>{t('common.all')}</a></li>
                {categoryOptions.map((c) => (
                  <li key={c.value}><a href="#" className="dropdown-item rounded-1" onClick={(e) => { e.preventDefault(); setCategoryFilter(c.value); }}>{c.label}</a></li>
                ))}
              </ul>
            </div>
            <div className="dropdown">
              <a href="#" className="dropdown-toggle btn btn-white btn-md d-inline-flex align-items-center" data-bs-toggle="dropdown" onClick={(e) => e.preventDefault()}>
                {brandFilter || t('common.brand')}
              </a>
              <ul className="dropdown-menu dropdown-menu-end p-3">
                <li><a href="#" className="dropdown-item rounded-1" onClick={(e) => { e.preventDefault(); setBrandFilter(''); }}>{t('common.all')}</a></li>
                {brandOptions.map((b) => (
                  <li key={b.value}><a href="#" className="dropdown-item rounded-1" onClick={(e) => { e.preventDefault(); setBrandFilter(b.value); }}>{b.label}</a></li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="card-body p-0">
          {loading ? (
            <div className="text-center p-5">
              <div className="spinner-border text-primary" role="status"><span className="visually-hidden">{t('common.loading')}</span></div>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table datatable">
                <thead className="thead-light">
                  <tr>
                    <th className="no-sort">
                      <label className="checkboxs"><input type="checkbox" checked={selectAll} onChange={(e) => handleSelectAll(e.target.checked)} /><span className="checkmarks"></span></label>
                    </th>
                    <th>SKU</th>
                    <th>{t('products.product_name')}</th>
                    <th>{t('products.category')}</th>
                    <th>{t('products.brand')}</th>
                    <th>Model</th>
                    <th>Color</th>
                    <th>{t('products.price')}</th>
                    <th>{t('products.unit')}</th>
                    <th>{t('products.qty')}</th>
                    <th className="no-sort">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedData.length === 0 ? (
                    <tr><td colSpan={11} className="text-center py-4 text-muted">{t('products.no_products')}</td></tr>
                  ) : (
                    paginatedData.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <label className="checkboxs"><input type="checkbox" checked={selectedIds.has(p.id)} onChange={(e) => handleSelectOne(p.id, e.target.checked)} /><span className="checkmarks"></span></label>
                        </td>
                        <td>{p.sku}</td>
                        <td>
                          <div className="d-flex align-items-center">
                            {p.images && p.images.length > 0 && (
                              <a href="#" className="avatar avatar-md me-2" onClick={(e) => e.preventDefault()}>
                                <img src={mediaUrl(p.images[0])} alt={p.productName} style={{ objectFit: 'contain' }} />
                              </a>
                            )}
                            {/* no product detail page: the name is plain text (Edit shows everything) */}
                            <span>{p.productName}</span>
                          </div>
                        </td>
                        <td>{p.category}</td>
                        <td>{p.brand}</td>
                        <td>{p.model || '-'}</td>
                        <td>{(p.isMobileDevice && p.phoneColors?.length ? p.phoneColors.join(', ') : p.color) || '-'}</td>
                        <td>{fmt(p.price)}</td>
                        <td>{p.unit}</td>
                        <td>
                          {p.quantity}
                          {/* a phone product: its phones, one by one with their IMEI */}
                          {p.isMobileDevice && (
                            <a href="#" className="d-block small text-nowrap" onClick={(e) => { e.preventDefault(); showTab('phones', p.id); }}>
                              <i className="ti ti-device-mobile me-1"></i>See phones (IMEI)
                            </a>
                          )}
                        </td>
                        <td className="action-table-data">
                          <div className="edit-delete-action d-flex align-items-center gap-2">
                            <Link to={`/edit-product/${p.id}`} className="btn btn-sm btn-outline-primary btn-action">Edit</Link>
                            {(p.quantity ?? 0) > 0 && (
                              <a href="#" className="btn btn-sm btn-outline-warning btn-action text-nowrap"
                                title={p.isMobileDevice ? 'A phone is removed with its IMEI: choose it on the Phones (IMEI) tab' : 'Take damaged, lost or wrongly entered items out of stock (booked as a loss)'}
                                onClick={(e) => { e.preventDefault(); if (p.isMobileDevice) showTab('phones', p.id); else setWritingOff(p); }}>
                                Remove from stock
                              </a>
                            )}
                            <a href="#" className="btn btn-sm btn-outline-danger btn-action" onClick={(e) => { e.preventDefault(); openDeleteModal(p.id); }}>Delete</a>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <Pagination currentPage={currentPage} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} />
      </>)}
      {writingOff && (
        <WriteOffStockModal
          product={writingOff}
          onClose={() => setWritingOff(null)}
          onRemoved={(w) => {
            setWritingOff(null);
            setProducts((prev) => prev.map((x) => (x.id === String(w.productId) ? { ...x, quantity: w.inStock } : x)));
            setNotice(`${w.quantity} x ${w.productName} taken out of stock. Rs ${w.cost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} was recorded as a loss.`);
          }}
        />
      )}
      <AdminDeleteModal show={showDeleteModal} onClose={() => { setShowDeleteModal(false); setDeleteId(null); }} onConfirm={handleDelete} />
    </>
  );
};

export default ProductList;
