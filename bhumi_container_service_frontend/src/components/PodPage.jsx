"use client";
import { useState, useEffect, useMemo } from "react";
import {
  FileCheck,
  Plus,
  Search,
  Upload,
  Eye,
  Edit2,
  Trash2,
  X,
  Calendar,
  Truck,
  Route,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Download,
  RefreshCcw,
} from "lucide-react";
import api from "@/src/services/api";
import { getStoredUser } from "@/src/lib/auth";
import { toast } from "sonner";
import SearchableSelect from "./SearchableSelect";
import { exportToExcelProfessional } from "@/src/lib/excelExport";

const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, "") ||
  "http://localhost:8000";

function formatToDDMMYYYY(val) {
  if (!val) return "—";
  if (typeof val === "string") {
    const t = val.trim();
    if (!t) return "—";
    const ymd = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) return `${ymd[3]}-${ymd[2]}-${ymd[1]}`;
    if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(t)) return t.replace(/\//g, "-");
  }
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}-${m}-${y}`;
}

function toInputDate(val) {
  if (!val) return "";
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 10);
  }
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().split("T")[0];
}

function resolveFileUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${BASE_URL}${clean}`;
}

export default function PodPage() {
  const isAccountant = getStoredUser()?.role === "accountant";
  const [pods, setPods] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");

  const [form, setForm] = useState({
    tripId: "",
    tripNumber: "",
    vehicleId: "",
    vehicleNumber: "",
    partyId: "",
    partyName: "",
    fromLocation: "",
    toLocation: "",
    deliveryDate: "",
    podDate: new Date().toISOString().split("T")[0],
    podStatus: "received",
    remarks: "",
  });
  const [receiptFile, setReceiptFile] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [podRes, tripRes] = await Promise.all([
        api.get("/pods"),
        api.get("/trips").catch(() => ({ data: { data: [] } })),
      ]);
      setPods(podRes.data?.data || []);
      setTrips(tripRes.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load POD records");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const tripOptions = useMemo(
    () =>
      trips.map((t) => ({
        value: t._id || t.id,
        label: `${t.tripNumber || "Trip"} • ${t.truckNumber || t.vehicleId?.vehicleNumber || ""} • ${t.partyName || t.partyId?.name || ""} (${t.fromCity || ""} ➔ ${t.toCity || ""})`,
        raw: t,
      })),
    [trips],
  );

  const filtered = useMemo(() => {
    return pods.filter((p) => {
      if (statusFilter !== "all" && p.podStatus !== statusFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return [
        p.tripNumber,
        p.tripId?.tripNumber,
        p.vehicleNumber,
        p.vehicleId?.vehicleNumber,
        p.partyName,
        p.partyId?.name,
        p.fromLocation,
        p.toLocation,
        p.remarks,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [pods, search, statusFilter]);

  const stats = useMemo(() => {
    const total = pods.length;
    const received = pods.filter((p) => p.podStatus === "received").length;
    const verified = pods.filter((p) => p.podStatus === "verified").length;
    const pending = pods.filter((p) => p.podStatus === "pending").length;
    const withReceipt = pods.filter((p) => Boolean(p.receiptUrl)).length;
    return { total, received, verified, pending, withReceipt };
  }, [pods]);

  const openAdd = () => {
    setEditing(null);
    setReceiptFile(null);
    setForm({
      tripId: "",
      tripNumber: "",
      vehicleId: "",
      vehicleNumber: "",
      partyId: "",
      partyName: "",
      fromLocation: "",
      toLocation: "",
      deliveryDate: "",
      podDate: new Date().toISOString().split("T")[0],
      podStatus: "received",
      remarks: "",
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setReceiptFile(null);
    setForm({
      tripId: p.tripId?._id || p.tripId || "",
      tripNumber: p.tripNumber || p.tripId?.tripNumber || "",
      vehicleId: p.vehicleId?._id || p.vehicleId || "",
      vehicleNumber: p.vehicleNumber || p.vehicleId?.vehicleNumber || "",
      partyId: p.partyId?._id || p.partyId || "",
      partyName: p.partyName || p.partyId?.name || "",
      fromLocation: p.fromLocation || p.tripId?.fromCity || "",
      toLocation: p.toLocation || p.tripId?.toCity || "",
      deliveryDate: toInputDate(p.deliveryDate),
      podDate: toInputDate(p.podDate),
      podStatus: p.podStatus || "received",
      remarks: p.remarks || "",
    });
    setModalOpen(true);
  };

  const handleTripSelect = (val, opt) => {
    const t = opt?.raw || trips.find((x) => String(x._id || x.id) === String(val));
    if (!t) {
      setForm((prev) => ({ ...prev, tripId: val }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      tripId: val,
      tripNumber: t.tripNumber || prev.tripNumber,
      vehicleId: t.vehicleId?._id || t.vehicleId || "",
      vehicleNumber: t.truckNumber || t.vehicleId?.vehicleNumber || "",
      partyId: t.partyId?._id || t.partyId || "",
      partyName: t.partyName || t.partyId?.name || t.partyId?.customerName || "",
      fromLocation: t.fromCity || "",
      toLocation: t.toCity || "",
      deliveryDate: toInputDate(t.deliveryDate) || prev.deliveryDate,
      podDate: toInputDate(t.podDate) || prev.podDate || new Date().toISOString().split("T")[0],
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.tripId && !form.vehicleNumber && !form.tripNumber) {
      toast.error("Please select a Trip or enter Truck / Trip details");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") fd.append(k, v);
      });
      if (receiptFile) {
        fd.append("receiptFile", receiptFile);
      }

      if (editing) {
        await api.put(`/pods/${editing._id}`, fd);
        toast.success("POD updated & synced with Trip!");
      } else {
        await api.post("/pods", fd);
        toast.success("POD added & synced with Trip!");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save POD");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this POD record?")) return;
    try {
      await api.delete(`/pods/${id}`);
      toast.success("POD deleted");
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete POD");
    }
  };

  const handleExport = () => {
    exportToExcelProfessional({
      fileName: "POD_Register",
      title: "Proof of Delivery (P.O.D.) Register",
      columns: [
        { header: "TRIP NO", key: "tripNo" },
        { header: "GAADI NO", key: "vehNo" },
        { header: "PARTY NAME", key: "party" },
        { header: "FROM", key: "from" },
        { header: "TO", key: "to" },
        { header: "DELIVERY DATE", key: "deliveryDate" },
        { header: "POD RECEIVED DATE", key: "podDate" },
        { header: "STATUS", key: "status" },
        { header: "RECEIPT UPLOADED", key: "receipt" },
        { header: "REMARKS", key: "remarks" },
      ],
      rows: filtered.map((p) => ({
        tripNo: p.tripNumber || p.tripId?.tripNumber || "—",
        vehNo: p.vehicleNumber || p.vehicleId?.vehicleNumber || "—",
        party: p.partyName || p.partyId?.name || "—",
        from: p.fromLocation || "—",
        to: p.toLocation || "—",
        deliveryDate: formatToDDMMYYYY(p.deliveryDate),
        podDate: formatToDDMMYYYY(p.podDate),
        status: (p.podStatus || "received").toUpperCase(),
        receipt: p.receiptUrl ? "Yes" : "No",
        remarks: p.remarks || "",
      })),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-amber-600">
            Delivery &amp; Document Tracking
          </p>
          <h1 className="text-2xl font-black text-slate-950">
            P.O.D. (Proof of Delivery)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Record delivery dates, POD received dates, and upload signed POD receipts linked to trips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2 text-xs font-black text-slate-950 shadow-sm hover:from-amber-400 hover:to-amber-500 cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[3]" />
            Add P.O.D.
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total POD Entries
          </p>
          <p className="mt-1 text-2xl font-black text-slate-950">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            POD Received / Verified
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-900">
            {stats.received + stats.verified}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Pending POD
          </p>
          <p className="mt-1 text-2xl font-black text-amber-900">{stats.pending}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
            Receipts Uploaded
          </p>
          <p className="mt-1 text-2xl font-black text-blue-900">{stats.withReceipt}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Trip No, Gaadi No, Party, Route..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-amber-500 focus:bg-white"
          />
        </div>
        <div className="flex items-center gap-2">
          {["all", "received", "verified", "pending"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition cursor-pointer ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left">
            <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
              <tr>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 w-10">#</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-800 whitespace-nowrap">TRIP NO</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">GAADI NO</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">PARTY NAME</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">ROUTE (FROM ➔ TO)</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">DELIVERY DATE</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-amber-800 whitespace-nowrap">POD RECEIVED DATE</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-blue-800 whitespace-nowrap">RECEIPT</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 text-center whitespace-nowrap">STATUS</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 text-right whitespace-nowrap">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs font-bold text-slate-400">
                    Loading POD records...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs font-bold text-slate-400">
                    No POD records found. Click &quot;+ Add P.O.D.&quot; to record one.
                  </td>
                </tr>
              ) : (
                filtered.map((p, idx) => (
                  <tr
                    key={p._id}
                    className={`${idx % 2 === 0 ? "bg-white hover:bg-slate-50" : "bg-amber-50/40 hover:bg-amber-50/80"} transition-colors`}
                  >
                    <td className="px-3 py-3 text-xs font-bold text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                        <Route className="h-3 w-3 text-emerald-600" />
                        {p.tripNumber || p.tripId?.tripNumber || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span className="inline-block rounded bg-slate-100 border border-slate-200 px-2 py-0.5 font-mono font-bold text-slate-900">
                        {p.vehicleNumber || p.vehicleId?.vehicleNumber || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs font-bold text-slate-800 whitespace-nowrap">
                      {p.partyName || p.partyId?.name || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {p.fromLocation || p.toLocation
                        ? `${p.fromLocation || "—"} ➔ ${p.toLocation || "—"}`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {formatToDDMMYYYY(p.deliveryDate)}
                    </td>
                    <td className="px-3 py-3 text-xs font-bold text-amber-800 whitespace-nowrap">
                      {formatToDDMMYYYY(p.podDate)}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      {p.receiptUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewUrl(resolveFileUrl(p.receiptUrl))}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          View Receipt
                        </button>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">No Receipt</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${
                          p.podStatus === "verified"
                            ? "bg-indigo-100 text-indigo-800 border-indigo-300"
                            : p.podStatus === "received"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : "bg-amber-100 text-amber-800 border-amber-300"
                        }`}
                      >
                        {p.podStatus === "verified" && <ShieldCheck className="h-3 w-3" />}
                        {p.podStatus === "received" && <CheckCircle2 className="h-3 w-3" />}
                        {p.podStatus === "pending" && <Clock className="h-3 w-3" />}
                        {p.podStatus || "received"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 cursor-pointer"
                          title="Edit / Upload Receipt"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        {!isAccountant && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p._id)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete POD"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit POD Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-amber-600">
                  {editing ? "Update P.O.D." : "New P.O.D. Entry"}
                </p>
                <h2 className="text-lg font-black text-slate-950">
                  {editing ? "Edit P.O.D. & Receipt" : "Add Proof of Delivery (P.O.D.)"}
                </h2>
              </div>
              <button onClick={() => setModalOpen(false)} className="rounded-xl p-2 hover:bg-slate-100 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
              <div>
                <SearchableSelect
                  label="Select Trip (Auto-fills Gaadi, Party & Route)"
                  entityType="trip"
                  canAdd={false}
                  value={form.tripId || ""}
                  options={tripOptions}
                  placeholder="Search Trip No, Gaadi No, or Party..."
                  onChange={handleTripSelect}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Gaadi / Lorry No
                  </span>
                  <input
                    type="text"
                    value={form.vehicleNumber}
                    onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })}
                    placeholder="e.g. MH46CL 5135"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Party Name
                  </span>
                  <input
                    type="text"
                    value={form.partyName}
                    onChange={(e) => setForm({ ...form, partyName: e.target.value })}
                    placeholder="Party / Customer Name"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    From (Loading)
                  </span>
                  <input
                    type="text"
                    value={form.fromLocation}
                    onChange={(e) => setForm({ ...form, fromLocation: e.target.value })}
                    placeholder="Origin city"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    To (Unloading)
                  </span>
                  <input
                    type="text"
                    value={form.toLocation}
                    onChange={(e) => setForm({ ...form, toLocation: e.target.value })}
                    placeholder="Destination city"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Date of Delivery
                  </span>
                  <input
                    type="date"
                    value={form.deliveryDate}
                    onChange={(e) => setForm({ ...form, deliveryDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-amber-700">
                    POD Received Date *
                  </span>
                  <input
                    type="date"
                    required
                    value={form.podDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        podDate: val,
                        podStatus:
                          val && prev.podStatus === "pending"
                            ? "received"
                            : prev.podStatus,
                      }));
                    }}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-amber-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    POD Status
                  </span>
                  <select
                    value={form.podStatus}
                    onChange={(e) => setForm({ ...form, podStatus: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-amber-500"
                  >
                    <option value="received">Received</option>
                    <option value="verified">Verified</option>
                    <option value="pending">Pending</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-blue-700">
                    Upload POD Receipt (Image / PDF)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                      className="w-full rounded-xl border border-blue-200 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1 file:text-xs file:font-bold file:text-white cursor-pointer"
                    />
                  </div>
                  {editing?.receiptUrl && !receiptFile && (
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                      ✓ Existing receipt uploaded (upload new file to replace)
                    </p>
                  )}
                </label>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Remarks
                </span>
                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Any delivery / POD notes..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-amber-500"
                />
              </label>

              <div className="flex justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : editing ? "Update P.O.D." : "Save P.O.D."}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setPreviewUrl("")}
        >
          <div
            className="relative w-full max-w-3xl rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3 mb-3">
              <h3 className="text-sm font-black text-slate-900">POD Receipt Preview</h3>
              <div className="flex items-center gap-2">
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                >
                  Open Full Screen
                </a>
                <button
                  onClick={() => setPreviewUrl("")}
                  className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="h-[70vh] w-full rounded-xl border" />
            ) : (
              <img
                src={previewUrl}
                alt="POD Receipt"
                className="max-h-[70vh] mx-auto rounded-xl object-contain"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

