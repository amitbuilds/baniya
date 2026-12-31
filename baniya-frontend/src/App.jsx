import { useState, useRef, useEffect } from "react";
import {
  Bell,
  Wallet,
  Box,
  Clock,
  ShoppingCart,
  PlusCircle,
  Upload,
  PackagePlus,
  Receipt,
  Home,
  Menu,
} from "lucide-react";
import { GoogleLogin, googleLogout } from "@react-oauth/google";
import { jwtDecode } from "jwt-decode";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8080";

export default function App() {
  const [tab, setTab] = useState("Home");

  // Google Auth state
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("smartshop_user");
    return saved ? JSON.parse(saved) : null;
  });
  const [idToken, setIdToken] = useState(
    () => localStorage.getItem("smartshop_token") || ""
  );

  // Backend connection status
  const [backendStatus, setBackendStatus] = useState("Checking backend...");

  // Saved invoices from PostgreSQL
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  // Live stock products from PostgreSQL
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState("PURCHASE"); // "PURCHASE" or "SALE"
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [extractedData, setExtractedData] = useState(null);

  // Two-step Review & Confirm state
  const [draftInvoice, setDraftInvoice] = useState(null);
  const [savingConfirm, setSavingConfirm] = useState(false);

  const fileInputRef = useRef(null);

  const handleGoogleSuccess = async (credentialResponse) => {
    const googleToken = credentialResponse.credential;
    const decoded = jwtDecode(googleToken);

    try {
      const response = await fetch(`${API_BASE}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: googleToken }),
      });

      if (!response.ok) {
        throw new Error("Failed to authenticate with server");
      }

      const data = await response.json();
      const userData = {
        name: decoded.name,
        email: data.email || decoded.email,
        picture: decoded.picture,
      };

      setUser(userData);
      setIdToken(data.token); // 30-day JWT from your backend
      localStorage.setItem("smartshop_user", JSON.stringify(userData));
      localStorage.setItem("smartshop_token", data.token);
    } catch (error) {
      console.error("Login error:", error);
      alert("Sign-in failed on server. Please try again.");
    }
  };

  const handleLogout = () => {
    googleLogout();
    setUser(null);
    setIdToken("");
    setInvoices([]);
    setProducts([]);
    localStorage.removeItem("smartshop_user");
    localStorage.removeItem("smartshop_token");
  };

  const fetchInvoices = async () => {
    if (!idToken) return;
    setLoadingInvoices(true);
    try {
      const response = await fetch(`${API_BASE}/api/invoices`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!response.ok) throw new Error("Failed to fetch invoices");
      const data = await response.json();
      setInvoices(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error fetching invoices:", error);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const fetchProducts = async () => {
    if (!idToken) return;
    setLoadingProducts(true);
    try {
      const response = await fetch(`${API_BASE}/api/invoices/products`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!response.ok) throw new Error("Failed to fetch products");
      const data = await response.json();
      setProducts(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error fetching products:", error);
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    fetch(`${API_BASE}/api/hello`)
      .then((response) => {
        if (!response.ok) throw new Error("Backend connection failed");
        return response.text();
      })
      .then(() => {
        setBackendStatus("Backend connected");
        if (idToken) {
          fetchInvoices();
          fetchProducts();
        }
      })
      .catch(() => setBackendStatus("Backend not connected"));
  }, [idToken]);

  // Show Login Screen if user is not signed in
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-black px-6 text-white">
        <h1 className="text-3xl font-bold">SmartShop</h1>
        <p className="mt-2 text-center text-sm text-gray-400">
          Sign in with Google to manage your bills &amp; live stock
        </p>
        <div className="mt-8">
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={() => alert("Google Sign-In failed. Please try again.")}
            theme="filled_black"
            shape="pill"
          />
        </div>
      </div>
    );
  }

  const navItems = [
    { label: "Home", icon: Home },
    { label: "Stock", icon: Box },
    { label: "Sales", icon: PlusCircle },
    { label: "Bills", icon: Receipt },
    { label: "More", icon: Menu },
  ];

  const openUploadModal = (type) => {
    setInvoiceType(type);
    setSelectedFile(null);
    setPreviewUrl("");
    setUploadMessage("");
    setUploadSuccess(false);
    setExtractedData(null);
    setDraftInvoice(null);
    setIsUploadOpen(true);
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file (JPG or PNG).");
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
    setPreviewUrl("");
    setUploadMessage("");
    setUploadSuccess(false);
    setExtractedData(null);
    setDraftInvoice(null);

    const reader = new FileReader();
    reader.onload = () => setPreviewUrl(reader.result);
    reader.readAsDataURL(file);
  };

  // Step 1: Scan invoice with Gemini WITHOUT saving to DB yet
  const handleInvoiceScan = async () => {
    if (!selectedFile) {
      setUploadMessage("Please select an invoice image first.");
      setUploadSuccess(false);
      return;
    }

    setUploading(true);
    setUploadMessage("");
    setUploadSuccess(false);
    setExtractedData(null);
    setDraftInvoice(null);

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("invoiceType", invoiceType);

    try {
      const response = await fetch(`${API_BASE}/api/invoices/scan`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      const responseText = await response.text();
      let result = {};

      if (responseText) {
        try {
          result = JSON.parse(responseText);
        } catch {
          result = { message: responseText };
        }
      }

      if (!response.ok) {
        throw new Error(
          result.error ||
            result.message ||
            `Server returned error ${response.status}`
        );
      }

      setDraftInvoice(result);
      setUploadSuccess(true);
      setUploadMessage(
        "Review the details below, then click Confirm & Update Stock."
      );
    } catch (error) {
      console.error("Invoice scan error:", error);
      setUploadSuccess(false);
      setUploadMessage(
        error.message === "Failed to fetch"
          ? "Could not reach the server. Check that Spring Boot is running."
          : `Scan failed: ${error.message}`
      );
    } finally {
      setUploading(false);
    }
  };

  // Step 2: Confirm reviewed invoice & update live stock in PostgreSQL
  const handleConfirmSave = async () => {
    if (!draftInvoice) return;
    setSavingConfirm(true);
    setUploadMessage("");

    try {
      const response = await fetch(`${API_BASE}/api/invoices/confirm`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(draftInvoice),
      });

      const responseText = await response.text();
      let saved = {};

      if (responseText) {
        try {
          saved = JSON.parse(responseText);
        } catch {
          saved = { message: responseText };
        }
      }

      if (!response.ok) {
        throw new Error(
          saved.error ||
            saved.message ||
            `Server returned error ${response.status}`
        );
      }

      setExtractedData(saved);
      setDraftInvoice(null);
      setUploadSuccess(true);
      setUploadMessage(
        `${saved.invoiceType === "PURCHASE" ? "Purchase" : "Sale"} saved & stock updated!`
      );
      fetchInvoices();
      fetchProducts();
    } catch (error) {
      console.error("Confirm save error:", error);
      setUploadSuccess(false);
      setUploadMessage(`Save failed: ${error.message}`);
    } finally {
      setSavingConfirm(false);
    }
  };

  const updateDraftItem = (index, field, value) => {
    setDraftInvoice((prev) => {
      const items = [...(prev.items || [])];
      items[index] = {
        ...items[index],
        [field]:
          field === "quantity" || field === "unitPrice" || field === "total"
            ? Number(value) || 0
            : value,
      };
      return { ...prev, items };
    });
  };

  const closeUpload = () => {
    if (uploading || savingConfirm) return;

    setIsUploadOpen(false);
    setSelectedFile(null);
    setPreviewUrl("");
    setUploadMessage("");
    setUploadSuccess(false);
    setExtractedData(null);
    setDraftInvoice(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Quick stats from real DB data
  const totalSales = invoices
    .filter((inv) => inv.invoiceType === "SALE")
    .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);

  const lowStockCount = products.filter(
    (p) => (Number(p.stockQuantity) || 0) <= 5
  ).length;

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="mx-auto max-w-sm px-4 pt-4 pb-24">
        {/* HOME SCREEN */}
        {tab === "Home" && (
          <>
            <header className="flex items-start justify-between">
              <div>
                <h1 className="text-lg font-bold">SmartShop</h1>
                <p className="text-xs text-gray-400">
                  Good morning, {user.name}
                </p>
                <p
                  className={`mt-1 text-[10px] ${
                    backendStatus === "Backend connected"
                      ? "text-green-500"
                      : "text-orange-400"
                  }`}
                >
                  {backendStatus}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-gray-800 px-2 py-1 text-[10px] text-gray-400 hover:text-white"
                >
                  Logout
                </button>
                <Bell size={20} strokeWidth={1.5} />
              </div>
            </header>

            <div className="mt-5 px-2">
              <p className="text-xs">Total sales (from DB)</p>
              <p className="text-2xl font-bold text-green-500">
                ₹{totalSales.toLocaleString("en-IN")}
              </p>
              <p className="text-xs text-gray-300">
                {invoices.length} invoice{invoices.length === 1 ? "" : "s"} saved
              </p>
            </div>

            {/* Statistics */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-gray-800 p-3">
                <Wallet size={16} className="text-green-500" />
                <p className="mt-2 text-xl font-bold">
                  {invoices.filter((i) => i.invoiceType === "SALE").length}
                </p>
                <p className="text-[11px] text-gray-300">Sale bills</p>
              </div>

              <button
                type="button"
                onClick={() => setTab("Stock")}
                className="rounded-xl border border-gray-800 p-3 text-left"
              >
                <Box size={16} className="text-blue-500" />
                <p className="mt-2 text-xl font-bold">{products.length}</p>
                <p className="text-[11px] text-gray-300">Products in stock</p>
              </button>

              <div className="rounded-xl border border-gray-800 p-3">
                <Clock size={16} className="text-orange-500" />
                <p className="mt-2 text-xl font-bold">
                  {invoices.filter((i) => i.invoiceType === "PURCHASE").length}
                </p>
                <p className="text-[11px] text-gray-300">Purchase bills</p>
              </div>

              <button
                type="button"
                onClick={() => setTab("Stock")}
                className="rounded-xl border border-gray-800 p-3 text-left"
              >
                <ShoppingCart
                  size={16}
                  className={lowStockCount > 0 ? "text-red-400" : "text-white"}
                />
                <p className="mt-2 text-xl font-bold">{lowStockCount}</p>
                <p className="text-[11px] text-gray-300">Low-stock products</p>
              </button>
            </div>

            {/* Quick actions */}
            <h2 className="mt-6 text-sm font-semibold">Quick actions</h2>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => openUploadModal("SALE")}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-gray-800 bg-blue-950/30 py-6"
              >
                <PlusCircle size={20} />
                <p className="text-sm font-semibold">Add Sale</p>
              </button>

              <button
                type="button"
                onClick={() => openUploadModal("PURCHASE")}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-gray-800 bg-green-950/30 py-6"
              >
                <Upload size={20} />
                <p className="text-sm font-semibold">Upload Bill</p>
              </button>

              <button
                type="button"
                onClick={() => setTab("Bills")}
                className="flex flex-col items-center justify-center gap-2 py-4"
              >
                <Receipt size={20} />
                <p className="text-sm font-semibold">View Bills</p>
              </button>

              <button
                type="button"
                onClick={() => setTab("Stock")}
                className="flex flex-col items-center justify-center gap-2 py-4"
              >
                <PackagePlus size={20} />
                <p className="text-sm font-semibold">View Stock</p>
              </button>
            </div>

            {/* Recent saved invoices */}
            <h2 className="mt-6 text-sm font-semibold">Recent invoices</h2>

            <div className="mt-2">
              {invoices.length === 0 ? (
                <p className="py-4 text-xs text-gray-400">
                  No invoices yet. Tap Upload Bill or Add Sale to test.
                </p>
              ) : (
                invoices.slice(0, 5).map((inv) => {
                  const isSale = inv.invoiceType === "SALE";
                  return (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between border-b border-gray-800 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold">
                          {inv.supplierName || inv.fileName || `Invoice #${inv.id}`}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {isSale ? "SALE (Stock OUT)" : "PURCHASE (Stock IN)"} ·{" "}
                          {inv.invoiceDate || "No date"}
                        </p>
                      </div>

                      <p
                        className={`text-sm font-semibold ${
                          isSale ? "text-green-500" : "text-red-400"
                        }`}
                      >
                        {isSale ? "+" : "-"}₹{inv.grandTotal ?? 0}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* LIVE STOCK SCREEN */}
        {tab === "Stock" && (
          <div>
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold">Live Stock</h1>
              <button
                type="button"
                onClick={fetchProducts}
                className="text-xs text-blue-400 hover:underline"
              >
                Refresh
              </button>
            </div>

            {loadingProducts ? (
              <p className="mt-6 text-sm text-gray-400">Loading stock...</p>
            ) : products.length === 0 ? (
              <p className="mt-6 text-sm text-gray-400">
                No products in stock yet. Upload a Purchase bill to add stock.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {products.map((product) => {
                  const qty = Number(product.stockQuantity) || 0;
                  const isLow = qty <= 5;
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#111] p-3"
                    >
                      <div className="pr-3">
                        <p className="text-sm font-semibold">
                          {product.productName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-gray-400">
                          Last price: ₹{product.lastUnitPrice ?? "—"}
                        </p>
                        {isLow && (
                          <span className="mt-1 inline-block rounded-full bg-red-900/60 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                            {qty <= 0 ? "OUT OF STOCK" : "LOW STOCK"}
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <p
                          className={`text-lg font-bold ${
                            qty <= 0
                              ? "text-red-500"
                              : isLow
                              ? "text-orange-400"
                              : "text-green-500"
                          }`}
                        >
                          {qty}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {product.unit || "pcs"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* BILLS SCREEN */}
        {tab === "Bills" && (
          <div>
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold">Saved Bills</h1>
              <button
                type="button"
                onClick={fetchInvoices}
                className="text-xs text-blue-400 hover:underline"
              >
                Refresh
              </button>
            </div>

            {loadingInvoices ? (
              <p className="mt-6 text-sm text-gray-400">Loading bills...</p>
            ) : invoices.length === 0 ? (
              <p className="mt-6 text-sm text-gray-400">
                No bills saved in PostgreSQL yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {invoices.map((inv) => {
                  const isSale = inv.invoiceType === "SALE";
                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-gray-800 bg-[#111] p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSale
                              ? "bg-blue-900/60 text-blue-300"
                              : "bg-green-900/60 text-green-300"
                          }`}
                        >
                          {isSale ? "SALE · STOCK OUT" : "PURCHASE · STOCK IN"}
                        </span>
                        <span className="text-xs text-gray-400">
                          {inv.invoiceDate || "—"}
                        </span>
                      </div>

                      <p className="mt-2 text-sm font-semibold">
                        {inv.supplierName || inv.fileName || "Unknown Supplier"}
                      </p>
                      <p className="text-[11px] text-gray-400">
                        Bill #: {inv.invoiceNumber || "—"} · GST:{" "}
                        {inv.gstRate != null ? `${inv.gstRate}%` : "—"}
                      </p>

                      {inv.items && inv.items.length > 0 && (
                        <div className="mt-2 border-t border-gray-800 pt-2">
                          {inv.items.map((item, idx) => (
                            <div
                              key={item.id || idx}
                              className="flex justify-between py-0.5 text-[11px] text-gray-300"
                            >
                              <span className="truncate pr-2">
                                {item.quantity ?? 0} {item.unit || ""} ×{" "}
                                {item.productName || "Item"}
                              </span>
                              <span>₹{item.total ?? 0}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 flex justify-between border-t border-gray-800 pt-2 text-xs font-bold">
                        <span>Grand Total</span>
                        <span className={isSale ? "text-green-400" : "text-white"}>
                          ₹{inv.grandTotal ?? 0}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* OTHER SCREENS */}
        {tab !== "Home" && tab !== "Bills" && tab !== "Stock" && (
          <div className="mt-20 text-center">
            <h1 className="text-lg font-bold">{tab}</h1>
            <p className="mt-2 text-sm text-gray-400">
              This screen is coming soon
            </p>
          </div>
        )}
      </div>

      {/* BOTTOM NAVIGATION */}
      <nav className="fixed bottom-0 left-0 right-0 border-t border-gray-800 bg-black">
        <div className="mx-auto flex max-w-sm justify-around py-2">
          {navItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                type="button"
                key={item.label}
                onClick={() => setTab(item.label)}
                className={`flex flex-col items-center gap-1 ${
                  tab === item.label ? "text-white" : "text-gray-400"
                }`}
              >
                <Icon size={20} />
                <span className="text-[10px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* UPLOAD INVOICE MODAL */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70">
          <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-t-2xl border border-gray-800 bg-[#111] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {invoiceType === "PURCHASE"
                  ? "Upload Purchase Bill"
                  : "Upload Sale Bill"}
              </h2>

              <button
                type="button"
                onClick={closeUpload}
                disabled={uploading || savingConfirm}
                className="text-gray-400 hover:text-white disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            {/* PURCHASE / SALE Toggle */}
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-gray-900 p-1">
              <button
                type="button"
                onClick={() => setInvoiceType("PURCHASE")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  invoiceType === "PURCHASE"
                    ? "bg-green-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Purchase (Stock IN)
              </button>
              <button
                type="button"
                onClick={() => setInvoiceType("SALE")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  invoiceType === "SALE"
                    ? "bg-blue-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Sale (Stock OUT)
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleFileChange}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 w-full rounded-xl border border-dashed border-gray-600 p-5 text-center"
            >
              <Upload className="mx-auto mb-2" size={24} />
              <p className="text-sm font-semibold">Choose Invoice Image</p>
              <p className="mt-1 text-xs text-gray-400">JPG or PNG</p>
            </button>

            {selectedFile && (
              <div className="mt-4 rounded-xl bg-gray-900 p-3">
                <p className="break-all text-xs text-gray-300">
                  {selectedFile.name}
                </p>

                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Invoice preview"
                    className="mt-2 max-h-40 w-full rounded-lg object-contain"
                  />
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleInvoiceScan}
              disabled={!selectedFile || uploading || savingConfirm}
              className={`mt-4 w-full rounded-xl py-3 font-semibold text-white transition disabled:cursor-not-allowed disabled:bg-gray-600 ${
                invoiceType === "PURCHASE"
                  ? "bg-green-600 hover:bg-green-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {uploading
                ? "Scanning with Gemini..."
                : `Scan ${invoiceType === "PURCHASE" ? "Purchase" : "Sale"} Bill`}
            </button>

            {uploadMessage && (
              <p
                role="status"
                className={`mt-3 text-center text-sm ${
                  uploadSuccess ? "text-green-400" : "text-red-400"
                }`}
              >
                {uploadMessage}
              </p>
            )}

            {/* Step 2: Editable Review & Confirm Card */}
            {draftInvoice && (
              <div className="mt-4 space-y-2 rounded-xl border border-yellow-700/60 bg-black p-3 text-xs">
                <p className="font-semibold text-yellow-400">
                  Review &amp; Edit Before Saving ({draftInvoice.invoiceType})
                </p>

                <input
                  type="text"
                  value={draftInvoice.supplierName || ""}
                  onChange={(e) =>
                    setDraftInvoice({
                      ...draftInvoice,
                      supplierName: e.target.value,
                    })
                  }
                  placeholder="Supplier Name"
                  className="w-full rounded bg-gray-900 px-2 py-1.5 text-white"
                />

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draftInvoice.invoiceNumber || ""}
                    onChange={(e) =>
                      setDraftInvoice({
                        ...draftInvoice,
                        invoiceNumber: e.target.value,
                      })
                    }
                    placeholder="Invoice #"
                    className="rounded bg-gray-900 px-2 py-1.5 text-white"
                  />
                  <input
                    type="number"
                    value={draftInvoice.grandTotal ?? ""}
                    onChange={(e) =>
                      setDraftInvoice({
                        ...draftInvoice,
                        grandTotal: Number(e.target.value) || 0,
                      })
                    }
                    placeholder="Grand Total"
                    className="rounded bg-gray-900 px-2 py-1.5 text-white"
                  />
                </div>

                <div className="grid grid-cols-12 gap-1 pt-1 text-[10px] text-gray-400">
                  <span className="col-span-6">Item</span>
                  <span className="col-span-3">Qty</span>
                  <span className="col-span-3">Price</span>
                </div>

                {draftInvoice.items?.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1">
                    <input
                      type="text"
                      value={item.productName || ""}
                      onChange={(e) =>
                        updateDraftItem(idx, "productName", e.target.value)
                      }
                      className="col-span-6 rounded bg-gray-900 px-2 py-1 text-[11px] text-white"
                    />
                    <input
                      type="number"
                      value={item.quantity ?? 0}
                      onChange={(e) =>
                        updateDraftItem(idx, "quantity", e.target.value)
                      }
                      className="col-span-3 rounded bg-gray-900 px-2 py-1 text-[11px] text-white"
                    />
                    <input
                      type="number"
                      value={item.unitPrice ?? 0}
                      onChange={(e) =>
                        updateDraftItem(idx, "unitPrice", e.target.value)
                      }
                      className="col-span-3 rounded bg-gray-900 px-2 py-1 text-[11px] text-white"
                    />
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleConfirmSave}
                  disabled={savingConfirm}
                  className="mt-2 w-full rounded-lg bg-green-600 py-2 font-semibold text-white hover:bg-green-700 disabled:bg-gray-600"
                >
                  {savingConfirm ? "Saving..." : "Confirm & Update Stock"}
                </button>
              </div>
            )}

            {/* Saved Invoice Confirmation Summary */}
            {extractedData && extractedData.id && (
              <div className="mt-4 rounded-xl border border-gray-800 bg-black p-3 text-xs">
                <p className="font-semibold text-green-400">
                  Saved Invoice #{extractedData.id} ({extractedData.invoiceType})
                </p>
                <p className="mt-1 text-gray-300">
                  Supplier: {extractedData.supplierName || "—"}
                </p>
                <p className="text-gray-300">
                  Bill #: {extractedData.invoiceNumber || "—"} · Date:{" "}
                  {extractedData.invoiceDate || "—"}
                </p>
                <p className="font-semibold text-white">
                  Grand Total: ₹{extractedData.grandTotal ?? 0}
                </p>

                {extractedData.items && extractedData.items.length > 0 && (
                  <div className="mt-2 border-t border-gray-800 pt-2">
                    {extractedData.items.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex justify-between py-0.5 text-[11px] text-gray-300"
                      >
                        <span className="truncate pr-2">
                          {item.quantity ?? 0} × {item.productName || "Item"}
                        </span>
                        <span>₹{item.total ?? 0}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}