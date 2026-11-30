"use client";
import { useState, useEffect, useMemo } from "react";
import {
  Landmark,
  Search,
  Download,
  RefreshCcw,
  ArrowDownLeft,
  ArrowUpRight,
  Route,
  Filter,
} from "lucide-react";
import api from "@/src/services/api";
import { toast } from "sonner";
import { exportToExcelProfessional } from "@/src/lib/excelExport";

function formatToDDMMYYYY(val) {
  if (!val) return "—";
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}-${m}-${y}`;
}

const MODE_LABELS = {
  bank_transfer: "Bank Transfer",
  upi: "UPI / QR",
  cash: "Cash",
  cheque: "Cheque",
};

export default function BankStatementPage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ totalCredit: 0, totalDebit: 0, netFlow: 0, banks: [] });
  const [loading, setLoading] = useState(true);

  const [bankFilter, setBankFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");

  const loadStatement = async () => {
    setLoading(true);
    try {
      const params = {};
      if (bankFilter !== "all") params.bank = bankFilter;
      if (modeFilter !== "all") params.mode = modeFilter;
      if (typeFilter !== "all") params.type = typeFilter;
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;

      const res = await api.get("/bank-statements", { params });
      setRows(res.data?.data || []);
      setSummary(res.data?.summary || { totalCredit: 0, totalDebit: 0, netFlow: 0, banks: [] });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load bank statement");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatement();
  }, [bankFilter, modeFilter, typeFilter, fromDate, toDate]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.tripNumber, r.vehicleNumber, r.partyOrVendor, r.bankName, r.referenceNumber, r.source]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [rows, search]);

  const totals = useMemo(() => {
    const credit = filteredRows.reduce((s, r) => s + Number(r.credit || 0), 0);
    const debit = filteredRows.reduce((s, r) => s + Number(r.debit || 0), 0);
    return { credit, debit, net: credit - debit };
  }, [filteredRows]);

  const handleExport = () => {
    exportToExcelProfessional({
      fileName: "Trip_Wise_Bank_Statement",
      title: "Trip-Wise Bank Statement (All Banks)",
      columns: [
        { header: "DATE", key: "date" },
        { header: "TRIP NO", key: "tripNo" },
        { header: "GAADI NO", key: "vehNo" },
        { header: "PARTY / OWNER", key: "party" },
        { header: "PARTICULARS", key: "source" },
        { header: "BANK NAME", key: "bank" },
        { header: "MODE", key: "mode" },
        { header: "UTR / REF NO", key: "utr" },
        { header: "CREDIT (IN ₹)", key: "credit" },
        { header: "DEBIT (OUT ₹)", key: "debit" },
      ],
      rows: filteredRows.map((r) => ({
        date: formatToDDMMYYYY(r.date),
        tripNo: r.tripNumber || "—",
        vehNo: r.vehicleNumber || "—",
        party: r.partyOrVendor || "—",
        source: r.source || "—",
        bank: r.bankName || "—",
        mode: MODE_LABELS[r.paymentMode] || r.paymentMode || "—",
        utr: r.referenceNumber || "—",
        credit: r.credit || 0,
        debit: r.debit || 0,
      })),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-amber-600">
            Super Admin • Financial Audit
          </p>
          <h1 className="text-2xl font-black text-slate-950">
            Trip-Wise Bank Statement
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete statement across all banks (AXIS, PNB, HDFC, ICICI, etc.) mapped trip-wise with UTR &amp; mode.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadStatement}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 cursor-pointer shadow-sm"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
              Total Credit (Party Inflow)
            </span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-black font-mono text-emerald-900">
            ₹ {totals.credit.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-rose-700">
              Total Debit (Lorry Outflow)
            </span>
            <ArrowUpRight className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-black font-mono text-rose-900">
            ₹ {totals.debit.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
              Net Bank Balance Flow
            </span>
            <Landmark className="h-4 w-4 text-indigo-600" />
          </div>
          <p
            className={`mt-2 text-2xl font-black font-mono ${
              totals.net >= 0 ? "text-indigo-950" : "text-rose-700"
            }`}
          >
            {totals.net >= 0 ? "+" : "-"}₹ {Math.abs(totals.net).toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Bank-wise Quick Filter Pills */}
      {summary.banks?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setBankFilter("all")}
            className={`rounded-xl border px-3 py-1.5 text-xs font-black transition cursor-pointer ${
              bankFilter === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            All Banks ({summary.banks.reduce((s, b) => s + b.count, 0)})
          </button>
          {summary.banks.map((b) => (
            <button
              key={b.bankName}
              onClick={() => setBankFilter(b.bankName)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                bankFilter === b.bankName
                  ? "border-amber-500 bg-amber-100 text-amber-950"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="font-black">{b.bankName}</span>{" "}
              <span className="text-[11px] font-mono text-slate-500">
                ({b.count})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Filter Controls */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Trip, Gaadi, Party, UTR..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium outline-none focus:border-amber-500 focus:bg-white"
          />
        </div>

        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-amber-500"
        >
          <option value="all">All Payment Modes</option>
          <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
          <option value="upi">UPI / QR</option>
          <option value="cash">Cash</option>
          <option value="cheque">Cheque</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-amber-500"
        >
          <option value="all">All (Credit &amp; Debit)</option>
          <option value="credit">Credit Only (Party In)</option>
          <option value="debit">Debit Only (Lorry Out)</option>
        </select>

        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-amber-500"
          title="From Date"
        />

        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-amber-500"
          title="To Date"
        />
      </div>

      {/* Statement Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider w-10">#</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">DATE</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">TRIP NO</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">GAADI NO</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">PARTY / OWNER</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">PARTICULARS</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">BANK NAME</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">MODE</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">UTR / REF NO</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-300 text-right whitespace-nowrap">CREDIT (₹)</th>
                <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-rose-300 text-right whitespace-nowrap">DEBIT (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-xs font-bold text-slate-400">
                    Loading trip-wise bank statement...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-xs font-bold text-slate-400">
                    No bank transactions found for selected filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r, idx) => (
                  <tr
                    key={r._id}
                    className={`${idx % 2 === 0 ? "bg-white hover:bg-slate-50" : "bg-slate-50/60 hover:bg-slate-100/60"} transition-colors`}
                  >
                    <td className="px-3 py-3 text-xs font-bold text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {formatToDDMMYYYY(r.date)}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                        <Route className="h-3 w-3 text-emerald-600" />
                        {r.tripNumber || "Direct"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span className="inline-block rounded bg-slate-100 border border-slate-200 px-2 py-0.5 font-mono font-bold text-slate-900">
                        {r.vehicleNumber || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs font-bold text-slate-800 whitespace-nowrap">
                      {r.partyOrVendor || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {r.source}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span className="inline-block rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 font-bold text-indigo-900">
                        {r.bankName || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {MODE_LABELS[r.paymentMode] || r.paymentMode || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {r.referenceNumber || "—"}
                    </td>
                    <td className="px-3 py-3 text-xs font-mono font-black text-emerald-700 text-right whitespace-nowrap">
                      {r.credit > 0 ? `+₹ ${r.credit.toLocaleString("en-IN")}` : "—"}
                    </td>
                    <td className="px-3 py-3 text-xs font-mono font-black text-rose-600 text-right whitespace-nowrap">
                      {r.debit > 0 ? `-₹ ${r.debit.toLocaleString("en-IN")}` : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

