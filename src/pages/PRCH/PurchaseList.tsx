import React, { useState, useEffect } from 'react';
import { printPurchase } from '../../utils/documentPrints';
import { useTranslation } from 'react-i18next';
import { 
  getPurchases, 
  createPurchase, 
  updatePurchase, 
  deletePurchase,
  Purchase,
  PurchaseItem
} from '../../services/PRCH/purchaseService';
import { getProducts, ProductResponse } from '../../services/INVT/productService';
import { getParties } from '../../services/PRTY/partyService';
import { Link } from 'react-router-dom';
import { showSuccess, showError } from '../../utils/alertUtils';
import AdminDeleteModal from '../../components/common/AdminDeleteModal';
import PurchasePaymentModal from '../../components/PRCH/PurchasePaymentModal';
import api from '../../services/api';

/** Goods sent back from one purchase (from Purchase Returns) */
interface ReturnedInfo { refs: string[]; units: number }
const RETURN_STATUSES = ['Returned', 'Partly returned'];

const PurchaseList: React.FC = () => {
  const { t } = useTranslation();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [filteredPurchases, setFilteredPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [statusFilter, setStatusFilter] = useState('');
  // purchase id -> its returns (PR-0001 ...) and how many units went back
  const [returned, setReturned] = useState<Record<number, ReturnedInfo>>({});
  const [sortBy, setSortBy] = useState<'recent' | 'asc' | 'desc'>('recent');
  const [selectAll, setSelectAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Products from database for dropdown
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    supplierName: '',
    supplierRef: '',
    reference: '',
    date: new Date().toISOString().split('T')[0],
    status: 'Received',
    orderTax: 0,
    discount: 0,
    shipping: 0,
    total: 0,
    paid: 0,
    notes: '',
  });

  const [lineItems, setLineItems] = useState<PurchaseItem[]>([]);
  const [newItem, setNewItem] = useState<{
    productId?: number;
    productName: string;
    quantity: number;
    purchasePrice: number;
    discount: number;
    taxPercentage: number;
    taxAmount: number;
    unitCost: number;
    totalCost: number;
  }>({
    productName: '',
    quantity: 1,
    purchasePrice: 0,
    discount: 0,
    taxPercentage: 0,
    taxAmount: 0,
    unitCost: 0,
    totalCost: 0,
  });

  // Delete modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  // purchase being paid (pay later / in parts, or money back from the supplier)
  const [payPurchase, setPayPurchase] = useState<Purchase | null>(null);
  const [deletePurchaseId, setDeletePurchaseId] = useState<number | null>(null);

  // Real suppliers (People > Suppliers)
  const [suppliers, setSuppliers] = useState<string[]>([]);
  useEffect(() => {
    getParties('Supplier').then((list) => setSuppliers(list.map((p) => p.fullName))).catch(() => setSuppliers([]));
  }, []);
  const statuses = ['Received', 'Pending', 'Ordered', 'Cancelled', ...RETURN_STATUSES];

  // Fetch purchases and products on mount
  useEffect(() => {
    loadPurchases();
    loadProducts();
  }, []);

  // Filter purchases when search or status filter changes
  useEffect(() => {
    applyFilters();
  }, [purchases, searchQuery, paymentStatusFilter, statusFilter, sortBy, returned]);

  const loadPurchases = async () => {
    setLoading(true);
    try {
      const [data, returns] = await Promise.all([
        getPurchases(),
        api.get<{ purchaseId: number; reference: string; items: { quantity: number }[] }[]>('/purchase-returns').then((r) => r.data).catch(() => []),
      ]);
      const map: Record<number, ReturnedInfo> = {};
      for (const r of returns) {
        const m = (map[r.purchaseId] ??= { refs: [], units: 0 });
        m.refs.push(r.reference);
        m.units += r.items.reduce((n, i) => n + i.quantity, 0);
      }
      setReturned(map);
      setPurchases(data);
    } catch (error) {
      showError('Failed to load purchases');
    } finally {
      setLoading(false);
    }
  };

  const loadProducts = async () => {
    try {
      const data = await getProducts();
      setProducts(data);
    } catch (error) {
      console.error('Failed to load products');
    }
  };

  // Filtered products for search dropdown
  const filteredProducts = products.filter(
    (p) =>
      p.productName.toLowerCase().includes(productSearch.toLowerCase()) ||
      (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase()))
  );

  const applyFilters = () => {
    let filtered = purchases;

    if (searchQuery) {
      filtered = filtered.filter(
        (p) =>
          p.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.reference.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (returned[p.id]?.refs || []).some((r) => r.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    }

    if (paymentStatusFilter) {
      filtered = filtered.filter((p) => p.paymentStatus === paymentStatusFilter);
    }

    if (statusFilter) {
      filtered = RETURN_STATUSES.includes(statusFilter)
        ? filtered.filter((p) => returnState(p) === statusFilter)
        : filtered.filter((p) => p.status === statusFilter);
    }

    if (sortBy === 'asc') {
      filtered = [...filtered].sort((a, b) => a.supplierName.localeCompare(b.supplierName));
    } else if (sortBy === 'desc') {
      filtered = [...filtered].sort((a, b) => b.supplierName.localeCompare(a.supplierName));
    }

    setFilteredPurchases(filtered);
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectAll(checked);
    if (checked) {
      setSelectedIds(new Set(paginatedPurchases.map(p => p.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelectOne = (id: number, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) next.add(id); else next.delete(id);
    setSelectedIds(next);
    setSelectAll(next.size === paginatedPurchases.length);
  };

  const fmt = (v: number) => `Rs ${v.toFixed(2)}`;

  const handleEditPurchase = (purchase: Purchase) => {
    setSelectedPurchase(purchase);
    setFormData({
      supplierName: purchase.supplierName,
      supplierRef: purchase.supplierRef || '',
      reference: purchase.reference,
      date: purchase.date.toString().split('T')[0],
      status: purchase.status,
      orderTax: purchase.orderTax,
      discount: purchase.discount,
      shipping: purchase.shipping,
      total: purchase.total,
      paid: purchase.paid,
      notes: purchase.notes || '',
    });
    setLineItems(purchase.items || []);
    setShowEditModal(true);
  };

  const handleDeletePurchase = (id: number) => {
    setDeletePurchaseId(id);
    setShowDeleteModal(true);
  };

  const confirmDeletePurchase = async () => {
    if (!deletePurchaseId) return;
    await deletePurchase(deletePurchaseId);
    showSuccess('Purchase deleted successfully');
    setShowDeleteModal(false);
    loadPurchases();
  };

  const resetForm = () => {
    setFormData({
      supplierName: '',
      supplierRef: '',
      reference: '',
      date: new Date().toISOString().split('T')[0],
      status: 'Received',
      orderTax: 0,
      discount: 0,
      shipping: 0,
      total: 0,
      paid: 0,
      notes: '',
    });
    setLineItems([]);
    setNewItem({
      productName: '',
      quantity: 1,
      purchasePrice: 0,
      discount: 0,
      taxPercentage: 0,
      taxAmount: 0,
      unitCost: 0,
      totalCost: 0,
    });
    setProductSearch('');
    setShowProductDropdown(false);
    setSelectedPurchase(null);
  };

  const addLineItem = () => {
    if (!newItem.productName) {
      showError('Please select a product');
      return;
    }

    // Calculate tax amount
    const taxAmount = (newItem.purchasePrice * newItem.taxPercentage) / 100;
    const unitCost = newItem.purchasePrice + (newItem.purchasePrice * newItem.taxPercentage) / 100 - newItem.discount;
    const totalCost = unitCost * newItem.quantity;

    const item: PurchaseItem = {
      ...newItem,
      taxAmount,
      unitCost,
      totalCost,
    };

    setLineItems([...lineItems, item]);
    setNewItem({
      productName: '',
      quantity: 1,
      purchasePrice: 0,
      discount: 0,
      taxPercentage: 0,
      taxAmount: 0,
      unitCost: 0,
      totalCost: 0,
    });
    setProductSearch('');
    setShowProductDropdown(false);
  };

  const removeLineItem = (index: number) => {
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const calculateTotal = () => {
    const itemsTotal = lineItems.reduce((sum, item) => sum + item.totalCost, 0);
    const total = itemsTotal + formData.orderTax + formData.shipping - formData.discount;
    setFormData({ ...formData, total: Math.max(0, total) });
  };

  useEffect(() => {
    calculateTotal();
  }, [lineItems, formData.orderTax, formData.discount, formData.shipping]);

  const selectProduct = (product: ProductResponse) => {
    setNewItem({
      ...newItem,
      productId: parseInt(product.id),
      productName: product.productName,
      purchasePrice: product.price,
      quantity: 1,
    });
    setProductSearch(product.productName);
    setShowProductDropdown(false);
  };

  const handleSavePurchase = async () => {
    if (!formData.supplierName || !formData.reference) {
      showError('Please fill in supplier name and reference');
      return;
    }

    try {
      const payload = {
        ...formData,
        items: lineItems.map(item => ({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          purchasePrice: item.purchasePrice,
          discount: item.discount,
          taxPercentage: item.taxPercentage,
          taxAmount: item.taxAmount,
          unitCost: item.unitCost,
          totalCost: item.totalCost,
        })),
      };

      if (selectedPurchase) {
        await updatePurchase(selectedPurchase.id, payload);
        showSuccess('Purchase updated successfully');
      } else {
        await createPurchase(payload);
        showSuccess('Purchase created successfully');
      }

      setShowAddModal(false);
      setShowEditModal(false);
      resetForm();
      loadPurchases();
    } catch (error) {
      showError('Failed to save purchase');
    }
  };

  const getPaymentStatusBadge = (status: string) => {
    const cls: Record<string, string> = {
      Paid: 'bg-success',
      Unpaid: 'bg-danger',
      Partial: 'bg-warning',
      Overdue: 'bg-info',
      Overpaid: 'bg-primary',
    };
    return (
      <span className={`badge ${cls[status] || 'bg-secondary'} shadow-none badge-xs`}>
        <i className="ti ti-point-filled me-1"></i>{status}
      </span>
    );
  };

  /** "Returned" when every unit went back to the supplier, "Partly returned" when some did */
  const returnState = (p: Purchase): string | null => {
    const r = returned[p.id];
    if (!r || r.units <= 0) return null;
    const bought = (p.items || []).reduce((n, i) => n + Number(i.quantity || 0), 0);
    return bought > 0 && r.units >= bought ? 'Returned' : 'Partly returned';
  };

  const getStatusBadge = (status: string) => {
    const cls: Record<string, string> = {
      Received: 'badge-success',
      Pending: 'badge-warning',
      Ordered: 'badge-info',
      Cancelled: 'badge-danger',
    };
    return <span className={`badge ${cls[status] || 'badge-secondary'}`}>{status}</span>;
  };

  const paginatedPurchases = filteredPurchases.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalPages = Math.ceil(filteredPurchases.length / itemsPerPage);

  if (loading && purchases.length === 0) {
    return (
      <>
        <div className="page-header">
          <div className="add-item d-flex">
            <div className="page-title">
              <h4>{t('purchases.title')}</h4>
              <h6>{t('purchases.subtitle')}</h6>
            </div>
          </div>
        </div>
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* ---- Page Header ---- */}
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4>{t('purchases.title')}</h4>
            <h6>{t('purchases.subtitle')}</h6>
          </div>
        </div>
        {/* stock is bought by connecting each phone over USB (Mobile Stock In creates the purchase) */}
        <div className="page-btn">
          <Link to="/mobile-stock-in" className="btn btn-primary"><i className="ti ti-device-mobile-plus me-1"></i>Mobile Stock In</Link>
        </div>
      </div>

      {/* ---- Card ---- */}
      <div className="card">
        <div className="card-header d-flex align-items-center justify-content-between flex-wrap row-gap-3">
          <div className="search-set">
            <div className="search-input">
              <a href="#" className="btn btn-searchset"><i className="ti ti-search fs-14"></i></a>
              <input
                type="text"
                className="form-control"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>
          <div className="d-flex table-dropdown my-xl-auto right-content align-items-center flex-wrap row-gap-3">
            {/* Status filter */}
            <div className="dropdown me-2">
              <a href="#" className="dropdown-toggle btn btn-white d-inline-flex align-items-center" data-bs-toggle="dropdown">
                {statusFilter || t('common.status')}
              </a>
              <ul className="dropdown-menu dropdown-menu-end p-3">
                <li><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setStatusFilter(''); }}>{t('common.all')}</a></li>
                {statuses.map(s => (
                  <li key={s}><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setStatusFilter(s); }}>{s}</a></li>
                ))}
              </ul>
            </div>
            {/* Payment Status filter */}
            <div className="dropdown me-2">
              <a href="#" className="dropdown-toggle btn btn-white d-inline-flex align-items-center" data-bs-toggle="dropdown">
                {paymentStatusFilter || t('common.payment_status')}
              </a>
              <ul className="dropdown-menu dropdown-menu-end p-3">
                <li><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setPaymentStatusFilter(''); }}>{t('common.all')}</a></li>
                {['Paid', 'Unpaid', 'Partial', 'Overpaid'].map(s => (
                  <li key={s}><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setPaymentStatusFilter(s); }}>{s}</a></li>
                ))}
              </ul>
            </div>
            {/* Sort */}
            <div className="dropdown">
              <a href="#" className="dropdown-toggle btn btn-white d-inline-flex align-items-center" data-bs-toggle="dropdown">
                {t('common.sort_by')}: {sortBy === 'asc' ? t('common.ascending') : sortBy === 'desc' ? t('common.descending') : t('common.recently_added')}
              </a>
              <ul className="dropdown-menu dropdown-menu-end p-3">
                <li><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setSortBy('recent'); }}>{t('common.recently_added')}</a></li>
                <li><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setSortBy('asc'); }}>{t('common.ascending')}</a></li>
                <li><a className="dropdown-item rounded-1" href="#" onClick={e => { e.preventDefault(); setSortBy('desc'); }}>{t('common.descending')}</a></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table datanew">
              <thead>
                <tr>
                  <th className="no-sort">
                    <label className="checkboxs"><input type="checkbox" checked={selectAll} onChange={e => handleSelectAll(e.target.checked)} /><span className="checkmarks"></span></label>
                  </th>
                  <th>{t('purchases.supplier_name')}</th>
                  <th>{t('purchases.reference')}</th>
                  <th>{t('purchases.date')}</th>
                  <th>{t('purchases.status')}</th>
                  <th>{t('common.total')}</th>
                  <th>{t('purchases.paid')}</th>
                  <th>{t('purchases.due')}</th>
                  <th>{t('purchases.payment_status')}</th>
                  <th className="text-center">{t('purchases.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedPurchases.length > 0 ? (
                  paginatedPurchases.map((purchase) => (
                    <tr key={purchase.id}>
                      <td>
                        <label className="checkboxs"><input type="checkbox" checked={selectedIds.has(purchase.id)} onChange={e => handleSelectOne(purchase.id, e.target.checked)} /><span className="checkmarks"></span></label>
                      </td>
                      <td>{purchase.supplierName}</td>
                      <td>
                        {purchase.reference}
                        {purchase.purchaseOrderId && (
                          <span className="badge bg-info-transparent text-info ms-1" title="Received against a purchase order (no longer used)">
                            from {purchase.supplierRef || 'PO'}
                          </span>
                        )}
                        {(purchase.mobileUnits ?? 0) > 0 && (
                          <Link to="/mobile-units" className="badge bg-primary-transparent text-primary ms-1" title="Phones received with Mobile Stock In">
                            <i className="ti ti-device-mobile me-1"></i>{purchase.mobileUnits} phone(s)
                          </Link>
                        )}
                      </td>
                      <td>{new Date(purchase.date).toLocaleDateString()}</td>
                      <td>
                        {getStatusBadge(purchase.status)}
                        {returnState(purchase) && (
                          <Link to="/purchase-returns" className={`badge ${returnState(purchase) === 'Returned' ? 'badge-danger' : 'badge-warning'} ms-1`} style={{ fontSize: 11, padding: '4px 8px', fontWeight: 600 }}
                            title={`Goods sent back to the supplier: ${returned[purchase.id].refs.join(', ')} (${returned[purchase.id].units} item(s))`}>
                            <i className="ti ti-truck-return me-1"></i>{returnState(purchase)}
                          </Link>
                        )}
                      </td>
                      <td>{fmt(purchase.total)}</td>
                      <td>{fmt(purchase.paid)}</td>
                      <td>{fmt(purchase.total - purchase.paid)}</td>
                      <td>{getPaymentStatusBadge(purchase.paymentStatus)}</td>
                      <td className="text-center text-nowrap">
                        {purchase.total - purchase.paid > 0.004 ? (
                          <button type="button" className="btn btn-sm btn-success me-2 py-0 px-2" title="Pay the supplier" onClick={() => setPayPurchase(purchase)}><i className="ti ti-cash me-1"></i>Pay</button>
                        ) : (
                          <a href="#" className="btn btn-sm btn-outline-dark me-2 btn-action" title="Payments" onClick={e => { e.preventDefault(); setPayPurchase(purchase); }}>Payments</a>
                        )}
                        <a href="#" className="btn btn-sm btn-outline-dark me-2 btn-action" title="Print purchase" onClick={e => { e.preventDefault(); printPurchase(purchase); }}>Print</a>
                        {purchase.purchaseOrderId ? (
                          <span className="btn btn-sm btn-outline-secondary btn-action disabled" title="Received against a purchase order (no longer used)">Purchase Order</span>
                        ) : (<>
                        <a className="action-set" href="#" data-bs-toggle="dropdown" aria-expanded="false">
                          <i className="fa fa-ellipsis-v" aria-hidden="true"></i>
                        </a>
                        <ul className="dropdown-menu">
                          {/* phones received with Mobile Stock In: one line per serial / IMEI, so no editing */}
                          {!(purchase.mobileUnits ?? 0) && (
                          <li>
                            <a className="dropdown-item" href="#" onClick={e => { e.preventDefault(); handleEditPurchase(purchase); }}>
                              <i data-feather="edit" className="info-img"></i>{t('purchases.edit_purchase')}
                            </a>
                          </li>
                          )}
                          <li>
                            <a className="dropdown-item mb-0" href="#" onClick={e => { e.preventDefault(); handleDeletePurchase(purchase.id); }}>
                              <i data-feather="trash-2" className="info-img"></i>{t('purchases.delete_purchase')}
                            </a>
                          </li>
                        </ul>
                        </>)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={10} className="text-center py-4">
                      {t('purchases.no_purchases')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredPurchases.length > itemsPerPage && (
            <nav aria-label="Page navigation" className="mt-3 mb-3">
              <ul className="pagination justify-content-center">
                <li className={`page-item ${currentPage === 1 ? 'disabled' : ''}`}>
                  <button
                    className="page-link"
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                  >
                    Previous
                  </button>
                </li>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <li key={page} className={`page-item ${currentPage === page ? 'active' : ''}`}>
                    <button
                      className="page-link"
                      onClick={() => setCurrentPage(page)}
                    >
                      {page}
                    </button>
                  </li>
                ))}
                <li className={`page-item ${currentPage === totalPages ? 'disabled' : ''}`}>
                  <button
                    className="page-link"
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                  >
                    Next
                  </button>
                </li>
              </ul>
            </nav>
          )}
        </div>
      </div>

        {/* Add Purchase Modal */}
        {showAddModal && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          tabIndex={-1}
        >
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h4 className="modal-title">{t('purchases.add_purchase')}</h4>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowAddModal(false)}
                ></button>
              </div>
              <div className="modal-body">
                <div className="row">
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.supplier_name')} <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-control"
                        value={formData.supplierName}
                        onChange={(e) =>
                          setFormData({ ...formData, supplierName: e.target.value })
                        }
                      >
                        <option value="">Select</option>
                        {suppliers.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.date')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="date"
                        className="form-control"
                        value={formData.date}
                        onChange={(e) =>
                          setFormData({ ...formData, date: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.reference')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formData.reference}
                        onChange={(e) =>
                          setFormData({ ...formData, reference: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="row">
                  <div className="col-lg-12">
                    <div className="mb-3 position-relative">
                      <label className="form-label">
                        {t('purchases.product')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder={t('purchases.search_product')}
                        value={productSearch}
                        onChange={(e) => {
                          setProductSearch(e.target.value);
                          setShowProductDropdown(true);
                        }}
                        onFocus={() => setShowProductDropdown(true)}
                      />
                      {showProductDropdown && productSearch && filteredProducts.length > 0 && (
                        <div className="dropdown-menu show w-100" style={{ maxHeight: '200px', overflowY: 'auto', position: 'absolute', zIndex: 1050 }}>
                          {filteredProducts.slice(0, 10).map((product) => (
                            <button
                              key={product.id}
                              type="button"
                              className="dropdown-item d-flex justify-content-between align-items-center"
                              onClick={() => selectProduct(product)}
                            >
                              <span>{product.productName}</span>
                              <small className="text-muted">
                                {product.sku ? `SKU: ${product.sku}` : ''} | Stock: {product.quantity} | Rs {product.price}
                              </small>
                            </button>
                          ))}
                        </div>
                      )}
                      {showProductDropdown && productSearch && filteredProducts.length === 0 && (
                        <div className="dropdown-menu show w-100" style={{ position: 'absolute', zIndex: 1050 }}>
                          <span className="dropdown-item text-muted">{t('purchases.no_products')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="row mb-3">
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.qty')}
                      value={newItem.quantity || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, quantity: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.price_col')}
                      value={newItem.purchasePrice || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, purchasePrice: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.discount_col')}
                      value={newItem.discount || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, discount: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.tax_col')}
                      value={newItem.taxPercentage || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, taxPercentage: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-4">
                    <button className="btn btn-primary w-100" onClick={addLineItem}>
                      {t('purchases.add_item')}
                    </button>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="table-responsive">
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>{t('purchases.product')}</th>
                        <th>{t('purchases.qty')}</th>
                        <th>{t('purchases.price_col')}</th>
                        <th>{t('purchases.discount_col')}</th>
                        <th>{t('purchases.tax_col')}</th>
                        <th>{t('purchases.tax_amt_col')}</th>
                        <th>{t('purchases.unit_cost_col')}</th>
                        <th>{t('purchases.total_col')}</th>
                        <th>{t('purchases.act_col')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item, index) => (
                        <tr key={index}>
                          <td>{item.productName}</td>
                          <td>{item.quantity}</td>
                          <td>Rs {item.purchasePrice.toFixed(2)}</td>
                          <td>Rs {item.discount.toFixed(2)}</td>
                          <td>{item.taxPercentage}%</td>
                          <td>Rs {item.taxAmount.toFixed(2)}</td>
                          <td>Rs {item.unitCost.toFixed(2)}</td>
                          <td>Rs {item.totalCost.toFixed(2)}</td>
                          <td>
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => removeLineItem(index)}
                            >
                              X
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="row mt-3">
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.order_tax')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.orderTax || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, orderTax: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.discount')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.discount || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, discount: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.shipping')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.shipping || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, shipping: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.status')}</label>
                      <select
                        className="form-control"
                        value={formData.status}
                        onChange={(e) =>
                          setFormData({ ...formData, status: e.target.value })
                        }
                      >
                        <option value="">Select</option>
                        {statuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="mb-3">
                  <label className="form-label">{t('common.description')}</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    placeholder={t('purchases.add_notes')}
                    value={formData.notes}
                    onChange={(e) =>
                      setFormData({ ...formData, notes: e.target.value })
                    }
                  ></textarea>
                  <small className="form-text text-muted">Maximum 500 characters</small>
                </div>

                <div className="alert alert-info">
                  <strong>{t('purchases.total_amount')}</strong> Rs {formData.total.toFixed(2)}
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowAddModal(false)}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSavePurchase}
                >
                  {t('common.submit')}
                </button>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Edit Purchase Modal */}
        {showEditModal && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          tabIndex={-1}
        >
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h4 className="modal-title">{t('purchases.edit_purchase')}</h4>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowEditModal(false)}
                ></button>
              </div>
              <div className="modal-body">
                <div className="row">
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.supplier_name')} <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-control"
                        value={formData.supplierName}
                        onChange={(e) =>
                          setFormData({ ...formData, supplierName: e.target.value })
                        }
                      >
                        <option value="">Select</option>
                        {suppliers.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.date')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="date"
                        className="form-control"
                        value={formData.date}
                        onChange={(e) =>
                          setFormData({ ...formData, date: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-4">
                    <div className="mb-3">
                      <label className="form-label">
                        {t('purchases.reference')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={formData.reference}
                        onChange={(e) =>
                          setFormData({ ...formData, reference: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="row">
                  <div className="col-lg-12">
                    <div className="mb-3 position-relative">
                      <label className="form-label">
                        {t('purchases.product')} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder={t('purchases.search_product')}
                        value={productSearch}
                        onChange={(e) => {
                          setProductSearch(e.target.value);
                          setShowProductDropdown(true);
                        }}
                        onFocus={() => setShowProductDropdown(true)}
                      />
                      {showProductDropdown && productSearch && filteredProducts.length > 0 && (
                        <div className="dropdown-menu show w-100" style={{ maxHeight: '200px', overflowY: 'auto', position: 'absolute', zIndex: 1050 }}>
                          {filteredProducts.slice(0, 10).map((product) => (
                            <button
                              key={product.id}
                              type="button"
                              className="dropdown-item d-flex justify-content-between align-items-center"
                              onClick={() => selectProduct(product)}
                            >
                              <span>{product.productName}</span>
                              <small className="text-muted">
                                {product.sku ? `SKU: ${product.sku}` : ''} | Stock: {product.quantity} | Rs {product.price}
                              </small>
                            </button>
                          ))}
                        </div>
                      )}
                      {showProductDropdown && productSearch && filteredProducts.length === 0 && (
                        <div className="dropdown-menu show w-100" style={{ position: 'absolute', zIndex: 1050 }}>
                          <span className="dropdown-item text-muted">{t('purchases.no_products')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="row mb-3">
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.qty')}
                      value={newItem.quantity || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, quantity: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.price_col')}
                      value={newItem.purchasePrice || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, purchasePrice: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.discount_col')}
                      value={newItem.discount || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, discount: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-2">
                    <input
                      type="number"
                      className="form-control"
                      placeholder={t('purchases.tax_col')}
                      value={newItem.taxPercentage || ''}
                      onChange={(e) =>
                        setNewItem({ ...newItem, taxPercentage: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-lg-4">
                    <button className="btn btn-primary w-100" onClick={addLineItem}>
                      {t('purchases.add_item')}
                    </button>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="table-responsive">
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>{t('purchases.product')}</th>
                        <th>{t('purchases.qty')}</th>
                        <th>{t('purchases.price_col')}</th>
                        <th>{t('purchases.discount_col')}</th>
                        <th>{t('purchases.tax_col')}</th>
                        <th>{t('purchases.tax_amt_col')}</th>
                        <th>{t('purchases.unit_cost_col')}</th>
                        <th>{t('purchases.total_col')}</th>
                        <th>{t('purchases.act_col')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item, index) => (
                        <tr key={index}>
                          <td>{item.productName}</td>
                          <td>{item.quantity}</td>
                          <td>Rs {item.purchasePrice.toFixed(2)}</td>
                          <td>Rs {item.discount.toFixed(2)}</td>
                          <td>{item.taxPercentage}%</td>
                          <td>Rs {item.taxAmount.toFixed(2)}</td>
                          <td>Rs {item.unitCost.toFixed(2)}</td>
                          <td>Rs {item.totalCost.toFixed(2)}</td>
                          <td>
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => removeLineItem(index)}
                            >
                              X
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="row mt-3">
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.order_tax')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.orderTax || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, orderTax: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.discount')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.discount || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, discount: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.shipping')}</label>
                      <input
                        type="number"
                        className="form-control"
                        value={formData.shipping || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, shipping: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="col-lg-3">
                    <div className="mb-3">
                      <label className="form-label">{t('purchases.status')}</label>
                      <select
                        className="form-control"
                        value={formData.status}
                        onChange={(e) =>
                          setFormData({ ...formData, status: e.target.value })
                        }
                      >
                        <option value="">Select</option>
                        {statuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="mb-3">
                  <label className="form-label">{t('common.description')}</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    placeholder={t('purchases.add_notes')}
                    value={formData.notes}
                    onChange={(e) =>
                      setFormData({ ...formData, notes: e.target.value })
                    }
                  ></textarea>
                  <small className="form-text text-muted">Maximum 500 characters</small>
                </div>

                <div className="alert alert-info">
                  <strong>{t('purchases.total_amount')}</strong> Rs {formData.total.toFixed(2)}
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowEditModal(false)}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSavePurchase}
                >
                  {t('common.submit')}
                </button>
              </div>
            </div>
          </div>
        </div>
        )}

      {payPurchase && (
        <PurchasePaymentModal purchase={payPurchase} onClose={() => { setPayPurchase(null); loadPurchases(); }}
          onSaved={(r) => setPurchases((list) => list.map((p) => (p.id === payPurchase.id ? { ...p, paid: r.paid, paymentStatus: r.paymentStatus as Purchase['paymentStatus'] } : p)))} />
      )}
      <AdminDeleteModal show={showDeleteModal} onClose={() => setShowDeleteModal(false)} onConfirm={confirmDeletePurchase} />
    </>
  );
};

export default PurchaseList;
