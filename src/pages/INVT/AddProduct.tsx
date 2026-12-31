import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  createProduct,
  getCategories,
  getBrands,
  getUnits,
  getWarranties,
  type DropdownOption,
  type ProductResponse,
} from '../../services/INVT/productService';
import { useFieldVisibility } from '../../utils/useFieldVisibility';
import { AppliedTax, cleanTaxes } from '../../components/common/TaxSelector';
import BulkAddProducts from './BulkAddProducts';

/**
 * Create Product: a new accessory (a phone is added by Mobile Stock In). modal: shown as a popup (Accessories Stock In),
 * which gets the product made (onCreated) instead of going to the product list.
 */
const AddProduct: React.FC<{ modal?: boolean; onCreated?: (p: ProductResponse) => void; onClose?: () => void }> = ({ modal = false, onCreated, onClose }) => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isVisible } = useFieldVisibility('AddProduct');

  // Dropdown options state
  const [categories, setCategoriesOpts] = useState<DropdownOption[]>([]);
  const [brands, setBrands] = useState<DropdownOption[]>([]);
  const [units, setUnits] = useState<DropdownOption[]>([]);
  const [warranties, setWarranties] = useState<DropdownOption[]>([]);

  // Form state
  // tax and discount are no longer entered on products: new products have none
  const taxes: AppliedTax[] = [];
  const discountOn = false;
  const [form, setForm] = useState({
    productName: '',
    slug: '',
    sku: '',
    sellingType: 'pos', // always POS on this branch (no Selling Type field)
    category: '',
    brand: '',
    color: '',
    model: '',
    unit: '',
    description: '',
    productType: 'single' as 'single' | 'variable',
    quantity: '0', // new products start with 0 stock (phones arrive through Mobile Stock In)
    price: '',
    taxType: '',
    tax: '',
    discountType: '',
    discountValue: '',
    quantityAlert: '',
    warranty: '',
  });

  // Images state
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  // Add Category modal
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  // bulk add from an Excel sheet
  const [showBulk, setShowBulk] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Load dropdown data
  useEffect(() => {
    const loadDropdowns = async () => {
      const [c, b, u, w] = await Promise.all([
        getCategories(),
        getBrands(),
        getUnits(),
        getWarranties(),
      ]);
      setCategoriesOpts(c);
      setBrands(b);
      setUnits(u);
      setWarranties(w);
    };
    loadDropdowns();
  }, []);

  // Initialize feather icons
  useEffect(() => {
    if (typeof (window as any).feather !== 'undefined') {
      (window as any).feather.replace();
    }
  });

  // Auto-generate slug from product name
  useEffect(() => {
    if (form.productName) {
      const slug = form.productName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      setForm((prev) => ({ ...prev, slug }));
    }
  }, [form.productName]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      setForm((prev) => ({ ...prev, [name]: value }));
    },
    []
  );

  const generateSKU = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let sku = 'PT';
    for (let i = 0; i < 6; i++) sku += chars.charAt(Math.floor(Math.random() * chars.length));
    setForm((prev) => ({ ...prev, sku }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const newFiles = Array.from(files);
    setImageFiles((prev) => [...prev, ...newFiles]);
    newFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreviews((prev) => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
    // Reset input so re-selecting same file works
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddCategory = () => {
    if (newCategoryName.trim()) {
      setCategoriesOpts((prev) => [
        ...prev,
        { value: newCategoryName.toLowerCase().replace(/\s+/g, '-'), label: newCategoryName },
      ]);
      setForm((prev) => ({ ...prev, category: newCategoryName.toLowerCase().replace(/\s+/g, '-') }));
      setNewCategoryName('');
      setShowCategoryModal(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      const created = await createProduct({
        ...form,
        quantity: 0, // stock comes only from Stock In
        price: 0, // the purchase and sale price are entered at Stock In
        discountType: discountOn ? (form.discountType || 'fixed') : '',
        discountValue: discountOn ? Number(form.discountValue) || 0 : 0,
        quantityAlert: Math.max(0, Math.floor(Number(form.quantityAlert) || 0)),
        // taxes go as a JSON list; the backend works out the amounts on the price
        taxesJson: JSON.stringify(cleanTaxes(taxes, 0)),
        images: imageFiles,
        isMobileDevice: false, // phones are added with Mobile Stock In
      });

      if (modal) {
        onCreated?.(created);
        return;
      }
      setSuccess(true);
      setTimeout(() => navigate('/product-list'), 1500);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to create product. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // in a popup the form sits in a modal; on its own page it has the page header
  const wrap = (content: React.ReactNode) => !modal ? content : (
    <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex={-1}>
      <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Create Product</h5>
            <button type="button" className="btn-close" onClick={onClose} aria-label="Close"></button>
          </div>
          <div className="modal-body">{content}</div>
        </div>
      </div>
    </div>
  );

  return wrap(
    <>
      {/* Page Header */}
      {!modal && (
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">Create Product</h4>
            <h6>A new accessory product (phones come in with Mobile Stock In)</h6>
          </div>
        </div>
        <div className="page-btn mt-0 d-flex gap-2">
          <button type="button" className="btn btn-primary bulk-add-btn" onClick={() => setShowBulk(true)}>
            <i className="ti ti-file-spreadsheet me-1"></i>Bulk Add
          </button>
          <Link to="/product-list" className="btn btn-secondary">
            <i data-feather="arrow-left" className="me-2"></i>Back to Product
          </Link>
        </div>
      </div>
      )}

      {/* Status Messages */}
      {error && (
        <div className="alert alert-danger alert-dismissible fade show" role="alert">
          <strong>Error!</strong> {error}
          <button type="button" className="btn-close" onClick={() => setError(null)}></button>
        </div>
      )}
      {success && (
        <div className="alert alert-success alert-dismissible fade show" role="alert">
          <strong>Success!</strong> Product created successfully. Redirecting...
          <button type="button" className="btn-close" onClick={() => setSuccess(false)}></button>
        </div>
      )}

      {/* Form: accessories only (a phone is added by Mobile Stock In, one unit per IMEI) */}
      <form onSubmit={handleSubmit} className="add-product-form">
        <div className={modal ? '' : 'card mb-3'}>
          <div className={modal ? '' : 'card-body'}>
            <div className="alert alert-light border py-2 mb-3 small">
              <i className="ti ti-info-circle me-1" />
              For accessories. The product starts with no stock and no price: add them with{' '}
              <Link to="/accessory-stock-in">Accessories Stock In</Link>. Phones are added with{' '}
              <Link to="/mobile-stock-in">Mobile Stock In</Link>.
            </div>

            <div className="row g-3">
              {isVisible('productName') && (
                <div className="col-md-6">
                  <label className="form-label mb-1">Product Name</label>
                  <input type="text" className="form-control" name="productName" value={form.productName} onChange={handleChange} placeholder="e.g. Anker 20W USB-C charger" />
                </div>
              )}
              {isVisible('sku') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">SKU</label>
                  <div className="input-group">
                    <input type="text" className="form-control" name="sku" value={form.sku} onChange={handleChange} />
                    <button type="button" className="btn btn-outline-primary" onClick={generateSKU}>Generate</button>
                  </div>
                </div>
              )}
              {isVisible('slug') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">Link name <small className="text-muted">(filled in for you)</small></label>
                  <input type="text" className="form-control" name="slug" value={form.slug} onChange={handleChange} />
                </div>
              )}

              {isVisible('category') && (
                <div className="col-md-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label mb-0">Category</label>
                    <a href="#" className="small" onClick={(e) => { e.preventDefault(); setShowCategoryModal(true); }}>Add New</a>
                  </div>
                  <select className="form-select" name="category" value={form.category} onChange={handleChange}>
                    <option value="">Select</option>
                    {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              )}
              {isVisible('brand') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">Brand</label>
                  <select className="form-select" name="brand" value={form.brand} onChange={handleChange}>
                    <option value="">Select</option>
                    {brands.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </select>
                </div>
              )}
              {isVisible('unit') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">Unit</label>
                  <select className="form-select" name="unit" value={form.unit} onChange={handleChange}>
                    <option value="">Select</option>
                    {units.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                  </select>
                </div>
              )}
              <div className="col-md-3">
                <label className="form-label mb-1">Warranty</label>
                <select className="form-select" name="warranty" value={form.warranty} onChange={handleChange}>
                  <option value="">None</option>
                  {warranties.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </select>
                {warranties.length === 0 && <small className="text-muted">Add warranties in <Link to="/warranty">Warranties</Link>.</small>}
              </div>

              {isVisible('color') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">Color</label>
                  <input type="text" className="form-control" name="color" maxLength={100} placeholder="e.g. White, Black" value={form.color} onChange={handleChange} />
                </div>
              )}
              {isVisible('model') && (
                <div className="col-md-3">
                  <label className="form-label mb-1">Model</label>
                  <input type="text" className="form-control" name="model" maxLength={150} placeholder="e.g. A2305" value={form.model} onChange={handleChange} />
                </div>
              )}
              {isVisible('description') && (
                <div className="col-md-6">
                  <label className="form-label mb-1">Description <small className="text-muted">(max 60 words)</small></label>
                  <textarea className="form-control" rows={2} name="description" value={form.description} onChange={handleChange} placeholder="Enter product description..."></textarea>
                </div>
              )}

              <div className="col-12">
                <label className="form-label mb-1">Images</label>
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <label className="border rounded d-flex flex-column align-items-center justify-content-center text-muted mb-0" style={{ width: 84, height: 84, borderStyle: 'dashed', cursor: 'pointer' }}>
                    <input type="file" ref={fileInputRef} accept="image/*" multiple onChange={handleImageUpload} className="d-none" />
                    <i className="ti ti-photo-plus fs-4"></i>
                    <small>Add</small>
                  </label>
                  {imagePreviews.map((preview, idx) => (
                    <div key={idx} className="position-relative border rounded" style={{ width: 84, height: 84 }}>
                      <img src={preview} alt={`Preview ${idx + 1}`} className="w-100 h-100 rounded" style={{ objectFit: 'cover' }} />
                      <button type="button" className="btn btn-sm btn-danger position-absolute top-0 end-0 p-0 px-1 lh-1" onClick={() => removeImage(idx)} aria-label="Remove image">&times;</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className={modal ? 'd-flex justify-content-end gap-2 mt-3' : 'card-footer bg-white d-flex justify-content-end gap-2'} style={modal ? undefined : { paddingRight: 80 }}>
            {modal
              ? <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              : <Link to="/product-list" className="btn btn-secondary">Cancel</Link>}
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? <><span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Saving...</> : 'Add Product'}
            </button>
          </div>
        </div>
      </form>

      {showBulk && (
        <BulkAddProducts onClose={() => setShowBulk(false)} onAdded={() => navigate('/product-list')} />
      )}

      {/* Add Category Modal */}
      {showCategoryModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex={-1}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <div className="page-title">
                  <h4>Add Category</h4>
                </div>
                <button type="button" className="close" onClick={() => setShowCategoryModal(false)} aria-label="Close">
                  <span aria-hidden="true">&times;</span>
                </button>
              </div>
              <div className="modal-body">
                <label className="form-label">Category<span className="ms-1 text-danger">*</span></label>
                <input
                  type="text"
                  className="form-control"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Enter category name"
                  autoFocus
                />
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn me-2 btn-secondary fs-13 fw-medium p-2 px-3 shadow-none"
                  onClick={() => setShowCategoryModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary text-white fs-13 fw-medium p-2 px-3"
                  onClick={handleAddCategory}
                >
                  Submit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AddProduct;
