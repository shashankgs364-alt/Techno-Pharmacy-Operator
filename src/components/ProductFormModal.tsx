import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { formatErrorForUser } from '../lib/firebase';
import {
  PRODUCT_CATEGORIES,
  Product,
  ProductFormValues,
  VALIDATION_LIMITS,
} from '../types/pharmacy';

interface ProductFormModalProps {
  open: boolean;
  editingProduct: Product | null;
  productIdForNew: string;
  onClose: () => void;
  onSave: (values: ProductFormValues, productId: string, isEdit: boolean) => Promise<void>;
}

const DEFAULT_CATEGORY = PRODUCT_CATEGORIES[0];

async function compressImageToJpegDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected image file.'));
      image.src = objectUrl;
    });

    const sourceWidth = img.naturalWidth || img.width;
    const sourceHeight = img.naturalHeight || img.height;
    if (!sourceWidth || !sourceHeight) {
      throw new Error('Selected image has invalid dimensions.');
    }

    const maxWidth = 300;
    const targetWidth = Math.min(maxWidth, sourceWidth);
    const targetHeight = Math.max(1, Math.round((sourceHeight * targetWidth) / sourceWidth));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is not supported in this browser.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    return canvas.toDataURL('image/jpeg', 0.7);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function buildEmptyForm(productId: string): ProductFormValues {
  return {
    sku: `TP-${productId.slice(0, 6).toUpperCase()}`,
    name: '',
    brand: '',
    composition: '',
    genericName: '',
    category: DEFAULT_CATEGORY,
    description: '',
    dosage: '',
    manufacturer: '',
    price: '',
    mrp: '',
    stock: '10',
    requiresPrescription: false,
    imageUrl: '',
    active: true,
    isSample: false,
  };
}

