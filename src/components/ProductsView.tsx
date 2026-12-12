import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Package,
  Pill,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  OperationType,
  buildFirestoreErrorInfo,
  db,
  formatErrorForUser,
  handleFirestoreError,
} from '../lib/firebase';
import {
  PRODUCT_CATEGORIES,
  Product,
  ProductFormValues,
  buildSearchTokens,
  formatINR,
  normalizeProduct,
} from '../types/pharmacy';
import { ProductFormModal } from './ProductFormModal';
import { EmptyState, ErrorBanner, LoadingState } from './StateViews';

const PAGE_SIZE = 20;

function ProductThumb({ imageUrl, name }: { imageUrl?: string; name: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imageUrl || imgFailed) {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
        <Pill className="w-7 h-7" />
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
    />
  );
}

export function ProductsView() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [rxFilter, setRxFilter] = useState<'all' | 'rx' | 'otc'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'low' | 'out'>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newProductId, setNewProductId] = useState('');

  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const path = 'products';
    try {
      const q = query(collection(db, path), limit(500));
      const snap = await getDocs(q);
      const list = snap.docs.map((d) =>
        normalizeProduct(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => {
        const toMs = (v: unknown) => {
          if (!v) return 0;
          if (v instanceof Date) return v.getTime();
          if (
            typeof v === 'object' &&
            v !== null &&
            'toMillis' in v &&
            typeof (v as { toMillis: () => number }).toMillis === 'function'
          ) {
            return (v as { toMillis: () => number }).toMillis();
          }
          return 0;
        };
        const diff = toMs(b.updatedAt ?? b.createdAt) - toMs(a.updatedAt ?? a.createdAt);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
      setProducts(list);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      setLoadError(formatErrorForUser(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.brand} ${p.genericName} ${p.composition} ${p.category} ${p.sku} ${p.manufacturer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (rxFilter === 'rx' && !p.requiresPrescription) return false;
      if (rxFilter === 'otc' && p.requiresPrescription) return false;
      if (stockFilter === 'in' && p.stock <= 0) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > 10)) return false;
      if (stockFilter === 'out' && p.stock !== 0) return false;
      if (activeFilter === 'active' && !p.active) return false;
      if (activeFilter === 'inactive' && p.active) return false;
      return true;
    });
  }, [products, searchQuery, selectedCategory, rxFilter, stockFilter, activeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedCategory, rxFilter, stockFilter, activeFilter]);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, safePage]);

  const openAddModal = () => {
    const generatedId = doc(collection(db, 'products')).id;
    setNewProductId(generatedId);
    setEditingProduct(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setNewProductId('');
    setModalOpen(true);
  };

  const handleSaveProduct = async (
    values: ProductFormValues,
    productId: string,
    isEdit: boolean
  ) => {
    setActionError(null);
    const path = `products/${productId}`;

    const productDoc = {
      id: productId,
      sku: values.sku,
      name: values.name,
      nameLower: values.name.toLowerCase(),
      brand: values.brand,
      composition: values.composition,
      genericName: values.genericName,
      category: values.category,
      description: values.description,
      dosage: values.dosage,
      manufacturer: values.manufacturer,
      price: Number(values.price),
      mrp: Number(values.mrp),
      stock: Number(values.stock),
      requiresPrescription: values.requiresPrescription,
      imageUrl: values.imageUrl,
      active: values.active,
      isSample: values.isSample,
      searchTokens: buildSearchTokens(values.name, values.brand),
      updatedAt: serverTimestamp(),
    };

    const hasValidCreatedAt =
      editingProduct?.createdAt &&
      typeof editingProduct.createdAt === 'object' &&
      'toDate' in editingProduct.createdAt;

    try {
      if (isEdit) {
        await updateDoc(
          doc(db, 'products', productId),
          hasValidCreatedAt
            ? productDoc
            : { ...productDoc, createdAt: serverTimestamp() }
        );
      } else {
        await setDoc(doc(db, 'products', productId), {
          ...productDoc,
          createdAt: serverTimestamp(),
        });
      }
      await fetchProducts();
    } catch (error) {
      handleFirestoreError(
        error,
        isEdit ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deletingProduct) return;
    setDeletingBusy(true);
    setActionError(null);
    const path = `products/${deletingProduct.id}`;

    try {
      await deleteDoc(doc(db, 'products', deletingProduct.id));
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      setDeletingProduct(null);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Section Header + Primary Add CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Products Inventory</h2>
          <p className="text-sm text-slate-500 tabular-nums">
            {products.length} total items · 20 per page
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchProducts()}
            disabled={loading}
            aria-label="Refresh products"
            className="min-h-[48px] min-w-[48px] px-3.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline text-sm">Refresh</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="flex-1 sm:flex-initial min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors active:scale-[0.99] whitespace-nowrap"
          >
            <Plus className="w-5 h-5" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Search and Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, brand, generic salt, SKU, or category..."
            aria-label="Search products"
            className="w-full min-h-[48px] pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Category Dropdown */}
          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="min-h-[44px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="all">All Categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Stock status select */}
          <select
            aria-label="Filter by stock"
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as 'all' | 'in' | 'low' | 'out')}
            className="min-h-[44px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="all">All Stock Levels</option>
            <option value="in">In Stock (&gt; 0)</option>
            <option value="low">Low Stock (1–10)</option>
            <option value="out">Out of Stock (0)</option>
          </select>

          {/* Active status select */}
          <select
            aria-label="Filter by visibility"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="min-h-[44px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="all">All Visibility</option>
            <option value="active">Active in Shop</option>
            <option value="inactive">Hidden (Inactive)</option>
          </select>

          {/* Rx Segmented Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'rx', label: 'Rx' },
                { id: 'otc', label: 'OTC' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRxFilter(tab.id)}
                className={`min-h-[36px] px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  rxFilter === tab.id
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Action Error */}
      {actionError && (
        <ErrorBanner
          title="Product action failed"
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      )}

      {/* Loading / Load Error / Empty / List */}
      {loading ? (
        <LoadingState label="Loading pharmacy catalog..." />
      ) : loadError ? (
        <ErrorBanner
          title="Could not load products"
          message={loadError}
          onRetry={() => void fetchProducts()}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="w-6 h-6" />}
          title={products.length === 0 ? 'No products in catalog yet' : 'No matching products'}
          description={
            products.length === 0
              ? 'Add your first medicine or healthcare product to sync with Techno Pharmacy.'
              : 'Try clearing your search or changing the category and stock filters.'
          }
          action={
            products.length === 0 ? (
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[48px] px-6 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm rounded-xl inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-5 h-5" />
                <span>Add First Product</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setRxFilter('all');
                  setStockFilter('all');
                  setActiveFilter('all');
                }}
                className="min-h-[44px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl transition-colors"
              >
                Clear Filters
              </button>
            )
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {paginatedProducts.map((product) => {
              const outOfStock = product.stock === 0;
              const lowStock = product.stock > 0 && product.stock <= 10;
              return (
                <article
                  key={product.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3.5">
                    <ProductThumb imageUrl={product.imageUrl} name={product.name} />

                    <div className="flex-1 min-w-0">
                      <h3 className="text-base font-bold text-slate-900 leading-snug line-clamp-2">
                        {product.name}
                      </h3>

                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        {product.brand && (
                          <>
                            <span className="font-medium text-slate-700">{product.brand}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            product.requiresPrescription
                              ? 'font-semibold text-amber-800'
                              : 'text-slate-500'
                          }
                        >
                          {product.requiresPrescription ? 'Rx Required' : 'OTC'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            product.active
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-slate-500'
                          }
                        >
                          {product.active ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      {(product.genericName || product.dosage || product.sku) && (
                        <p className="mt-1 text-xs text-slate-500 truncate">
                          {[product.genericName, product.dosage, product.sku ? `SKU: ${product.sku}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}

                      {product.description && (
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                          {product.description}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-base font-bold text-emerald-800 tabular-nums">
                          {formatINR(product.price)}
                        </span>
                        {product.mrp > product.price && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            MRP {formatINR(product.mrp)}
                          </span>
                        )}
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            outOfStock
                              ? 'text-red-700'
                              : lowStock
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {outOfStock ? 'Out of stock' : `${product.stock} in stock`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="min-h-[44px] px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingProduct(product)}
                      className="min-h-[44px] px-4 py-2 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* 20 per page Pagination Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-600 tabular-nums">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredProducts.length)} of{' '}
              {filteredProducts.length} products (Page {safePage} of {totalPages})
            </p>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-45 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-45 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Modal */}
      <ProductFormModal
        open={modalOpen}
        editingProduct={editingProduct}
        productIdForNew={newProductId}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveProduct}
      />

      {/* Delete Confirmation Modal */}
      {deletingProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Delete Product?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              This will permanently remove <span className="font-semibold text-slate-900">{deletingProduct.name}</span> from the shared Techno Pharmacy catalog.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingProduct(null)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void confirmDeleteProduct()}
                className="min-h-[48px] px-4 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {deletingBusy ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