export function ProductFormModal({
  open,
  editingProduct,
  productIdForNew,
  onClose,
  onSave,
}: ProductFormModalProps) {
  const [form, setForm] = useState<ProductFormValues>(() => buildEmptyForm(productIdForNew));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const targetProductId = editingProduct?.id ?? productIdForNew;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setProcessingImage(false);
    if (editingProduct) {
      const matchedCategory = PRODUCT_CATEGORIES.includes(
        editingProduct.category as (typeof PRODUCT_CATEGORIES)[number]
      )
        ? editingProduct.category
        : DEFAULT_CATEGORY;
      setForm({
        sku: editingProduct.sku || `TP-${editingProduct.id.slice(0, 6).toUpperCase()}`,
        name: editingProduct.name,
        brand: editingProduct.brand,
        composition: editingProduct.composition,
        genericName: editingProduct.genericName,
        category: matchedCategory,
        description: editingProduct.description,
        dosage: editingProduct.dosage,
        manufacturer: editingProduct.manufacturer,
        price: String(editingProduct.price),
        mrp: String(editingProduct.mrp),
        stock: String(editingProduct.stock),
        requiresPrescription: editingProduct.requiresPrescription,
        imageUrl: editingProduct.imageUrl ?? '',
        active: editingProduct.active,
        isSample: editingProduct.isSample,
      });
    } else {
      setForm(buildEmptyForm(productIdForNew));
    }
  }, [open, editingProduct, productIdForNew]);

  if (!open) return null;

  const handleImageFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Image file must be under 15 MB.');
      return;
    }

    setProcessingImage(true);
    try {
      const dataUrl = await compressImageToJpegDataUrl(file);
      if (dataUrl.length > VALIDATION_LIMITS.IMAGE_URL_MAX) {
        setError('Compressed image is still too large for Firestore. Please choose a simpler photo.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        imageUrl: dataUrl,
      }));
    } catch (imgErr) {
      setError(formatErrorForUser(imgErr));
    } finally {
      setProcessingImage(false);
    }
  };

  const handleRemovePhoto = () => {
    setForm((prev) => ({ ...prev, imageUrl: '' }));
  };

  const validateAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const sku = form.sku.trim() || `TP-${targetProductId.slice(0, 6).toUpperCase()}`;
    const name = form.name.trim();
    const brand = form.brand.trim();
    const composition = form.composition.trim();
    const genericName = form.genericName.trim();
    const category = form.category.trim();
    const description = form.description.trim();
    const dosage = form.dosage.trim();
    const manufacturer = form.manufacturer.trim();
    const imageUrl = form.imageUrl.trim();
    const price = Number(form.price);
    const mrp = Number(form.mrp);
    const stock = Number(form.stock);

    if (!name || name.length > VALIDATION_LIMITS.NAME_MAX) {
      setError(`Product name is required (max ${VALIDATION_LIMITS.NAME_MAX} characters).`);
      return;
    }
    if (!brand || brand.length > VALIDATION_LIMITS.BRAND_MAX) {
      setError(`Brand is required (max ${VALIDATION_LIMITS.BRAND_MAX} characters).`);
      return;
    }
    if (!PRODUCT_CATEGORIES.includes(category as (typeof PRODUCT_CATEGORIES)[number])) {
      setError('Please select a valid category from the dropdown.');
      return;
    }
    if (sku.length > VALIDATION_LIMITS.SKU_MAX) {
      setError(`SKU cannot exceed ${VALIDATION_LIMITS.SKU_MAX} characters.`);
      return;
    }
    if (composition.length > VALIDATION_LIMITS.COMPOSITION_MAX) {
      setError(`Composition cannot exceed ${VALIDATION_LIMITS.COMPOSITION_MAX} characters.`);
      return;
    }
    if (genericName.length > VALIDATION_LIMITS.GENERIC_NAME_MAX) {
      setError(`Generic name cannot exceed ${VALIDATION_LIMITS.GENERIC_NAME_MAX} characters.`);
      return;
    }
    if (dosage.length > VALIDATION_LIMITS.DOSAGE_MAX) {
      setError(`Dosage cannot exceed ${VALIDATION_LIMITS.DOSAGE_MAX} characters.`);
      return;
    }
    if (manufacturer.length > VALIDATION_LIMITS.MANUFACTURER_MAX) {
      setError(`Manufacturer cannot exceed ${VALIDATION_LIMITS.MANUFACTURER_MAX} characters.`);
      return;
    }
    if (description.length > VALIDATION_LIMITS.DESCRIPTION_MAX) {
      setError(`Description cannot exceed ${VALIDATION_LIMITS.DESCRIPTION_MAX} characters.`);
      return;
    }
    if (imageUrl.length > VALIDATION_LIMITS.IMAGE_URL_MAX) {
      setError('Image URL / Base64 data is too long to save in Firestore.');
      return;
    }
    if (!Number.isFinite(price) || price < 0 || price > VALIDATION_LIMITS.PRICE_MAX) {
      setError('Enter a valid selling price in ₹ (0 or greater).');
      return;
    }
    if (!Number.isFinite(mrp) || mrp < 0 || mrp > VALIDATION_LIMITS.MRP_MAX) {
      setError('Enter a valid MRP in ₹ (0 or greater).');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > VALIDATION_LIMITS.STOCK_MAX) {
      setError('Stock must be a whole number (0 or greater).');
      return;
    }
    if (processingImage) {
      setError('Please wait for the photo compression to finish.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          ...form,
          sku,
          name,
          brand,
          composition,
          genericName,
          category,
          description,
          dosage,
          manufacturer,
          imageUrl,
          price: String(price),
          mrp: String(mrp),
          stock: String(stock),
        },
        targetProductId,
        Boolean(editingProduct)
      );
      onClose();
    } catch (saveErr) {
      setError(formatErrorForUser(saveErr));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 id="product-modal-title" className="text-lg font-bold text-slate-900">
            {editingProduct ? 'Edit Product' : 'Add Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product form"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={validateAndSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Photo Capture / Gallery Compression + Optional Image URL */}
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-2">
              Product Photo
            </label>
            <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/70 space-y-3">
              {form.imageUrl ? (
                <div className="flex items-center gap-4">
                  <img
                    src={form.imageUrl}
                    alt={form.name || 'Product preview'}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800">
                      {form.imageUrl.startsWith('data:image/')
                        ? 'Compressed JPEG photo ready'
                        : 'Image URL attached'}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      Saved directly in Firestore for Techno Pharmacy
                    </p>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="mt-2 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Photo</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Take a photo or choose one from your gallery (automatically compressed to 300px JPEG), or paste an image URL below.
                </p>
              )}

              {processingImage && (
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Compressing photo to JPEG...</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    void handleImageFileSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleImageFileSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Camera className="w-4 h-4 text-emerald-700" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4 text-emerald-700" />
                  <span>Gallery</span>
                </button>
              </div>

              <div>
                <label htmlFor="prod-image-url" className="block text-xs font-semibold text-slate-700 mb-1">
                  Image URL (Optional)
                </label>
                <input
                  id="prod-image-url"
                  type="text"
                  inputMode="url"
                  maxLength={VALIDATION_LIMITS.IMAGE_URL_MAX}
                  value={form.imageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder="https://example.com/medicine.jpg"
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Product Name */}
          <div>
            <label htmlFor="prod-name" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Product Name
            </label>
            <input
              id="prod-name"
              type="text"
              required
              maxLength={VALIDATION_LIMITS.NAME_MAX}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Dolo 650 Tablet (Strip of 15)"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          {/* Brand & Category Dropdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-brand" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Brand
              </label>
              <input
                id="prod-brand"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.BRAND_MAX}
                value={form.brand}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                placeholder="e.g. Dolo / Micro Labs"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="prod-category" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Category
              </label>
              <select
                id="prod-category"
                required
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SKU & Manufacturer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-sku" className="block text-sm font-semibold text-slate-800 mb-1.5">
                SKU
              </label>
              <input
                id="prod-sku"
                type="text"
                maxLength={VALIDATION_LIMITS.SKU_MAX}
                value={form.sku}
                onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))}
                placeholder="e.g. TP-DOLO650"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 font-mono-num placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="prod-manufacturer" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Manufacturer
              </label>
              <input
                id="prod-manufacturer"
                type="text"
                maxLength={VALIDATION_LIMITS.MANUFACTURER_MAX}
                value={form.manufacturer}
                onChange={(e) => setForm((p) => ({ ...p, manufacturer: e.target.value }))}
                placeholder="e.g. Micro Labs Ltd"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Generic Name & Dosage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-generic" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Generic Name
              </label>
              <input
                id="prod-generic"
                type="text"
                maxLength={VALIDATION_LIMITS.GENERIC_NAME_MAX}
                value={form.genericName}
                onChange={(e) => setForm((p) => ({ ...p, genericName: e.target.value }))}
                placeholder="e.g. Paracetamol"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="prod-dosage" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Dosage / Pack Size
              </label>
              <input
                id="prod-dosage"
                type="text"
                maxLength={VALIDATION_LIMITS.DOSAGE_MAX}
                value={form.dosage}
                onChange={(e) => setForm((p) => ({ ...p, dosage: e.target.value }))}
                placeholder="e.g. 650 mg · 15 Tablets"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Composition */}
          <div>
            <label htmlFor="prod-composition" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Composition
            </label>
            <input
              id="prod-composition"
              type="text"
              maxLength={VALIDATION_LIMITS.COMPOSITION_MAX}
              value={form.composition}
              onChange={(e) => setForm((p) => ({ ...p, composition: e.target.value }))}
              placeholder="e.g. Paracetamol IP (650mg)"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          {/* Price, MRP, Stock */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="prod-price" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Price (₹)
              </label>
              <input
                id="prod-price"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                max={VALIDATION_LIMITS.PRICE_MAX}
                required
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder="0"
                className="w-full min-h-[48px] px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="prod-mrp" className="block text-sm font-semibold text-slate-800 mb-1.5">
                MRP (₹)
              </label>
              <input
                id="prod-mrp"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                max={VALIDATION_LIMITS.MRP_MAX}
                required
                value={form.mrp}
                onChange={(e) => setForm((p) => ({ ...p, mrp: e.target.value }))}
                placeholder="0"
                className="w-full min-h-[48px] px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="prod-stock" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Stock
              </label>
              <input
                id="prod-stock"
                type="number"
                inputMode="numeric"
                step="1"
                min="0"
                max={VALIDATION_LIMITS.STOCK_MAX}
                required
                value={form.stock}
                onChange={(e) => setForm((p) => ({ ...p, stock: e.target.value }))}
                placeholder="0"
                className="w-full min-h-[48px] px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="prod-desc" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Description
            </label>
            <textarea
              id="prod-desc"
              rows={3}
              maxLength={VALIDATION_LIMITS.DESCRIPTION_MAX}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Indications, storage instructions, or customer notes..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          {/* Toggles: Requires Prescription & Active */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, requiresPrescription: !p.requiresPrescription }))
              }
              aria-pressed={form.requiresPrescription}
              className={`min-h-[54px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                form.requiresPrescription
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              <div className="text-left">
                <div className="text-sm font-semibold">Requires Rx</div>
                <div className="text-xs text-slate-500">Prescription needed</div>
              </div>
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  form.requiresPrescription
                    ? 'bg-amber-700 text-white'
                    : 'bg-slate-100 border border-slate-300 text-transparent'
                }`}
              >
                <Check className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, active: !p.active }))}
              aria-pressed={form.active}
              className={`min-h-[54px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                form.active
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              <div className="text-left">
                <div className="text-sm font-semibold">Active in Shop</div>
                <div className="text-xs text-slate-500">
                  {form.active ? 'Visible to customers' : 'Hidden from customers'}
                </div>
              </div>
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  form.active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 border border-slate-300 text-transparent'
                }`}
              >
                <Check className="w-4 h-4" />
              </div>
            </button>
          </div>

          {/* Footer Submit Actions */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="flex-1 min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              {saving ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{editingProduct ? 'Save Changes' : 'Add Product'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
