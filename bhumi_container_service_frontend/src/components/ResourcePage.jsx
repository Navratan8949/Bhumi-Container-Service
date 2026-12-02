"use client";
import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Plus,
  Search,
  RefreshCcw,
  Pencil,
  Trash2,
  X,
  Eye,
  SlidersHorizontal,
  Download,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Printer,
} from "lucide-react";
import * as LucideIcons from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import api from "@/src/services/api";
import { Button, Input, Select, Textarea, Badge, Spinner } from "./ui";
import { toast } from "sonner";
import { getStoredUser, useActiveCompany } from "@/src/lib/auth";
import InvoicePrintModal from "./InvoicePrintModal";
import WhatsAppShareModal from "./WhatsAppShareModal";
import { exportToExcelProfessional } from "@/src/lib/excelExport";
import SearchableSelect from "./SearchableSelect";
import ExpenseBreakdownEditor from "./ExpenseBreakdownEditor";
import { resources } from "@/src/lib/resources";

function unwrap(x) {
  return x?.data?.data ?? x?.data ?? x ?? [];
}
function idOf(x) {
  return x?._id || x?.id || "";
}
function resolveDocUrl(path) {
  if (!path || typeof path !== "string") return "#";
  if (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("data:") ||
    path.startsWith("blob:")
  ) {
    return path;
  }
  const baseUrl =
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, "") ||
    (typeof window !== "undefined" && window.location.hostname
      ? `http://${window.location.hostname}:8000`
      : "http://localhost:8000");
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl}${clean}`;
}

export function formatToDDMMYYYY(val) {
  if (!val) return "—";
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return "—";
    if (!/\d/.test(trimmed)) return trimmed;
    const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) {
      return `${ymd[3]}-${ymd[2]}-${ymd[1]}`;
    }
    if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(trimmed)) {
      return trimmed.replace(/\//g, "-");
    }
  }
  const dt = new Date(val);
  if (isNaN(dt.getTime())) return String(val);
  const day = String(dt.getDate()).padStart(2, "0");
  const month = String(dt.getMonth() + 1).padStart(2, "0");
  const year = dt.getFullYear();
  return `${day}-${month}-${year}`;
}

function labelOf(value, fieldDef = null, options = null) {
  if (value == null || value === "") return "—";
  if (typeof value === "object")
    return (
      (value.payrollMonth
        ? `Payroll: ${value.payrollMonth}${value.netSalary !== undefined ? ` (₹${Number(value.netSalary).toLocaleString("en-IN")})` : ""}`
        : null) ||
      value.name ||
      value.customerName ||
      value.cityName ||
      value.partyName ||
      value.vendorName ||
      value.vehicleNumber ||
      value.employeeCode ||
      value.employeeName ||
      value.soNumber ||
      value.doNumber ||
      value.bookingNumber ||
      value.invoiceNumber ||
      value.billNumber ||
      value.paymentNumber ||
      value.tripNumber ||
      value.expenseNumber ||
      value.advanceNumber ||
      value.receiptNumber ||
      value.serialNumber ||
      value.itemName ||
      value.itemCode ||
      value.tyreNumber ||
      (value._id && !/^[0-9a-fA-F]{24}$/.test(String(value._id)) ? value._id : "") ||
      "—"
    );
  if (typeof value === "string") {
    const strVal = value.trim();
    if (fieldDef?.ref && options?.[fieldDef.ref]) {
      const found = options[fieldDef.ref].find(
        (x) => String(x._id || x.id) === strVal,
      );
      if (found) return labelOf(found);
    }
    // Cross-reference fallback for parties / customers
    if (fieldDef?.ref === "parties" || fieldDef?.ref === "customers") {
      const cross = (options?.parties || options?.customers || []).find(
        (x) => String(x._id || x.id) === strVal,
      );
      if (cross) return labelOf(cross);
    }
    // If it's a 24-character hexadecimal ObjectId that wasn't resolved, search all known option dictionaries
    if (/^[0-9a-fA-F]{24}$/.test(strVal) && options) {
      for (const optKey of Object.keys(options)) {
        if (Array.isArray(options[optKey])) {
          const match = options[optKey].find((x) => String(x._id || x.id) === strVal);
          if (match) return labelOf(match);
        }
      }
      return "—";
    }
  }
  return String(value).replaceAll("_", " ");
}

function formatValue(
  value,
  type,
  name = "",
  fieldDef = null,
  options = null,
  row = null,
) {
  if (value == null || value === "") {
    if (type === "file") {
      const isPerson =
        name &&
        (name.toLowerCase().includes("photo") ||
          name.toLowerCase().includes("profile") ||
          name.toLowerCase().includes("user"));
      const isLogo =
        name &&
        (name.toLowerCase().includes("logo") ||
          name.toLowerCase().includes("brand"));

      let Icon = LucideIcons.FileText;
      if (isPerson) Icon = LucideIcons.User;
      else if (isLogo) Icon = LucideIcons.Image;

      return (
        <div className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center border border-slate-200 text-slate-400 shadow-2xs">
          <Icon className="h-4 w-4" />
        </div>
      );
    }
    const lowerName = String(name || "").toLowerCase();
    if (
      lowerName === "email" &&
      row &&
      (String(row.employeeType).toLowerCase() === "driver" ||
        String(row.designation || "")
          .toLowerCase()
          .includes("driver"))
    ) {
      return (
        <span
          className="inline-flex items-center gap-1 rounded bg-slate-100/90 px-2 py-0.5 text-[11px] font-medium text-slate-500 border border-slate-200/90 shadow-2xs"
          title="Heavy vehicle drivers operate via Mobile / WhatsApp. Email is not required."
        >
          <LucideIcons.Smartphone className="h-2.5 w-2.5 text-emerald-600 shrink-0" />
          Mobile Only
        </span>
      );
    }
    // Fallback resolution for Party Name when partyId is null
    if (
      lowerName === "partyid" ||
      lowerName === "partyname" ||
      fieldDef?.ref === "parties" ||
      fieldDef?.ref === "customers"
    ) {
      const linkedTrip =
        typeof row?.tripId === "object"
          ? row.tripId
          : (options?.trips || []).find((t) => String(t._id || t.id) === String(row?.tripId));
      const pName =
        row?.partyName ||
        row?.customerName ||
        linkedTrip?.partyName ||
        (options?.parties || options?.customers || []).find(
          (p) => String(p._id || p.id) === String(row?.partyId),
        )?.name;
      if (pName && !/^[0-9a-fA-F]{24}$/.test(pName)) {
        return (
          <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
            <LucideIcons.Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            {pName}
          </span>
        );
      }
    }
    // Fallback resolution for Owner / Broker / Vendor when vendorId is null
    if (
      lowerName === "vendorid" ||
      lowerName === "vendorname" ||
      lowerName === "ownername" ||
      lowerName === "brokername" ||
      fieldDef?.ref === "vendors"
    ) {
      const linkedTrip =
        typeof row?.tripId === "object"
          ? row.tripId
          : (options?.trips || []).find((t) => String(t._id || t.id) === String(row?.tripId));
      const oName =
        row?.ownerName ||
        row?.vendorName ||
        row?.brokerName ||
        linkedTrip?.ownerName ||
        linkedTrip?.brokerName ||
        (options?.vendors || []).find(
          (v) => String(v._id || v.id) === String(row?.vendorId),
        )?.vendorName;
      if (oName && !/^[0-9a-fA-F]{24}$/.test(oName)) {
        return (
          <span className="inline-flex items-center gap-1 font-bold text-slate-800">
            <LucideIcons.Building className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            {oName}
          </span>
        );
      }
    }
    // Fallback resolution for Trip Number when tripId is null
    if (
      lowerName === "tripid" ||
      lowerName === "tripnumber" ||
      fieldDef?.ref === "trips"
    ) {
      const linkedTrip =
        typeof row?.tripId === "object"
          ? row.tripId
          : (options?.trips || []).find((t) => String(t._id || t.id) === String(row?.tripId));
      const tNum =
        row?.tripNumber ||
        linkedTrip?.tripNumber;
      if (tNum && !/^[0-9a-fA-F]{24}$/.test(tNum)) {
        return (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 shadow-2xs">
            <LucideIcons.Route className="h-3 w-3 text-emerald-600 shrink-0" />
            {tNum}
          </span>
        );
      }
    }
    // Fallback resolution for Advance Memo when advanceMemoId is null
    if (
      lowerName === "advancememoid" ||
      lowerName === "advancememo" ||
      fieldDef?.ref === "advance-memos"
    ) {
      const mNum =
        row?.advanceMemoNumber ||
        (typeof row?.advanceMemoId === "object"
          ? row.advanceMemoId?.memoNumber || row.advanceMemoId?.advanceNumber
          : null);
      if (mNum && !/^[0-9a-fA-F]{24}$/.test(mNum)) {
        return (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/90 px-2 py-0.5 font-mono text-xs font-bold text-amber-800 shadow-2xs">
            <LucideIcons.Receipt className="h-3 w-3 text-amber-600 shrink-0" />
            {mNum}
          </span>
        );
      }
    }
    return "—";
  }

  const strLabel = labelOf(value, fieldDef, options);
  const lowerName = String(name || "").toLowerCase();

  // Payroll Reference Display
  if (
    lowerName === "payrollid" ||
    lowerName === "payroll" ||
    fieldDef?.ref === "payrolls"
  ) {
    const rawPayroll =
      typeof value === "object" && value !== null
        ? value
        : options?.payrolls?.find((p) => (p._id || p.id) === value);

    if (rawPayroll) {
      const month = rawPayroll.payrollMonth || "Month";
      const emp =
        typeof rawPayroll.employeeId === "object"
          ? rawPayroll.employeeId
          : options?.employees?.find(
              (e) => (e._id || e.id) === rawPayroll.employeeId,
            ) || row?.employeeId;
      const empName = typeof emp === "object" ? emp?.name : "";
      const netVal =
        rawPayroll.netSalary !== undefined ? rawPayroll.netSalary : null;

      return (
        <span className="inline-flex items-center gap-1.5 font-bold text-indigo-900 bg-indigo-50 border border-indigo-200/90 px-2.5 py-1 rounded-lg text-xs shadow-2xs">
          <LucideIcons.Calendar className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          <span>
            {month}
            {empName ? ` • ${empName}` : ""}
            {netVal !== null
              ? ` (₹${Number(netVal).toLocaleString("en-IN")})`
              : ""}
          </span>
        </span>
      );
    }
  }

  // Highway Loading (From) & Unloading (To) Route Pins
  if (
    lowerName.includes("fromcity") ||
    lowerName.includes("origin") ||
    lowerName.includes("fromlocation") ||
    lowerName === "from"
  ) {
    return (
      <span
        className="inline-flex items-center gap-1 font-bold text-emerald-800"
        title="Loading Point (From)"
      >
        <LucideIcons.MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        {strLabel}
      </span>
    );
  }
  if (
    lowerName.includes("tocity") ||
    lowerName.includes("destination") ||
    lowerName.includes("tolocation") ||
    lowerName === "to"
  ) {
    return (
      <span
        className="inline-flex items-center gap-1 font-bold text-indigo-800"
        title="Unloading Point (To)"
      >
        <LucideIcons.Navigation className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
        {strLabel}
      </span>
    );
  }
  if (
    lowerName.includes("city") ||
    lowerName.includes("station") ||
    lowerName.includes("hub")
  ) {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
        <LucideIcons.MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Driver Assignment Display
  if (
    lowerName === "driverid" ||
    lowerName === "driver" ||
    lowerName === "drivername"
  ) {
    const rawObj =
      typeof value === "object" && value !== null
        ? value
        : options?.drivers?.find((d) => (d._id || d.id) === value);
    const photo = rawObj?.photo;
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, "") ||
      "http://localhost:8000";

    return (
      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
        {photo ? (
          <img
            src={`${baseUrl}${photo}`}
            alt={strLabel}
            className="h-6 w-6 rounded-full object-cover border border-slate-200 shadow-2xs shrink-0"
          />
        ) : (
          <span className="grid h-5 w-5 place-items-center rounded-full bg-slate-100 text-slate-600 shrink-0">
            <LucideIcons.User className="h-3 w-3" />
          </span>
        )}
        {strLabel}
      </span>
    );
  }

  // Commercial Party / Consignor / Consignee / Owner / Vendor Display
  if (
    lowerName === "partyid" ||
    lowerName === "vendorid" ||
    lowerName === "consignorid" ||
    lowerName === "consigneeid" ||
    lowerName === "partyname" ||
    lowerName === "vendorname" ||
    lowerName === "ownername" ||
    lowerName === "brokername" ||
    fieldDef?.ref === "parties" ||
    fieldDef?.ref === "vendors" ||
    fieldDef?.ref === "customers"
  ) {
    let displayName = strLabel;
    if (
      !displayName ||
      displayName === "—" ||
      /^[0-9a-fA-F]{24}$/.test(displayName)
    ) {
      if (
        lowerName.includes("party") ||
        fieldDef?.ref === "parties" ||
        fieldDef?.ref === "customers"
      ) {
        if (row?.partyName && !/^[0-9a-fA-F]{24}$/.test(row.partyName)) {
          displayName = row.partyName;
        } else if (
          row?.customerName &&
          !/^[0-9a-fA-F]{24}$/.test(row.customerName)
        ) {
          displayName = row.customerName;
        } else if (
          typeof row?.tripId === "object" &&
          row?.tripId?.partyName
        ) {
          displayName = row.tripId.partyName;
        } else if (options?.parties || options?.customers) {
          const cross = (options?.parties || options?.customers || []).find(
            (p) =>
              String(p._id || p.id) ===
              String(value?._id || value || row?.partyId),
          );
          if (cross?.name) displayName = cross.name;
        }
        if (!displayName || /^[0-9a-fA-F]{24}$/.test(displayName)) {
          const linkedTrip =
            typeof row?.tripId === "object"
              ? row.tripId
              : (options?.trips || []).find((t) => String(t._id || t.id) === String(row?.tripId));
          if (linkedTrip?.partyName) displayName = linkedTrip.partyName;
        }
      } else {
        if (row?.vendorName && !/^[0-9a-fA-F]{24}$/.test(row.vendorName)) {
          displayName = row.vendorName;
        } else if (
          row?.ownerName &&
          !/^[0-9a-fA-F]{24}$/.test(row.ownerName)
        ) {
          displayName = row.ownerName;
        } else if (
          row?.brokerName &&
          !/^[0-9a-fA-F]{24}$/.test(row.brokerName)
        ) {
          displayName = row.brokerName;
        } else if (
          typeof row?.tripId === "object" &&
          (row.tripId?.ownerName || row.tripId?.brokerName)
        ) {
          displayName = row.tripId.ownerName || row.tripId.brokerName;
        } else if (options?.vendors) {
          const vCross = (options?.vendors || []).find(
            (v) =>
              String(v._id || v.id) ===
              String(value?._id || value || row?.vendorId),
          );
          if (vCross?.vendorName || vCross?.name)
            displayName = vCross.vendorName || vCross.name;
        }
        if (!displayName || /^[0-9a-fA-F]{24}$/.test(displayName)) {
          const linkedTrip =
            typeof row?.tripId === "object"
              ? row.tripId
              : (options?.trips || []).find((t) => String(t._id || t.id) === String(row?.tripId));
          if (linkedTrip?.ownerName || linkedTrip?.brokerName) {
            displayName = linkedTrip.ownerName || linkedTrip.brokerName;
          }
        }
      }
    }
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
        <LucideIcons.Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
        {displayName && !/^[0-9a-fA-F]{24}$/.test(displayName)
          ? displayName
          : "—"}
      </span>
    );
  }

  // 1. Commercial Goods Vehicle License Plate (IND Yellow/Amber Plate Badge)
  if (
    lowerName === "vehiclenumber" ||
    lowerName === "vehicleid" ||
    (lowerName.includes("vehicle") &&
      !lowerName.includes("type") &&
      !lowerName.includes("doc"))
  ) {
    return (
      <span className="inline-flex items-center rounded border border-amber-400/90 bg-amber-100/90 px-2 py-0.5 font-mono text-xs font-black tracking-wider text-slate-900 shadow-2xs">
        <span className="mr-1.5 rounded-xs bg-blue-700 px-1 py-0.2 text-[8px] font-black text-white uppercase tracking-tighter">
          IND
        </span>
        {strLabel}
      </span>
    );
  }

  // 3. Transport Booking Number Badge
  if (lowerName === "bookingnumber" || lowerName === "bookingid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/90 px-2 py-0.5 font-mono text-xs font-bold text-blue-700 shadow-2xs">
        <LucideIcons.BookOpen className="h-3 w-3 text-blue-500 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // 4. Trip Dispatch Number Badge
  if (
    lowerName === "tripnumber" ||
    lowerName === "tripid" ||
    fieldDef?.ref === "trips"
  ) {
    let tripLabel = strLabel;
    if (
      !tripLabel ||
      tripLabel === "—" ||
      /^[0-9a-fA-F]{24}$/.test(tripLabel)
    ) {
      if (row?.tripNumber && !/^[0-9a-fA-F]{24}$/.test(row.tripNumber)) {
        tripLabel = row.tripNumber;
      } else if (
        typeof row?.tripId === "object" &&
        row?.tripId?.tripNumber
      ) {
        tripLabel = row.tripId.tripNumber;
      } else if (typeof value === "object" && value?.tripNumber) {
        tripLabel = value.tripNumber;
      } else if (options?.trips) {
        const found = options.trips.find(
          (t) =>
            String(t._id || t.id) ===
            String(value?._id || value || row?.tripId),
        );
        if (found?.tripNumber) tripLabel = found.tripNumber;
      }
    }
    if (
      !tripLabel ||
      /^[0-9a-fA-F]{24}$/.test(tripLabel) ||
      tripLabel === "—"
    ) {
      return "—";
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 shadow-2xs">
        <LucideIcons.Route className="h-3 w-3 text-emerald-600 shrink-0" />
        {tripLabel}
      </span>
    );
  }

  // Advance Memo Badge
  if (
    lowerName === "advancememoid" ||
    lowerName === "advancememo" ||
    fieldDef?.ref === "advance-memos"
  ) {
    let memoLabel = strLabel;
    if (
      !memoLabel ||
      memoLabel === "—" ||
      /^[0-9a-fA-F]{24}$/.test(memoLabel)
    ) {
      if (
        row?.advanceMemoNumber &&
        !/^[0-9a-fA-F]{24}$/.test(row.advanceMemoNumber)
      ) {
        memoLabel = row.advanceMemoNumber;
      } else if (
        typeof row?.advanceMemoId === "object" &&
        (row?.advanceMemoId?.memoNumber || row?.advanceMemoId?.advanceNumber)
      ) {
        memoLabel =
          row.advanceMemoId.memoNumber || row.advanceMemoId.advanceNumber;
      } else if (
        typeof value === "object" &&
        (value?.memoNumber || value?.advanceNumber)
      ) {
        memoLabel = value.memoNumber || value.advanceNumber;
      } else if (options?.["advance-memos"]) {
        const found = options["advance-memos"].find(
          (m) =>
            String(m._id || m.id) ===
            String(value?._id || value || row?.advanceMemoId),
        );
        if (found?.memoNumber || found?.advanceNumber)
          memoLabel = found.memoNumber || found.advanceNumber;
      }
    }
    if (
      !memoLabel ||
      /^[0-9a-fA-F]{24}$/.test(memoLabel) ||
      memoLabel === "—"
    ) {
      return "—";
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/90 px-2 py-0.5 font-mono text-xs font-bold text-amber-800 shadow-2xs">
        <LucideIcons.Receipt className="h-3 w-3 text-amber-600 shrink-0" />
        {memoLabel}
      </span>
    );
  }

  // Crew Employee Code Badge
  if (lowerName === "employeecode") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-xs font-black text-slate-900 shadow-2xs">
        <LucideIcons.ShieldCheck className="h-3 w-3 text-indigo-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Customer / Party Code Badge
  if (lowerName === "customercode") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-xs font-black text-amber-400 shadow-2xs">
        <LucideIcons.Hash className="h-3 w-3 text-amber-400" />
        {strLabel}
      </span>
    );
  }

  // Customer GSTIN Badge with 1-click copy
  if (lowerName === "gstnumber" || lowerName === "customergst") {
    if (!strLabel || strLabel === "—") {
      return (
        <span className="text-slate-400 text-xs italic">Unregistered</span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1 rounded font-mono text-xs font-bold px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-pointer hover:bg-emerald-100 transition shadow-2xs"
        title="Click to copy GSTIN"
        onClick={(e) => {
          e.stopPropagation();
          navigator.clipboard?.writeText(strLabel);
          toast.success("GSTIN copied to clipboard!");
        }}
      >
        <LucideIcons.Building2 className="h-3 w-3 text-emerald-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Customer Contact Mobile with Call & WhatsApp
  if (lowerName === "phone" || lowerName === "customerphone") {
    if (!strLabel || strLabel === "—") return "—";
    const cleanPh = strLabel.replace(/\D/g, "");
    return (
      <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-slate-800">
        <a
          href={`tel:${cleanPh}`}
          className="inline-flex items-center gap-1 text-slate-800 hover:text-blue-600 hover:underline"
          title="Call Mobile"
        >
          <LucideIcons.Phone className="h-3 w-3 text-slate-500 shrink-0" />
          {strLabel}
        </a>
        <a
          href={`https://wa.me/91${cleanPh.slice(-10)}`}
          target="_blank"
          rel="noreferrer"
          className="p-1 rounded-full text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700 transition"
          title="Direct WhatsApp Chat"
        >
          <LucideIcons.MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
        </a>
      </div>
    );
  }

  // Payment Terms Badge
  if (lowerName === "paymentterms") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/90 px-2.5 py-0.5 text-xs font-bold text-indigo-900 shadow-2xs">
        <LucideIcons.Clock className="h-3 w-3 text-indigo-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Payment Mode Badge
  if (lowerName === "paymentmode") {
    const raw = String(value || "").toLowerCase();
    const modeMap = {
      bank_transfer: "Bank Transfer (NEFT / RTGS / IMPS)",
      upi: "UPI / QR",
      cash: "Cash",
      cheque: "Cheque",
    };
    const labelText = modeMap[raw] || strLabel;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/90 px-2.5 py-0.5 text-xs font-bold text-blue-900 shadow-2xs capitalize">
        <LucideIcons.CreditCard className="h-3.5 w-3.5 text-blue-600 shrink-0" />
        {labelText}
      </span>
    );
  }

  // UTR / Transaction Reference Number Badge
  if (lowerName === "referencenumber") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900 shadow-2xs">
        <LucideIcons.Hash className="h-3 w-3 text-slate-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Commercial Driver & Fleet Crew Role Badges
  if (lowerName === "employeetype" || lowerName === "rolecategory") {
    const raw = String(strLabel).toLowerCase();
    if (raw === "driver") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-black text-amber-950 shadow-2xs">
          <LucideIcons.Truck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          Heavy Commercial Driver (HMV)
        </span>
      );
    }
    if (raw === "mechanic" || raw.includes("mechanic")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-300 bg-cyan-50 px-2.5 py-0.5 text-xs font-black text-cyan-950 shadow-2xs">
          <LucideIcons.Wrench className="h-3.5 w-3.5 text-cyan-600 shrink-0" />
          Workshop Mechanic
        </span>
      );
    }
    if (raw === "manager" || raw.includes("manager")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-indigo-950 shadow-2xs">
          <LucideIcons.Building2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          Branch / Depot Incharge
        </span>
      );
    }
    if (raw === "accountant" || raw.includes("accountant")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-950 shadow-2xs">
          <LucideIcons.Calculator className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          Freight Accounts & Billing
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-800">
        <LucideIcons.UsersRound className="h-3 w-3 text-slate-500 shrink-0" />
        {strLabel.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
      </span>
    );
  }

  // User Role Badges (Admin, Accountant, Manager, Super Admin)
  if (lowerName === "role") {
    const raw = String(strLabel).toLowerCase();
    if (raw === "accountant" || raw.includes("accountant")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-950 shadow-2xs">
          <LucideIcons.Calculator className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          Accountant
        </span>
      );
    }
    if (
      raw === "super_admin" ||
      raw.includes("super admin") ||
      raw.includes("admin")
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-300 bg-purple-50 px-2.5 py-0.5 text-xs font-black text-purple-950 shadow-2xs">
          <LucideIcons.ShieldAlert className="h-3.5 w-3.5 text-purple-600 shrink-0" />
          Super Admin
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-800">
        <LucideIcons.UsersRound className="h-3 w-3 text-slate-500 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Transport Department Badges
  if (lowerName === "department") {
    const raw = String(strLabel).toLowerCase();
    if (raw.includes("fleet") || raw.includes("operation")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-950 shadow-2xs">
          <LucideIcons.Truck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          {strLabel}
        </span>
      );
    }
    if (raw.includes("workshop") || raw.includes("maintenance")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-950 shadow-2xs">
          <LucideIcons.Wrench className="h-3.5 w-3.5 text-sky-600 shrink-0" />
          {strLabel}
        </span>
      );
    }
    if (raw.includes("dispatch") || raw.includes("logistics")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-950 shadow-2xs">
          <LucideIcons.Boxes className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          {strLabel}
        </span>
      );
    }
    if (raw.includes("account") || raw.includes("finance")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-950 shadow-2xs">
          <LucideIcons.Banknote className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          {strLabel}
        </span>
      );
    }
    if (
      raw.includes("admin") ||
      raw.includes("hr") ||
      raw.includes("management")
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-300 bg-purple-50 px-2.5 py-0.5 text-xs font-bold text-purple-950 shadow-2xs">
          <LucideIcons.Building2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
          {strLabel}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-800 shadow-2xs">
        <LucideIcons.Building className="h-3 w-3 text-slate-500 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Employee / Driver Advance Voucher Number
  if (lowerName === "advancenumber") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-xs font-black text-rose-800 shadow-2xs">
        <LucideIcons.HandCoins className="h-3 w-3 text-rose-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Monthly Payroll Month Badge
  if (lowerName === "payrollmonth") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs font-black text-indigo-800 shadow-2xs">
        <LucideIcons.Calendar className="h-3 w-3 text-indigo-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Salary Payment Voucher Number
  if (lowerName === "paymentnumber" && !lowerName.includes("ref")) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-black text-emerald-800 shadow-2xs">
        <LucideIcons.Receipt className="h-3 w-3 text-emerald-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Driver Commercial Heavy License (HMV Plate)
  if (lowerName === "licensenumber" || lowerName === "drivinglicense") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-slate-400 bg-slate-100 px-2 py-0.5 font-mono text-xs font-black text-slate-900 shadow-2xs">
        <span className="rounded-xs bg-amber-500 px-1 py-0.2 text-[8px] font-black text-slate-950 uppercase tracking-tighter">
          HMV
        </span>
        {strLabel}
      </span>
    );
  }

  // 5. Driver & Crew Phone Numbers
  if (
    lowerName.includes("phone") ||
    lowerName.includes("mobile") ||
    lowerName.includes("contact")
  ) {
    return (
      <a
        href={`tel:${strLabel}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-slate-700 hover:text-amber-600 transition"
      >
        <LucideIcons.Phone className="h-3 w-3 text-emerald-600" />
        {strLabel}
      </a>
    );
  }

  // Statutory GSTIN Number Badge
  if (
    lowerName === "gstnumber" ||
    lowerName === "gstin" ||
    lowerName === "gst"
  ) {
    if (!strLabel || strLabel === "—") return "—";
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-black text-emerald-900 shadow-2xs">
        <LucideIcons.ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // TMS Operator System Role Badges
  if (lowerName === "role") {
    const r = String(strLabel).toLowerCase();
    if (r === "super_admin" || r === "super admin") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-950 shadow-2xs">
          <LucideIcons.ShieldCheck className="h-3.5 w-3.5 text-amber-700 shrink-0" />
          Super Admin • Fleet Command
        </span>
      );
    }
    if (r === "admin" || r === "fleet admin") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-xs font-black text-indigo-950 shadow-2xs">
          <LucideIcons.Shield className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          Fleet Admin
        </span>
      );
    }
    if (r === "manager" || r.includes("dispatcher")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs font-black text-blue-950 shadow-2xs">
          <LucideIcons.Route className="h-3.5 w-3.5 text-blue-600 shrink-0" />
          Highway Dispatcher
        </span>
      );
    }
    if (r === "accountant") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-black text-emerald-950 shadow-2xs">
          <LucideIcons.Receipt className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          Depot Accountant
        </span>
      );
    }
    if (r === "driver") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-black text-amber-950 shadow-2xs">
          <LucideIcons.Truck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          Commercial Driver
        </span>
      );
    }
    if (r === "vendor") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-300 bg-purple-50 px-2 py-0.5 text-xs font-black text-purple-950 shadow-2xs">
          <LucideIcons.Building2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
          Transporter Partner
        </span>
      );
    }
  }

  // Transit Station / City Pin
  if (
    lowerName === "cityname" ||
    lowerName === "hubname" ||
    lowerName === "stationname"
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
        <LucideIcons.MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
        {strLabel}
      </span>
    );
  }

  // Freight Commodity Name & HSN
  if (
    lowerName === "productname" ||
    lowerName === "commodityname" ||
    lowerName === "commodity"
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
        <span className="grid h-5 w-5 place-items-center rounded bg-amber-100 text-amber-800 shrink-0">
          <LucideIcons.Package className="h-3 w-3" />
        </span>
        {strLabel}
      </span>
    );
  }
  if (lowerName === "hsncode" || lowerName === "hsn") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
        HSN {strLabel}
      </span>
    );
  }

  // 6. Dates and Statutory Expiries
  if (
    type === "date" ||
    type === "datetime-local" ||
    lowerName.includes("date") ||
    lowerName.includes("expiry") ||
    lowerName === "pod" ||
    lowerName.includes("pod") ||
    (typeof value === "string" &&
      (/^\d{4}-\d{2}-\d{2}/.test(value.trim()) ||
        /^\d{2}[-/]\d{2}[-/]\d{4}/.test(value.trim())))
  ) {
    if (typeof value === "string" && !/\d/.test(value.trim())) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px] capitalize">
          {value.trim()}
        </span>
      );
    }
    const formattedDate = formatToDDMMYYYY(value);
    const d = new Date(value);
    if (
      (lowerName.includes("expiry") ||
        lowerName.includes("validuntil") ||
        lowerName.includes("validtill")) &&
      !Number.isNaN(d.getTime())
    ) {
      const now = new Date();
      const diffDays = Math.ceil(
        (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (diffDays < 0) {
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 border border-red-200 px-2 py-0.5 text-xs font-bold text-red-700">
            <LucideIcons.AlertTriangle className="h-3 w-3 text-red-600" />
            {formattedDate} (Expired)
          </span>
        );
      } else if (diffDays <= 30) {
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-xs font-bold text-amber-800">
            <LucideIcons.Clock className="h-3 w-3 text-amber-600" />
            {formattedDate} ({diffDays}d left)
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
          <LucideIcons.CheckCircle2 className="h-3 w-3 text-emerald-500" />
          {formattedDate}
        </span>
      );
    }

    return formattedDate;
  }

  // 7. Currency & Numeric Quantities
  const isCurrency =
    lowerName.includes("amount") ||
    lowerName.includes("rate") ||
    lowerName.includes("freight") ||
    lowerName.includes("salary") ||
    lowerName.includes("balance") ||
    lowerName.includes("price") ||
    lowerName.includes("toll") ||
    lowerName.includes("dieselamount") ||
    lowerName.includes("total");

  if (typeof value === "number") {
    if (isCurrency) {
      return (
        <span className="font-bold text-slate-900 font-mono">
          ₹ {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
        </span>
      );
    }
    if (
      lowerName.includes("weight") ||
      lowerName.includes("capacity") ||
      lowerName.includes("ton")
    ) {
      return (
        <span className="font-semibold text-slate-800 font-mono">
          {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })} MT
        </span>
      );
    }
    if (
      lowerName.includes("liter") ||
      (lowerName.includes("fuel") && lowerName.includes("qty"))
    ) {
      return (
        <span className="font-semibold text-slate-800 font-mono">
          {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Ltrs
        </span>
      );
    }
    if (lowerName.includes("qty") || lowerName.includes("quantity")) {
      return (
        <span className="font-semibold text-slate-800 font-mono">
          {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
        </span>
      );
    }
    return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }

  // 8. Files / Documents
  if (type === "file" && typeof value === "string") {
    const fileUrl = resolveDocUrl(value);

    const isImage = /\.(jpg|jpeg|png|webp|gif)$/i.test(value);

    if (isImage) {
      return (
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={fileUrl}
            alt="File"
            className="h-9 w-9 rounded-lg object-cover border border-slate-200 shadow-2xs hover:scale-105 transition"
          />
        </a>
      );
    }

    return (
      <a
        href={fileUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-bold hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        <LucideIcons.ExternalLink className="h-3 w-3" />
        View Document
      </a>
    );
  }

  return strLabel;
}

export default function ResourcePage({ resource }) {
  const user = getStoredUser();
  const activeCompany = useActiveCompany();
  const role = user?.role || "";
  const canCreate =
    resource.canCreate?.includes(role) ??
    resource.roles?.includes(role) ??
    false;
  const canEdit = resource.canEdit?.includes(role) ?? canCreate;
  const canDelete = resource.canDelete?.includes(role) ?? canCreate;
  const [rows, setRows] = useState([]),
    [loading, setLoading] = useState(true),
    [search, setSearch] = useState("");
  const [filters, setFilters] = useState({}),
    [sort, setSort] = useState({ key: "", dir: "asc" }),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10);
  const [editing, setEditing] = useState(null),
    [viewing, setViewing] = useState(null),
    [printInvoiceRow, setPrintInvoiceRow] = useState(null),
    [whatsAppInvoiceRow, setWhatsAppInvoiceRow] = useState(null),
    [show, setShow] = useState(false),
    [saving, setSaving] = useState(false);
  const [options, setOptions] = useState({});
  const companyList = useMemo(() => {
    const list = [...(options.companies || [])];
    if (activeCompany?._id && !list.some((c) => c._id === activeCompany._id)) {
      list.push(activeCompany);
    }
    return list;
  }, [options.companies, activeCompany]);
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const s = searchParams?.get("search");
    if (s) setSearch(s);
  }, [searchParams]);

  const formatInvoiceWhatsAppMsg = (row) => {
    if (!row) return "";
    const pName = row.partyId?.name || row.partyName || "Valued Client";
    const invNo = row.invoiceNumber || row.customInvoiceNumber || "—";
    const invDate = row.invoiceDate
      ? new Date(row.invoiceDate).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "—";
    const total = Number(row.grandTotal || 0).toLocaleString("en-IN");
    const paid = Number(row.paidAmount || 0).toLocaleString("en-IN");
    const bal = Number(
      (row.grandTotal || 0) - (row.paidAmount || 0),
    ).toLocaleString("en-IN");
    const trips = Array.isArray(row.trips) ? row.trips : [];
    const tripsCount = trips.length;

    return `*BHUMI CONTAINER SERVICE*
_Fleet Owners, Heavy Cargo Transporters & Logistics Contractors_
Vadodara, Gujarat | Ph: +91 98849 58698

*COMMERCIAL FREIGHT BILL / TAX INVOICE*
----------------------------------------
📄 *Invoice No:* #${invNo}
📅 *Invoice Date:* ${invDate}
🏢 *Billed To:* ${pName}
🚚 *Total Trips / LRs:* ${tripsCount}
----------------------------------------
💰 *Total Invoice Value:* ₹${total}
💳 *Advance / Received:* ₹${paid}
⚠️ *Net Balance Due:* ₹${bal}
----------------------------------------
*Bank Details for NEFT/RTGS Payment:*
Bank: HDFC Bank
A/C Name: Bhumi Container Service
A/C No: 50200067891234
IFSC: HDFC0001234
----------------------------------------
_Thank you for choosing Bhumi Container Service!_`;
  };

  const getInvoiceContacts = (row) => {
    if (!row) return [];
    const list = [];
    const pPhone = row.partyId?.phone || row.partyPhone || row.phone;
    if (pPhone) list.push({ label: "Party", phone: pPhone });
    return list;
  };

  // Handle URL-based prefill
  useEffect(() => {
    const autoOpen = searchParams.get("autoOpenAdd");
    if (autoOpen === "true") {
      const prefillData = {};
      resource.fields.forEach((f) => {
        const val = searchParams.get(f.name);
        if (val) prefillData[f.name] = val;
      });

      if (resource.key === "driver-trip-settlements") {
        if (!prefillData.settlementDate) {
          prefillData.settlementDate = new Date().toISOString().split("T")[0];
        }
        const skm = Number(prefillData.startKm || 0);
        const rkm = Number(prefillData.returnKm || 0);
        if (rkm >= skm && skm > 0) {
          prefillData.totalKm = rkm - skm;
        }
        const adv = Number(prefillData.advanceGiven || 0);
        const diesel = Number(prefillData.dieselExpense || 0);
        const toll = Number(prefillData.tollExpense || 0);
        const ac = Number(prefillData.accountAdvance || 0);
        const urea = Number(prefillData.ureaExpense || 0);
        const rto = Number(prefillData.policeRTOExpense || 0);
        const extra = Number(prefillData.extraExpense || 0);
        const total = diesel + toll + ac + urea + rto;
        prefillData.totalDriverExpenditure = total;
        prefillData.netPayableToDriver = adv - total;
        prefillData.finalAmount = total + extra;
      }

      if (resource.key === "vendor-bills") {
        if (!prefillData.paymentStatus) {
          const hire = Number(prefillData.hireRate || 0);
          const paid = Number(prefillData.paidAmount || 0);
          if (paid >= hire && hire > 0) prefillData.paymentStatus = "paid";
          else if (paid > 0) prefillData.paymentStatus = "partial";
          else prefillData.paymentStatus = "unpaid";
        }
      }

      if (searchParams.get("advanceMemoId") && !prefillData.advanceMemoId) {
        prefillData.advanceMemoId = searchParams.get("advanceMemoId");
      }
      if (searchParams.get("tripId") && !prefillData.tripId) {
        prefillData.tripId = searchParams.get("tripId");
      }
      if (searchParams.get("partyId") && !prefillData.partyId) {
        prefillData.partyId = searchParams.get("partyId");
      }
      if (searchParams.get("partyName") && !prefillData.partyName) {
        prefillData.partyName = searchParams.get("partyName");
      }

      // We set editing to a special object without _id so it acts as a POST,
      // but populates the form fields.
      setEditing(prefillData);
      setShow(true);

      // Clean up the URL to prevent reopening on reload
      router.replace(pathname);
    }
  }, [searchParams, resource.fields, pathname, router, resource.key]);

  // Smart Auto-fill vendorId in Market Lorry Account from linked vehicle's broker
  useEffect(() => {
    if (
      resource.key === "vendor-bills" &&
      show &&
      editing?.vehicleId &&
      !editing?.vendorId &&
      options?.vehicles?.length &&
      options?.vendors?.length
    ) {
      const vId = editing.vehicleId?._id || editing.vehicleId;
      const foundVeh = options.vehicles.find((v) => (v._id || v.id) === vId);
      if (foundVeh) {
        const targetBroker = (
          foundVeh.ownerName ||
          foundVeh.brokerName ||
          ""
        )
          .trim()
          .toLowerCase();
        if (targetBroker && targetBroker !== "self") {
          const matchedVendor = options.vendors.find((ven) => {
            const vn = (ven.vendorName || ven.name || "").trim().toLowerCase();
            return (
              vn === targetBroker ||
              targetBroker.includes(vn) ||
              vn.includes(targetBroker)
            );
          });
          if (matchedVendor) {
            setEditing((prev) => ({
              ...prev,
              vendorId: matchedVendor._id || matchedVendor.id,
            }));
          }
        }
      }
    }
  }, [
    resource.key,
    show,
    editing?.vehicleId,
    editing?.vendorId,
    options?.vehicles,
    options?.vendors,
  ]);

  // Auto-resolve advanceMemoId from trip if trip has advanceMemoId or advanceMemoNumber
  useEffect(() => {
    if (
      (resource.key === "driver-trip-settlements" || resource.key === "vendor-bills") &&
      show &&
      editing?.tripId &&
      !editing?.advanceMemoId &&
      options?.trips?.length &&
      options?.["advance-memos"]?.length
    ) {
      const trId = typeof editing.tripId === "object" ? (editing.tripId._id || editing.tripId.id) : editing.tripId;
      const matchedTrip = options.trips.find((t) => (t._id || t.id) === trId);
      if (matchedTrip) {
        let mId = typeof matchedTrip.advanceMemoId === "object" ? matchedTrip.advanceMemoId?._id : matchedTrip.advanceMemoId;
        if (!mId && matchedTrip.advanceMemoNumber) {
          const matchMemo = options["advance-memos"].find(
            (m) => String(m.memoNumber) === String(matchedTrip.advanceMemoNumber)
          );
          if (matchMemo) mId = matchMemo._id || matchMemo.id;
        }
        if (!mId) {
          const matchByTrip = options["advance-memos"].find(
            (m) => String(typeof m.tripId === "object" ? m.tripId?._id : m.tripId) === String(trId)
          );
          if (matchByTrip) mId = matchByTrip._id || matchByTrip.id;
        }
        const foundMemo = mId ? options["advance-memos"].find((m) => (m._id || m.id) === mId) : null;
        setEditing((prev) => {
          const updates = {};
          if (mId && !prev?.advanceMemoId) updates.advanceMemoId = mId;

          // Auto-fill from matchedTrip
          if (!prev?.vehicleId && matchedTrip.vehicleId) {
            updates.vehicleId = typeof matchedTrip.vehicleId === "object" ? matchedTrip.vehicleId._id : matchedTrip.vehicleId;
          }
          if (!prev?.driverId && matchedTrip.driverId) {
            updates.driverId = typeof matchedTrip.driverId === "object" ? matchedTrip.driverId._id : matchedTrip.driverId;
          }
          if (!prev?.partyId && matchedTrip.partyId) {
            updates.partyId = typeof matchedTrip.partyId === "object" ? matchedTrip.partyId._id : matchedTrip.partyId;
          }
          if (!prev?.partyName && matchedTrip.partyName) updates.partyName = matchedTrip.partyName;
          if (!prev?.driverPhone && (matchedTrip.driverPhone || matchedTrip.driverId?.phone)) {
            updates.driverPhone = matchedTrip.driverPhone || matchedTrip.driverId?.phone;
          }
          if (!prev?.containerSize && matchedTrip.containerSize) updates.containerSize = matchedTrip.containerSize;
          if (!prev?.fromLocation && matchedTrip.fromCity) updates.fromLocation = matchedTrip.fromCity;
          if (!prev?.toLocation && matchedTrip.toCity) updates.toLocation = matchedTrip.toCity;
          if (!prev?.deliveryDate && matchedTrip.deliveryDate) updates.deliveryDate = new Date(matchedTrip.deliveryDate).toISOString().split("T")[0];
          if (!prev?.podDate && matchedTrip.podDate) updates.podDate = matchedTrip.podDate;

          if (resource.key === "driver-trip-settlements") {
            if (!prev?.startKm && matchedTrip.startingOdometer) updates.startKm = Number(matchedTrip.startingOdometer);
            if (!prev?.returnKm && matchedTrip.endingOdometer) updates.returnKm = Number(matchedTrip.endingOdometer);
            const rVal = Number(matchedTrip.ownerRate !== undefined && matchedTrip.ownerRate !== null ? matchedTrip.ownerRate : (matchedTrip.rate || 0));
            if (!prev?.rs && rVal > 0) updates.rs = rVal;
            const tAdv = Number(matchedTrip.advanceAmount || 0);
            if (!prev?.advanceGiven && tAdv > 0) updates.advanceGiven = tAdv;
            if (!prev?.advanceDate && matchedTrip.advanceDate) updates.advanceDate = new Date(matchedTrip.advanceDate).toISOString().split("T")[0];
          }

          if (resource.key === "vendor-bills") {
            const hire = Number(matchedTrip.ownerRate !== undefined && matchedTrip.ownerRate !== null ? matchedTrip.ownerRate : (matchedTrip.rate || 0));
            if (!prev?.hireRate && hire > 0) updates.hireRate = hire;
            const tAdv = Number(matchedTrip.advanceAmount || 0);
            if (!prev?.advanceCash && tAdv > 0) updates.advanceCash = tAdv;
            if (!prev?.advanceBank && matchedTrip.advanceBank) updates.advanceBank = matchedTrip.advanceBank;
            if (!prev?.advanceDate && matchedTrip.advanceDate) updates.advanceDate = new Date(matchedTrip.advanceDate).toISOString().split("T")[0];
            if (!prev?.catting && matchedTrip.catting) updates.catting = Number(matchedTrip.catting);
            if (!prev?.extraExpense && matchedTrip.lorryExtraExp) updates.extraExpense = Number(matchedTrip.lorryExtraExp);
            if (!prev?.balDate && matchedTrip.balDate) updates.balDate = new Date(matchedTrip.balDate).toISOString().split("T")[0];
            const bal = Math.max(0, (hire + Number(matchedTrip.lorryExtraExp || 0)) - tAdv - Number(matchedTrip.catting || 0));
            if (!prev?.outstandingAmount) updates.outstandingAmount = bal;
          }

          if (foundMemo) {
            if (!updates.vehicleId && !prev?.vehicleId && foundMemo.vehicleId) {
              updates.vehicleId = typeof foundMemo.vehicleId === "object" ? foundMemo.vehicleId._id : foundMemo.vehicleId;
            }
            if (!updates.driverId && !prev?.driverId && foundMemo.driverId) {
              updates.driverId = typeof foundMemo.driverId === "object" ? foundMemo.driverId._id : foundMemo.driverId;
            }
            if (!updates.partyId && !prev?.partyId && foundMemo.partyId) {
              updates.partyId = typeof foundMemo.partyId === "object" ? foundMemo.partyId._id : foundMemo.partyId;
            }
            if (!updates.fromLocation && !prev?.fromLocation && foundMemo.fromLocation) updates.fromLocation = foundMemo.fromLocation;
            if (!updates.toLocation && !prev?.toLocation && foundMemo.toLocation) updates.toLocation = foundMemo.toLocation;
          }
          return { ...prev, ...updates };
        });
      }
    }
  }, [resource.key, show, editing?.tripId, editing?.advanceMemoId, options?.trips, options?.["advance-memos"]]);

  // Smart Auto-fill partyId in Customer Invoice / Party Account from linked partyName/customerName
  useEffect(() => {
    if (
      (resource.key === "customer-invoices" || resource.key === "driver-trip-settlements" || resource.key === "vendor-bills") &&
      show &&
      !editing?.partyId &&
      options?.parties?.length
    ) {
      const targetName = (
        searchParams.get("customerName") ||
        searchParams.get("partyName") ||
        editing?.customerName ||
        editing?.partyName ||
        ""
      )
        .trim()
        .toLowerCase();
      if (targetName) {
        const matchedParty = options.parties.find((p) => {
          const pn = (p.name || p.partyName || "").trim().toLowerCase();
          return (
            pn === targetName ||
            targetName.includes(pn) ||
            pn.includes(targetName)
          );
        });
        if (matchedParty) {
          setEditing((prev) => ({
            ...prev,
            partyId: matchedParty._id || matchedParty.id,
          }));
        }
      }
    }
  }, [
    resource.key,
    show,
    editing?.partyId,
    editing?.customerName,
    editing?.partyName,
    options?.parties,
    searchParams,
  ]);

  const load = async () => {
    setLoading(true);
    try {
      const params = {};
      // Date range filters are passed to backend if resource defines dateKey
      if (resource.dateKey && filters.fromDate)
        params.fromDate = filters.fromDate;
      if (resource.dateKey && filters.toDate) params.toDate = filters.toDate;
      const r = await api.get(resource.endpoint, { params });
      setRows(unwrap(r.data) || []);
    } catch (e) {
      toast.error(
        e?.response?.data?.message || e?.message || "Failed to load records",
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    load();
  }, [resource.endpoint, filters.fromDate, filters.toDate]);
  useEffect(() => {
    const refs = [
      ...new Set(resource.fields.filter((f) => f.ref).map((f) => f.ref)),
    ];
    if (resource.key === "vehicles" && !refs.includes("vehicles")) {
      refs.push("vehicles");
    }
    if (resource.key === "drivers" && !refs.includes("drivers")) {
      refs.push("drivers");
    }
    if (
      (resource.key === "vendor-bills" || resource.key === "customer-invoices") &&
      !refs.includes("trips")
    ) {
      refs.push("trips");
    }
    if (!refs.length) return;
    Promise.all(
      refs.map(async (key) => {
        const r = resources[key];
        if (!r) return [key, []];
        try {
          const res = await api.get(r.endpoint);
          return [key, unwrap(res.data) || []];
        } catch {
          return [key, []];
        }
      }),
    ).then((items) => setOptions(Object.fromEntries(items)));
  }, [resource.key]);

  const filtered = useMemo(() => {
    let data = rows.filter((row) => {
      const q = search.trim().toLowerCase();
      const searchHit =
        !q ||
        (resource.searchKeys || resource.fields.map((f) => f.name)).some(
          (k) => {
            const fieldDef = resource.fields.find((f) => f.name === k);
            return labelOf(row[k], fieldDef, options).toLowerCase().includes(q);
          },
        ) ||
        // Universal relation matches (trip number, driver name/phone, vehicle number)
        (Boolean(row.tripId) && (
          (typeof row.tripId === "object" && (
            String(row.tripId.tripNumber || "").toLowerCase().includes(q) ||
            String(row.tripId.truckNumber || "").toLowerCase().includes(q) ||
            String(row.tripId.driverName || "").toLowerCase().includes(q)
          )) ||
          labelOf(row.tripId, { ref: "trips" }, options).toLowerCase().includes(q)
        )) ||
        (Boolean(row.driverId) && (
          (typeof row.driverId === "object" && (
            String(row.driverId.name || "").toLowerCase().includes(q) ||
            String(row.driverId.phone || "").toLowerCase().includes(q)
          )) ||
          labelOf(row.driverId, { ref: "drivers" }, options).toLowerCase().includes(q)
        )) ||
        (Boolean(row.vehicleId) && (
          (typeof row.vehicleId === "object" && (
            String(row.vehicleId.vehicleNumber || "").toLowerCase().includes(q)
          )) ||
          labelOf(row.vehicleId, { ref: "vehicles" }, options).toLowerCase().includes(q)
        )) ||
        String(row.tripNumber || "").toLowerCase().includes(q) ||
        String(row.driverName || "").toLowerCase().includes(q) ||
        String(row.driverPhone || "").toLowerCase().includes(q) ||
        String(row.vehicleNumber || "").toLowerCase().includes(q) ||
        String(row.truckNumber || "").toLowerCase().includes(q);
      const filterHit = Object.entries(filters).every(([k, v]) => {
        if (!v || k === "fromDate" || k === "toDate") return true;
        if (v === "all") return true;
        const fieldDef = resource.fields.find((f) => f.name === k);
        const resolvedVal = labelOf(row[k], fieldDef, options);
        const rawId =
          typeof row[k] === "object" && row[k]?._id ? String(row[k]._id) : "";

        if (k === "companyId") {
          if (v === "platform" || v === "none") {
            return !row[k] || !rawId;
          }
          if (rawId && rawId.toLowerCase() === String(v).toLowerCase()) {
            return true;
          }
        }

        if (
          resource.key === "vehicles" &&
          (k === "ownerType" || k === "ownership")
        ) {
          const isMkt =
            row.ownerType === "market" ||
            row.ownership === "market" ||
            Boolean(row.brokerName);
          return v === "market" ? isMkt : !isMkt;
        }

        if (resource.key === "customers" && k === "hasGst") {
          return Boolean(row.gstNumber && row.gstNumber.trim());
        }

        return (
          resolvedVal.toLowerCase() === String(v).toLowerCase() ||
          (rawId && rawId.toLowerCase() === String(v).toLowerCase()) ||
          String(row[k] || "").toLowerCase() === String(v).toLowerCase()
        );
      });
      return searchHit && filterHit;
    });
    if (sort.key) {
      const fieldDef = resource.fields.find((f) => f.name === sort.key);
      data.sort(
        (a, b) =>
          String(labelOf(a[sort.key], fieldDef, options)).localeCompare(
            String(labelOf(b[sort.key], fieldDef, options)),
            undefined,
            { numeric: true },
          ) * (sort.dir === "asc" ? 1 : -1),
      );
    }
    return data;
  }, [rows, search, filters, sort, resource, options]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const visibleFields = useMemo(() => {
    if (
      resource.key === "vendor-bills" ||
      resource.key === "customer-invoices"
    ) {
      return resource.fields.filter((f) => !f.advanced && !f.hidden);
    }
    const fields = resource.fields.filter(
      (f) => !f.hidden && f.type !== "password",
    );
    const priority = [
      "bookingNumber",
      "tripNumber",
      "tripId",
      "expenseNumber",
      "expenseDate",
      "driverId",
      "vehicleNumber",
      "vehicleId",
      "employeeCode",
      "invoiceNumber",
      "billNumber",
      "paymentNumber",
      "category",
      "amount",
      "paymentMode",
      "itemCode",
      "status",
      "paymentStatus",
      "grandTotal",
      "outstandingAmount",
      "paidAmount",
      "totalFreight",
      "total",
      "netPay",
      "partyId",
      "vendorId",
      "fromCityId",
      "toCityId",
      "currentStock",
      "liters",
      "phone",
    ];
    const sorted = [...fields].sort((a, b) => {
      const aIdx = priority.indexOf(a.name);
      const bIdx = priority.indexOf(b.name);
      if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
      if (aIdx !== -1) return -1;
      if (bIdx !== -1) return 1;
      return 0;
    });
    const chosen = sorted.slice(0, 9);
    const statusF = fields.find(
      (f) =>
        f.name.toLowerCase().includes("status") || f.name === "paymentStatus",
    );
    if (statusF && !chosen.some((f) => f.name === statusF.name)) {
      chosen[chosen.length - 1] = statusF;
    }
    return chosen;
  }, [resource]);
  const setFilter = (key, value) => {
    setFilters((v) => ({ ...v, [key]: value }));
    setPage(1);
  };
  const resetFilters = () => {
    setSearch("");
    setFilters({});
    setPage(1);
  };

  const openForm = (row) => {
    if (!row && resource.key === "users") {
      const defaultCompany =
        filters.companyId &&
        filters.companyId !== "platform" &&
        filters.companyId !== "all"
          ? filters.companyId
          : activeCompany?._id || "";
      setEditing(defaultCompany ? { companyId: defaultCompany } : {});
    } else {
      setEditing(row);
    }
    setShow(true);
  };
  const save = async (data) => {
    setSaving(true);
    try {
      const cleanedData = {};
      Object.entries(data).forEach(([key, value]) => {
        const fieldDef = resource.fields.find((f) => f.name === key);
        if (
          value === "" &&
          fieldDef &&
          (fieldDef.ref ||
            fieldDef.type === "number" ||
            fieldDef.type === "date")
        ) {
          return;
        }
        cleanedData[key] = value;
      });

      // Auto-sync partyId, partyName, customerName
      if (cleanedData.partyId) {
        const partyList = options?.parties || options?.customers || [];
        const found = partyList.find(
          (p) => String(p._id || p.id) === String(cleanedData.partyId),
        );
        const pName = (
          found?.name ||
          data.partyName ||
          data.customerName ||
          (typeof cleanedData.partyId === "string" &&
          !cleanedData.partyId.match(/^[0-9a-fA-F]{24}$/)
            ? cleanedData.partyId
            : "") ||
          ""
        )
          .replace(/\s*\(\+?\d[\d\s-]{8,}\)/g, "")
          .trim();
        if (pName) {
          cleanedData.partyName = pName;
          cleanedData.customerName = pName;
        }
        if (found?._id) {
          cleanedData.partyId = found._id;
        }
      } else if (data.partyName || data.customerName) {
        const pName = (data.partyName || data.customerName || "").trim();
        cleanedData.partyName = pName;
        cleanedData.customerName = pName;
        const partyList = options?.parties || options?.customers || [];
        const found = partyList.find(
          (p) =>
            String(p.name || "").trim().toLowerCase() === pName.toLowerCase(),
        );
        if (found?._id) {
          cleanedData.partyId = found._id;
        }
      }

      if (resource.key === "vehicles") {
        if (
          cleanedData.ownerType === "market" ||
          cleanedData.ownership === "market"
        ) {
          cleanedData.ownerType = "market";
          cleanedData.ownership = "market";
          if (cleanedData.brokerName && !cleanedData.ownerName) {
            cleanedData.ownerName = cleanedData.brokerName;
          } else if (cleanedData.ownerName && !cleanedData.brokerName) {
            cleanedData.brokerName = cleanedData.ownerName;
          }
        } else {
          cleanedData.ownerType = "own";
          cleanedData.ownership = "own";
          if (!cleanedData.ownerName) {
            cleanedData.ownerName = "Bhumi Container Service";
          }
        }
      }

      // Auto-fallback: if status is empty, null, undefined or "Select Status", default to active
      const statusField = resource.fields.find((f) => f.name === "status");
      if (statusField) {
        if (
          !cleanedData.status ||
          cleanedData.status === "" ||
          String(cleanedData.status).toLowerCase().startsWith("select")
        ) {
          const hasActive = statusField.options?.some(
            (o) => (typeof o === "object" ? o.value : o) === "active",
          );
          cleanedData.status =
            hasActive || !statusField.options
              ? "active"
              : statusField.defaultValue ||
                (typeof statusField.options[0] === "object"
                  ? statusField.options[0]?.value
                  : statusField.options[0]) ||
                "active";
        }
      }

      const hasFile = resource.fields.some((f) => f.type === "file");
      let payload = cleanedData;
      if (hasFile) {
        const fd = new FormData();
        Object.entries(cleanedData).forEach(([key, value]) => {
          if (value === undefined || value === null || value === "") return;
          if (value instanceof File) fd.append(key, value);
          else fd.append(key, value);
        });
        payload = fd;
      }
      if (editing && idOf(editing))
        await api.put(`${resource.endpoint}/${idOf(editing)}`, payload);
      else await api.post(resource.endpoint, payload);
      toast.success(
        `${resource.singular} ${editing && idOf(editing) ? "updated" : "created"} successfully`,
      );
      setShow(false);
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row) => {
    const targetId = typeof row === "string" ? row : idOf(row);
    if (!targetId) {
      toast.error("Record ID not found");
      return;
    }
    if (!window.confirm(`Delete this ${resource.singular}?`)) return;
    try {
      await api.delete(`${resource.endpoint}/${targetId}`);
      toast.success("Record deleted");
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || "Delete failed");
    }
  };
  const exportToExcel = () => {
    const exportFields = resource.fields.filter((f) => !f.hidden);
    exportToExcelProfessional({
      title: `${resource.title} Register`,
      subtitle: `${activeCompany?.name || "Operating Company"} • Central Records Desk`,
      filename: `${activeCompany?.code || "TMS"}_${resource.key}`,
      sheetName: resource.title,
      columns: exportFields,
      rows: filtered,
      options: options,
    });
  };

  const totalSum = useMemo(() => {
    const moneyField = resource.fields.find(
      (f) =>
        f.type === "number" &&
        /amount|rate|freight|balance|price|salary|total|toll|billamount|paidamount|cost/i.test(
          f.name,
        ),
    );
    if (!moneyField) return null;
    return filtered.reduce(
      (acc, row) => acc + (Number(row[moneyField.name]) || 0),
      0,
    );
  }, [filtered, resource.fields]);

  const statusField = resource.fields.find(
    (f) =>
      f.name.toLowerCase().includes("status") || f.name === "paymentStatus",
  );
  const statusCounts = useMemo(() => {
    if (!statusField) return {};
    const counts = {};
    rows.forEach((r) => {
      const val = String(r[statusField.name] || "").toLowerCase();
      if (val) counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }, [rows, statusField]);

  const vehicleComplianceAlerts = useMemo(() => {
    if (resource.key !== "vehicles") return { expired: [], dueSoon: [] };
    const docMeta = [
      { key: "insuranceExpiryDate", label: "Insurance" },
      { key: "fitnessExpiryDate", label: "Fitness Certificate" },
      { key: "permitExpiryDate", label: "National Permit" },
      { key: "pucExpiryDate", label: "PUC Emission" },
      { key: "roadTaxExpiryDate", label: "Road Tax" },
      { key: "rcExpiryDate", label: "RC Registration" },
    ];
    const expired = [];
    const dueSoon = [];
    rows.forEach((v) => {
      const isMkt =
        v.ownerType === "market" ||
        v.ownership === "market" ||
        Boolean(v.brokerName);
      const brokerTag = v.brokerName || v.ownerName || "";
      const truckNo = isMkt
        ? `${v.vehicleNumber || v.plateNumber || "Truck"} [Market Lorry${brokerTag ? ` • ${brokerTag}` : ""}]`
        : v.vehicleNumber || v.plateNumber || "Truck";

      docMeta.forEach((d) => {
        const val = v[d.key];
        if (val) {
          const diffDays = Math.ceil(
            (new Date(val).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
          );
          if (diffDays < 0) {
            expired.push({
              truckNo,
              vehicleId: v._id || v.id,
              doc: d.label,
              days: Math.abs(diffDays),
              date: val,
              isMarket: isMkt,
              brokerName: brokerTag,
            });
          } else if (diffDays <= 15) {
            dueSoon.push({
              truckNo,
              vehicleId: v._id || v.id,
              doc: d.label,
              days: diffDays,
              date: val,
              isMarket: isMkt,
              brokerName: brokerTag,
            });
          }
        }
      });
    });
    return { expired, dueSoon };
  }, [resource.key, rows]);

  const kpiData = useMemo(() => {
    const key = resource.key;
    const total = rows.length;

    if (key === "vehicles") {
      const inTransit = rows.filter(
        (r) =>
          String(r.status).toLowerCase().includes("transit") ||
          String(r.status).toLowerCase().includes("trip"),
      ).length;
      const yard = rows.filter(
        (r) =>
          String(r.status).toLowerCase() === "active" ||
          String(r.status).toLowerCase() === "available",
      ).length;

      const expiredCount = vehicleComplianceAlerts.expired.length;
      const dueSoonCount = vehicleComplianceAlerts.dueSoon.length;

      return [
        {
          label: "Total Fleet Trucks",
          value: total,
          sub: "Registered transport trucks",
          icon: LucideIcons.Truck,
          color: "text-slate-900",
        },
        {
          label: "Available in Yard",
          value: yard,
          sub: `${inTransit} on road / transit`,
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Expired Compliance",
          value: expiredCount,
          sub:
            expiredCount > 0
              ? "Immediate RTO impound risk!"
              : "All active fleet compliant",
          icon: LucideIcons.AlertTriangle,
          color: expiredCount > 0 ? "text-rose-600" : "text-emerald-600",
        },
        {
          label: "Renewals Due (≤15 Days)",
          value: dueSoonCount,
          sub:
            dueSoonCount > 0 ? "Urgent renewals pending" : "No urgent renewals",
          icon: LucideIcons.Clock,
          color: dueSoonCount > 0 ? "text-amber-600" : "text-slate-600",
        },
      ];
    }

    if (key === "bookings") {
      const pending = rows.filter(
        (r) =>
          String(r.status).toLowerCase().includes("pending") ||
          String(r.status).toLowerCase().includes("confirm"),
      ).length;
      const delivered = rows.filter(
        (r) =>
          String(r.status).toLowerCase().includes("complete") ||
          String(r.status).toLowerCase().includes("deliver"),
      ).length;
      const totalFreight = rows.reduce(
        (acc, r) => acc + (Number(r.totalFreight) || 0),
        0,
      );
      return [
        {
          label: "Total Bookings",
          value: total,
          sub: "Cargo freight indents",
          icon: LucideIcons.BookOpen,
          color: "text-slate-900",
        },
        {
          label: "Pending Dispatch",
          value: pending,
          sub: "Awaiting truck assignment",
          icon: LucideIcons.Clock,
          color: "text-amber-600",
        },
        {
          label: "Fulfilled / Delivered",
          value: delivered,
          sub: "Completed orders",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Total Freight Value",
          value: `₹ ${totalFreight.toLocaleString("en-IN")}`,
          sub: "Indented cargo revenue",
          icon: LucideIcons.IndianRupee,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "fuels") {
      const totalLiters = rows.reduce(
        (acc, r) => acc + (Number(r.liters) || 0),
        0,
      );
      const totalCost = rows.reduce(
        (acc, r) => acc + (Number(r.totalAmount) || 0),
        0,
      );
      const avgRate =
        totalLiters > 0 ? (totalCost / totalLiters).toFixed(2) : "0";
      return [
        {
          label: "Fuel Entries",
          value: total,
          sub: "Diesel issue slips",
          icon: LucideIcons.Fuel,
          color: "text-slate-900",
        },
        {
          label: "Total Diesel",
          value: `${totalLiters.toLocaleString("en-IN")} Ltrs`,
          sub: "Dispensed across fleet",
          icon: LucideIcons.Fuel,
          color: "text-blue-600",
        },
        {
          label: "Total Fuel Spend",
          value: `₹ ${totalCost.toLocaleString("en-IN")}`,
          sub: "Diesel expenditure",
          icon: LucideIcons.IndianRupee,
          color: "text-amber-600",
        },
        {
          label: "Average Rate",
          value: `₹ ${avgRate} / Ltr`,
          sub: "Mean fuel price",
          icon: LucideIcons.TrendingUp,
          color: "text-emerald-600",
        },
      ];
    }

    if (key === "drivers") {
      const onTrip = rows.filter(
        (r) =>
          String(r.status).toLowerCase().includes("trip") ||
          String(r.status).toLowerCase().includes("transit"),
      ).length;
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Commercial Drivers",
          value: total,
          sub: "Heavy vehicle licensed crew",
          icon: LucideIcons.Users,
          color: "text-slate-900",
        },
        {
          label: "Available in Yard",
          value: Math.max(0, active - onTrip),
          sub: "Ready for trip dispatch",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "On Road Trips",
          value: onTrip,
          sub: "Currently en-route",
          icon: LucideIcons.Truck,
          color: "text-amber-600",
        },
        {
          label: "License Status",
          value: "HMV Compliant",
          sub: "Heavy vehicle verified",
          icon: LucideIcons.ShieldCheck,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "employees") {
      const drivers = rows.filter(
        (r) =>
          String(r.employeeType).toLowerCase() === "driver" ||
          String(r.designation).toLowerCase().includes("driver"),
      ).length;
      const mechanics = rows.filter(
        (r) =>
          String(r.employeeType).toLowerCase().includes("mechanic") ||
          String(r.designation).toLowerCase().includes("mechanic"),
      ).length;
      const managers = rows.filter(
        (r) =>
          String(r.employeeType).toLowerCase().includes("manager") ||
          String(r.employeeType).toLowerCase().includes("admin") ||
          String(r.employeeType).toLowerCase().includes("accountant"),
      ).length;
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Fleet Crew & Personnel",
          value: total,
          sub: "Registered transport workforce",
          icon: LucideIcons.UsersRound,
          color: "text-slate-900",
        },
        {
          label: "Commercial Drivers (HMV)",
          value: drivers,
          sub: "Heavy vehicle long-haul crew",
          icon: LucideIcons.Truck,
          color: "text-amber-600",
        },
        {
          label: "Workshop & Mechanics",
          value: mechanics,
          sub: "Depot maintenance crew",
          icon: LucideIcons.Wrench,
          color: "text-cyan-600",
        },
        {
          label: "Depot & Office Incharge",
          value: managers,
          sub: "Dispatch & billing officers",
          icon: LucideIcons.Building2,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "employee-advances") {
      const totalAmount = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const recovered = rows.reduce(
        (s, r) => s + (Number(r.recoveredAmount) || 0),
        0,
      );
      const outstanding = rows.reduce(
        (s, r) =>
          s +
          (Number(
            r.outstandingAmount != null
              ? r.outstandingAmount
              : Number(r.amount || 0) - Number(r.recoveredAmount || 0),
          ) || 0),
        0,
      );
      const pendingCount = rows.filter(
        (r) =>
          String(r.status).toLowerCase() !== "recovered" &&
          String(r.status).toLowerCase() !== "cancelled",
      ).length;
      return [
        {
          label: "Driver & Crew Advances",
          value: `₹ ${totalAmount.toLocaleString("en-IN")}`,
          sub: "Total trip advances issued",
          icon: LucideIcons.HandCoins,
          color: "text-slate-900",
        },
        {
          label: "Recovered via Payroll",
          value: `₹ ${recovered.toLocaleString("en-IN")}`,
          sub: "Settled against driver wages",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Pending Advance Dues",
          value: `₹ ${outstanding.toLocaleString("en-IN")}`,
          sub: `${pendingCount} active advance balances`,
          icon: LucideIcons.Clock,
          color: "text-amber-600",
        },
        {
          label: "Recovery Efficiency",
          value:
            totalAmount > 0
              ? `${((recovered / totalAmount) * 100).toFixed(1)}%`
              : "100%",
          sub: "Advance recovery rate",
          icon: LucideIcons.TrendingUp,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "payrolls") {
      const gross = rows.reduce((s, r) => s + (Number(r.grossSalary) || 0), 0);
      const ot = rows.reduce((s, r) => s + (Number(r.overtimeAmount) || 0), 0);
      const advances = rows.reduce(
        (s, r) => s + (Number(r.advanceDeduction) || 0),
        0,
      );
      const net = rows.reduce((s, r) => s + (Number(r.netSalary) || 0), 0);
      return [
        {
          label: "Gross Fleet Payroll",
          value: `₹ ${gross.toLocaleString("en-IN")}`,
          sub: "Total monthly wage liability",
          icon: LucideIcons.Calculator,
          color: "text-slate-900",
        },
        {
          label: "Driver Allowance & OT",
          value: `₹ ${ot.toLocaleString("en-IN")}`,
          sub: "Highway allowances & extra duty",
          icon: LucideIcons.Truck,
          color: "text-indigo-600",
        },
        {
          label: "Advance Deductions",
          value: `₹ ${advances.toLocaleString("en-IN")}`,
          sub: "Recovered advance deductions",
          icon: LucideIcons.HandCoins,
          color: "text-amber-600",
        },
        {
          label: "Net Wages Disbursable",
          value: `₹ ${net.toLocaleString("en-IN")}`,
          sub: "Net take-home crew pay",
          icon: LucideIcons.IndianRupee,
          color: "text-emerald-600",
        },
      ];
    }

    if (key === "salary-payments") {
      const totalDisbursed = rows.reduce(
        (s, r) => s + (Number(r.amount) || 0),
        0,
      );
      const bankTransfers = rows
        .filter((r) =>
          ["bank_transfer", "neft", "rtgs", "imps", "upi"].includes(
            String(r.paymentMode).toLowerCase(),
          ),
        )
        .reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const cashDisbursed = rows
        .filter((r) => String(r.paymentMode).toLowerCase() === "cash")
        .reduce((s, r) => s + (Number(r.amount) || 0), 0);
      return [
        {
          label: "Total Wages Disbursed",
          value: `₹ ${totalDisbursed.toLocaleString("en-IN")}`,
          sub: `${rows.length} payment vouchers issued`,
          icon: LucideIcons.Receipt,
          color: "text-slate-900",
        },
        {
          label: "Bank & NEFT Transfers",
          value: `₹ ${bankTransfers.toLocaleString("en-IN")}`,
          sub: "Direct crew account credit",
          icon: LucideIcons.Building2,
          color: "text-indigo-600",
        },
        {
          label: "Depot Cash Disbursal",
          value: `₹ ${cashDisbursed.toLocaleString("en-IN")}`,
          sub: "Yard cash salary payouts",
          icon: LucideIcons.HandCoins,
          color: "text-emerald-600",
        },
        {
          label: "Payout Compliance",
          value: "100%",
          sub: "Disbursement logged",
          icon: LucideIcons.ShieldCheck,
          color: "text-blue-600",
        },
      ];
    }

    if (key === "parties") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      const gst = rows.filter((r) => Boolean(r.gstNumber)).length;
      return [
        {
          label: "Freight Clients & Parties",
          value: total,
          sub: "Registered billing accounts",
          icon: LucideIcons.Users,
          color: "text-slate-900",
        },
        {
          label: "GST Registered Clients",
          value: gst,
          sub: "Tax compliant billing",
          icon: LucideIcons.ShieldCheck,
          color: "text-emerald-600",
        },
        {
          label: "Active Consignor Accounts",
          value: active,
          sub: "Active for freight dispatch",
          icon: LucideIcons.CheckCircle2,
          color: "text-indigo-600",
        },
        {
          label: "Credit & Ledger Desk",
          value: "Operational",
          sub: "Invoice & freight billing active",
          icon: LucideIcons.Receipt,
          color: "text-amber-600",
        },
      ];
    }

    if (key === "vendors") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      const gst = rows.filter((r) => Boolean(r.gstNumber)).length;
      return [
        {
          label: "Transporter & Hired Fleet",
          value: total,
          sub: "Registered transport brokers & owners",
          icon: LucideIcons.Building2,
          color: "text-slate-900",
        },
        {
          label: "GST Verified Transporters",
          value: gst,
          sub: "Input tax credit compliant",
          icon: LucideIcons.ShieldCheck,
          color: "text-emerald-600",
        },
        {
          label: "Active Fleet Partners",
          value: active,
          sub: "Available for trip assignment",
          icon: LucideIcons.Truck,
          color: "text-amber-600",
        },
        {
          label: "Hire Payables Desk",
          value: "Verified",
          sub: "Brokerage & hired truck billing",
          icon: LucideIcons.WalletCards,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "cities") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Transit Stations & Hubs",
          value: total,
          sub: "Highway logistics nodes",
          icon: LucideIcons.MapPin,
          color: "text-slate-900",
        },
        {
          label: "Operational Hubs",
          value: active,
          sub: "Active loading & delivery points",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Primary Fleet Depot",
          value: activeCompany?.city
            ? `${activeCompany.city} (HQ)`
            : "Central (HQ)",
          sub: `${activeCompany?.city || "Central"} yard`,
          icon: LucideIcons.Building2,
          color: "text-amber-600",
        },
        {
          label: "Highway Corridors",
          value: "Mumbai • Guj • Pune",
          sub: "Monitored transit routes",
          icon: LucideIcons.Route,
          color: "text-indigo-600",
        },
      ];
    }

    if (key === "products") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Cargo Commodities",
          value: total,
          sub: "Registered freight classes",
          icon: LucideIcons.Package,
          color: "text-slate-900",
        },
        {
          label: "Active Cargo Types",
          value: active,
          sub: "Permitted transit goods",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Packaging Standards",
          value: "MT / Bags / Drums",
          sub: "Standardized cargo units",
          icon: LucideIcons.Boxes,
          color: "text-indigo-600",
        },
        {
          label: "e-Way Bill Compliance",
          value: "100%",
          sub: "HSN classification ready",
          icon: LucideIcons.ShieldCheck,
          color: "text-amber-600",
        },
      ];
    }

    if (key === "consignors") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      const gst = rows.filter((r) => Boolean(r.gstNumber)).length;
      return [
        {
          label: "Shipping Consignors",
          value: total,
          sub: "Goods dispatch senders",
          icon: LucideIcons.Users,
          color: "text-slate-900",
        },
        {
          label: "GST Verified Consignors",
          value: gst,
          sub: "Factory & godown verified",
          icon: LucideIcons.ShieldCheck,
          color: "text-emerald-600",
        },
        {
          label: "Active Dispatch Accounts",
          value: active,
          sub: "Open consignment accounts",
          icon: LucideIcons.CheckCircle2,
          color: "text-indigo-600",
        },
        {
          label: "Dispatch Origin Hub",
          value: "Central Yard",
          sub: `${activeCompany?.city || "Regional"} & pickup hubs`,
          icon: LucideIcons.MapPin,
          color: "text-amber-600",
        },
      ];
    }

    if (key === "consignees") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      const gst = rows.filter((r) => Boolean(r.gstNumber)).length;
      return [
        {
          label: "Destination Consignees",
          value: total,
          sub: "Goods delivery receivers",
          icon: LucideIcons.ShieldCheck,
          color: "text-slate-900",
        },
        {
          label: "GST Verified Receivers",
          value: gst,
          sub: "Delivery point tax registered",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Active Delivery Points",
          value: active,
          sub: "Unloading terminals",
          icon: LucideIcons.MapPin,
          color: "text-indigo-600",
        },
        {
          label: "POD Verification Desk",
          value: "Automated",
          sub: "Proof of delivery clearance",
          icon: LucideIcons.FileCheck,
          color: "text-amber-600",
        },
      ];
    }

    if (key === "users") {
      const isFilteredComp = Boolean(filters.companyId);
      const scopedUsers = isFilteredComp
        ? rows.filter((r) => {
            const compId =
              typeof r.companyId === "object" ? r.companyId?._id : r.companyId;
            if (filters.companyId === "platform") return !compId;
            return String(compId || "") === String(filters.companyId);
          })
        : rows;

      const superAdmins = scopedUsers.filter(
        (r) => r.role === "super_admin" || r.role === "admin",
      ).length;
      const dispatchers = scopedUsers.filter(
        (r) => r.role === "manager",
      ).length;
      const accountants = scopedUsers.filter(
        (r) => r.role === "accountant",
      ).length;

      const selectedComp =
        filters.companyId &&
        filters.companyId !== "platform" &&
        filters.companyId !== "all"
          ? (companyList || []).find((c) => c._id === filters.companyId) ||
            (activeCompany?._id === filters.companyId ? activeCompany : null)
          : null;

      const crewSub = selectedComp
        ? `${selectedComp.name} (${scopedUsers.length}) • Total in Registry: ${rows.length}`
        : filters.companyId === "platform"
          ? `Platform Crew (${scopedUsers.length}) • Total in Registry: ${rows.length}`
          : `Authorized system operators • Total: ${rows.length}`;

      return [
        {
          label: "TMS Control Tower Crew",
          value: scopedUsers.length,
          sub: crewSub,
          icon: LucideIcons.ShieldCheck,
          color: "text-slate-900",
        },
        {
          label: "Fleet Command (Admins)",
          value: superAdmins,
          sub: selectedComp
            ? `Admins in ${selectedComp.name}`
            : "Central authorization access",
          icon: LucideIcons.Shield,
          color: "text-amber-600",
        },
        {
          label: "Highway Dispatch Officers",
          value: dispatchers,
          sub: selectedComp
            ? `Dispatchers in ${selectedComp.name}`
            : "Trip & operations dispatchers",
          icon: LucideIcons.Route,
          color: "text-indigo-600",
        },
        {
          label: "Freight Accounts & Billing",
          value: accountants,
          sub: selectedComp
            ? `Accounts in ${selectedComp.name}`
            : "Invoicing & payments",
          icon: LucideIcons.Receipt,
          color: "text-emerald-600",
        },
      ];
    }

    if (key === "companies") {
      const active = rows.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Transport Companies & Depots",
          value: total,
          sub: "Operating transport entities",
          icon: LucideIcons.Building2,
          color: "text-slate-900",
        },
        {
          label: "Active Operating Branches",
          value: active,
          sub: "Regional depot hubs",
          icon: LucideIcons.CheckCircle2,
          color: "text-emerald-600",
        },
        {
          label: "Central Head Depot",
          value: `${activeCompany?.city || "Central"} Yard`,
          sub: `${activeCompany?.name || "Operating"} logistics`,
          icon: LucideIcons.Truck,
          color: "text-amber-600",
        },
        {
          label: "Multi-Depot Routing",
          value: "Enabled",
          sub: "Shared fleet coordination",
          icon: LucideIcons.Route,
          color: "text-indigo-600",
        },
      ];
    }

    return [
      {
        label: "Total Registry",
        value: total,
        sub: "System records in depot",
        icon: LucideIcons.Layers,
        color: "text-slate-900",
      },
      {
        label: "Filtered Active",
        value: filtered.length,
        sub: "Matching active criteria",
        icon: LucideIcons.CheckCircle2,
        color: "text-emerald-600",
      },
      {
        label: "Operations Desk",
        value: resource.singular,
        sub: `${activeCompany?.city || "Central"} Hub`,
        icon: LucideIcons.Building2,
        color: "text-amber-700",
      },
      {
        label: totalSum != null ? "Total Registry Value" : "Compliance Status",
        value:
          totalSum != null
            ? `₹ ${totalSum.toLocaleString("en-IN")}`
            : "Operational",
        sub:
          totalSum != null
            ? "Aggregated filtered sum"
            : "Fleet active & compliant",
        icon:
          totalSum != null ? LucideIcons.IndianRupee : LucideIcons.ShieldCheck,
        color: "text-indigo-600",
      },
    ];
  }, [rows, filtered, resource, totalSum]);

  const transportSubtitles = {
    vehicles: "Fleet Management • Commercial Goods Vehicles & Heavy Trucks",
    drivers:
      "Commercial Drivers • Heavy Goods Vehicle (HMV) Licensed Crew & Highway Transit Operators",
    bookings: "Transport Bookings • Freight Orders & Cargo Indents",
    "supply-orders": "Order Fulfillment • Vehicle Supply Indents",
    "do-received": "Client Orders • Client Delivery Orders (D.O. Register)",
    fuels: "Fleet Energy • Diesel Dispensation & Fuel Vouchers",
    "vehicle-documents": "Statutory Compliance • Permits, Fitness & Insurance",
    maintenances: "Fleet Maintenance • Workshop Job Cards & Repairs",
    tyres: "Tyre Management • Serial Tracking & Axle Fitment",
    "customer-invoices": "Party Account • Freight Billing & Ledger",
    "customer-payments": "Accounts Receivable • Freight Payments Received",
    "vendor-bills": "Market Lorry AC • Hired Lorries & Broker Accounts",
    expenses:
      "Driver Expenses • Diesel, Toll, Daily Allowance, Urea & En Route Road Expenses",
    "driver-trip-settlements":
      "Company Lorry Settlement • Advance Given, Trip Expenses & Balance Settlement",
    payrolls:
      "Fleet Payroll & Wages • Monthly Driver Trip Allowances, Overtime, Advance Deductions & Net Pay",
    "employee-advances":
      "Crew Advances & Allowances • Driver Highway Trip Advances, Fuel/Toll Advances & Salary Recoveries",
    "salary-payments":
      "Salary Disbursements • Driver Wages & Staff Salary Payment Vouchers, NEFT & Cash Slips",
    employees:
      "Fleet Staff & Crew • Heavy Vehicle Drivers, Mechanics, Yard Supervisors & Depot Personnel",
    parties:
      "Freight Client Master • Commercial Consignors, Shippers & Billing Parties",
    vendors:
      "Transporter & Hired Fleet Master • Market Truck Owners, Fleet Brokers & Logistics Partners",
    consignors:
      "Shipping Consignors • Industrial Goods Senders & Warehouse Dispatch Origins",
    consignees:
      "Receiving Consignees • Destination Delivery Godowns, Unloading Receivers & POD Points",
    cities:
      "Highway Transit Corridors • Loading Origins, Delivery Terminals, Toll Points & Border Checkposts",
    products:
      "Freight Commodity Master • Cargo Types, Packaging Standards (MT, Bags, Barrels) & HSN Compliance",
    users:
      "TMS Operator & Control Tower Access • Fleet Dispatchers, Accounts Officers & System RBAC",
    companies:
      "Transport Entity & Depot Master • Registered Operating Branches, Central Yards & GST Units",
  };

  const tableSummary = useMemo(() => {
    if (!filtered || filtered.length === 0) return null;
    const key = resource.key;

    if (key === "bookings") {
      const totalFreight = filtered.reduce(
        (s, r) =>
          s +
          (Number(r.totalFreight) ||
            Number(
              (r.billingRate || 0) * (r.loadingWeight || r.quantity || 1),
            ) ||
            0),
        0,
      );
      const advance = filtered.reduce(
        (s, r) => s + (Number(r.advanceAmount) || 0),
        0,
      );
      const weight = filtered.reduce(
        (s, r) => s + (Number(r.loadingWeight || r.quantity || r.weight) || 0),
        0,
      );
      return [
        { label: "Total Indents", value: `${filtered.length} Bookings` },
        {
          label: "Cargo Weight",
          value: `${weight.toLocaleString("en-IN", { maximumFractionDigits: 2 })} MT`,
        },
        {
          label: "Total Freight Value",
          value: `₹ ${totalFreight.toLocaleString("en-IN")}`,
          highlight: true,
        },
        {
          label: "Advance Booked",
          value: `₹ ${advance.toLocaleString("en-IN")}`,
        },
      ];
    }

    if (key === "fuels") {
      const totalLiters = filtered.reduce(
        (s, r) => s + (Number(r.liters) || 0),
        0,
      );
      const totalCost = filtered.reduce(
        (s, r) => s + (Number(r.totalAmount) || 0),
        0,
      );
      const avgRate =
        totalLiters > 0 ? (totalCost / totalLiters).toFixed(2) : "0";
      return [
        { label: "Diesel Slips", value: `${filtered.length} Slips` },
        {
          label: "Total Diesel Dispensed",
          value: `${totalLiters.toLocaleString("en-IN")} Ltrs`,
          highlight: true,
        },
        {
          label: "Total Diesel Expenditure",
          value: `₹ ${totalCost.toLocaleString("en-IN")}`,
        },
        { label: "Average Diesel Price", value: `₹ ${avgRate} / Ltr` },
      ];
    }

    if (key === "customer-invoices") {
      const totalRate = filtered.reduce(
        (s, r) =>
          s +
          Number(
            r.grandTotal ??
              r.freightAmount ??
              r.totalAmount ??
              r.freightRate ??
              0,
          ),
        0,
      );
      const advTotal = filtered.reduce(
        (s, r) => s + Number(r.advanceReceived ?? 0),
        0,
      );
      const balPaidTotal = filtered.reduce((s, r) => {
        const rateVal = Number(
          r.grandTotal ??
            r.freightAmount ??
            r.totalAmount ??
            r.freightRate ??
            0,
        );
        const advVal = Number(r.advanceReceived ?? 0);
        const mlVal = Number(r.munshiyanaML ?? 0);
        const tdsVal = Number(r.tdsAmount ?? 0);
        const netDue = Math.max(0, rateVal - advVal - mlVal - tdsVal);
        const isPaid =
          r.paymentStatus === "paid" ||
          Number(r.outstandingAmount) === 0 ||
          (netDue > 0 && Number(r.paidAmount || 0) >= netDue);
        const paidBal = isPaid
          ? Number(r.paidAmount) || netDue
          : Number(r.paidAmount || 0);
        return s + paidBal;
      }, 0);
      const balance = filtered.reduce(
        (s, r) =>
          s +
          (r.paymentStatus === "paid"
            ? 0
            : Number(
                r.outstandingAmount !== undefined
                  ? r.outstandingAmount
                  : Math.max(
                      0,
                      Number(r.freightRate ?? r.totalAmount ?? 0) -
                        Number(r.advanceReceived ?? 0) -
                        Number(r.munshiyanaML ?? 0) -
                        Number(r.tdsAmount ?? 0) -
                        Number(r.paidAmount ?? 0),
                    ),
              )),
        0,
      );
      return [
        {
          label: "Total Party Account Entries",
          value: `${filtered.length} Entries`,
        },
        {
          label: "Total Freight (RATE)",
          value: `₹ ${totalRate.toLocaleString("en-IN")}`,
          highlight: true,
        },
        {
          label: "Advance Received (ADV)",
          value: `₹ ${advTotal.toLocaleString("en-IN")}`,
          textClass: "text-emerald-400 font-bold",
        },
        {
          label: "Balance Received (BAL PAID)",
          value: `₹ ${balPaidTotal.toLocaleString("en-IN")}`,
          textClass: "text-emerald-400 font-bold",
        },
        {
          label: "Pending Balance (BALANCE)",
          value: `₹ ${balance.toLocaleString("en-IN")}`,
          textClass: balance > 0 ? "text-rose-400 font-bold" : "text-slate-400",
        },
      ];
    }

    if (key === "customer-payments" || key === "vendor-payments") {
      const totalPaid = filtered.reduce(
        (s, r) => s + (Number(r.amount) || Number(r.paidAmount) || 0),
        0,
      );
      return [
        { label: "Payment Vouchers", value: `${filtered.length} Vouchers` },
        {
          label: "Total Amount Settled",
          value: `₹ ${totalPaid.toLocaleString("en-IN")}`,
          highlight: true,
        },
      ];
    }

    if (key === "vendor-bills") {
      const totalFreight = filtered.reduce(
        (s, r) =>
          s +
          (Number(r.hireRate) ||
            Number(r.grandTotal) ||
            Number(r.totalAmount) ||
            0),
        0,
      );
      const totalAdv = filtered.reduce(
        (s, r) => s + (Number(r.paidAmount) || 0),
        0,
      );
      const totalBal = filtered.reduce(
        (s, r) =>
          s +
          (r.outstandingAmount !== undefined
            ? Number(r.outstandingAmount)
            : Math.max(
                0,
                (Number(r.hireRate) || 0) - (Number(r.paidAmount) || 0),
              )),
        0,
      );
      return [
        { label: "Market Lorries", value: `${filtered.length} Entries` },
        {
          label: "Total Freight (RATE)",
          value: `₹ ${totalFreight.toLocaleString("en-IN")}`,
          highlight: true,
        },
        {
          label: "Total Advance (ADV)",
          value: `₹ ${totalAdv.toLocaleString("en-IN")}`,
        },
        {
          label: "Payable Balance (BALANCE)",
          value: `₹ ${totalBal.toLocaleString("en-IN")}`,
          textClass: "text-red-400",
        },
      ];
    }

    if (key === "expenses") {
      const totalExp = filtered.reduce(
        (s, r) => s + (Number(r.amount) || 0),
        0,
      );
      return [
        { label: "Driver Expense Slips", value: `${filtered.length} Vouchers` },
        {
          label: "Total Driver Expenses",
          value: `₹ ${totalExp.toLocaleString("en-IN")}`,
          highlight: true,
        },
      ];
    }

    if (key === "driver-trip-settlements") {
      const totalAdv = filtered.reduce(
        (s, r) => s + (Number(r.advanceGiven) || 0),
        0,
      );
      const totalExp = filtered.reduce(
        (s, r) => s + (Number(r.totalDriverExpenditure) || 0),
        0,
      );
      const netPayable = filtered.reduce(
        (s, r) => s + (Number(r.netPayableToDriver) || 0),
        0,
      );
      return [
        { label: "Trip Settlements", value: `${filtered.length} Vouchers` },
        {
          label: "Total Driver Advances",
          value: `₹ ${totalAdv.toLocaleString("en-IN")}`,
        },
        {
          label: "Total En Route Expenses",
          value: `₹ ${totalExp.toLocaleString("en-IN")}`,
          textClass: "text-amber-400",
        },
        {
          label: "Net Balance Settled",
          value: `₹ ${netPayable.toLocaleString("en-IN")}`,
          highlight: true,
        },
      ];
    }

    if (key === "vehicles") {
      const active = filtered.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      const maintenance = filtered.filter(
        (r) =>
          String(r.status).toLowerCase().includes("maintenance") ||
          String(r.status).toLowerCase().includes("workshop"),
      ).length;
      return [
        {
          label: "Filtered Fleet",
          value: `${filtered.length} Commercial Trucks`,
        },
        {
          label: "Active On Highway",
          value: `${active} Vehicles`,
          textClass: "text-emerald-400",
        },
        {
          label: "In Workshop / Repairs",
          value: `${maintenance} Vehicles`,
          textClass: "text-amber-400",
        },
      ];
    }

    if (key === "vendors") {
      const gstCount = filtered.filter((r) => Boolean(r.gstNumber)).length;
      const activeCount = filtered.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        {
          label: "Filtered Transporters",
          value: `${filtered.length} Partners`,
        },
        {
          label: "GST Registered",
          value: `${gstCount} Brokers`,
          highlight: true,
        },
        {
          label: "Active for Fleet Hire",
          value: `${activeCount} Transporters`,
          textClass: "text-emerald-400",
        },
      ];
    }

    if (key === "users") {
      const superAdminCount = filtered.filter(
        (r) => r.role === "super_admin",
      ).length;
      const accountantCount = filtered.filter(
        (r) => r.role === "accountant",
      ).length;
      return [
        { label: "Total Users", value: `${filtered.length} Users` },
        {
          label: "Super Admin",
          value: `${superAdminCount} Super Admin`,
          highlight: true,
        },
        {
          label: "Accountants",
          value: `${accountantCount} Accountants`,
          textClass: "text-emerald-400",
        },
      ];
    }

    if (key === "companies") {
      const activeCount = filtered.filter(
        (r) => String(r.status).toLowerCase() === "active",
      ).length;
      return [
        { label: "Transport Entities", value: `${filtered.length} Companies` },
        {
          label: "Operational Depots",
          value: `${activeCount} Units`,
          highlight: true,
        },
      ];
    }

    return null;
  }, [filtered, resource.key]);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-amber-500/10 text-amber-600">
              <LucideIcons.Truck className="h-3.5 w-3.5" />
            </span>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-700">
              {transportSubtitles[resource.key] ||
                `Transport Operations • ${activeCompany?.name || "Operating Company"}`}
            </p>
          </div>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
            {resource.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {filtered.length} total operational records in registry ·{" "}
            {activeCompany?.city
              ? `${activeCompany.city} Central Dispatch Hub`
              : "Central Dispatch Hub"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resource.key === "payrolls" && canCreate && (
            <Button
              onClick={() => openForm()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-xs flex items-center gap-1.5"
            >
              <LucideIcons.Zap className="h-4 w-4" />
              Quick Auto-Payroll
            </Button>
          )}
          {canCreate && (
            <Button
              onClick={() => openForm()}
              className="bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black hover:from-amber-400 hover:to-amber-500 shadow-sm shadow-amber-500/20"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              Add {resource.singular}
            </Button>
          )}
          <Button variant="secondary" onClick={exportToExcel}>
            <Download className="h-4 w-4" />
            Export Excel
          </Button>
          <Button variant="secondary" onClick={load}>
            <RefreshCcw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>
      {/* Dynamic Operational KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpiData.map((item, idx) => {
          const Icon = item.icon || LucideIcons.Layers;
          return (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {item.label}
                </span>
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-700">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p
                className={`mt-1 font-mono text-xl sm:text-2xl font-black truncate ${item.color || "text-slate-900"}`}
              >
                {item.value}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                {item.sub}
              </p>
            </div>
          );
        })}
      </div>
      {/* Setup & Admin Transport Logistics Master Notice Banner */}
      {[
        "parties",
        "vendors",
        "products",
        "cities",
        "consignors",
        "consignees",
        "users",
        "companies",
      ].includes(resource.key) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent p-4 text-xs text-slate-800">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500 text-slate-950 font-black shadow-xs">
              <LucideIcons.ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="font-black text-slate-950 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <span>
                  {activeCompany?.name || "Operating Company"} • Master
                  Configuration
                </span>
                <span className="rounded bg-amber-200/90 px-1.5 py-0.2 text-[9px] font-bold text-amber-900">
                  VERIFIED MASTER
                </span>
              </p>
              <p className="mt-0.5 text-slate-600 text-[11px] leading-relaxed">
                {resource.key === "parties" &&
                  "Commercial Client Master is integrated with e-Way Bill pickup, GST Invoicing, and Ledger receivables."}
                {resource.key === "vendors" &&
                  "Transporter & Broker Master records attached trucks, market brokerage brokers, and freight hire payables."}
                {resource.key === "products" &&
                  "Commodity Master standardizes industrial freight items, HSN tax classifications, and packaging units (MT, Bags, Barrels)."}
                {resource.key === "cities" &&
                  "Highway Transit Stations & Corridors govern dispatch routes, toll points, checkposts, and origin-to-destination delivery hubs."}
                {resource.key === "consignors" &&
                  "Consignor Master manages verified goods loading points and shipping consignor entities with GST compliance."}
                {resource.key === "consignees" &&
                  "Consignee Master tracks delivery unloading points, destination godowns, and Proof of Delivery (POD) clearance."}
                {resource.key === "users" &&
                  "TMS Operator Directory manages Role-Based Access Control (RBAC) for Central Command, Dispatchers, and Accounts officers."}
                {resource.key === "companies" &&
                  "Multi-tenant Company & Branch Master defines legal operating transport entities, GSTIN registrations, and central depot hubs."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/settings"
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50 transition shadow-2xs"
            >
              <LucideIcons.SlidersHorizontal className="h-3.5 w-3.5 text-amber-600" />
              <span>Depot Settings</span>
            </a>
          </div>
        </div>
      )}
      {/* Vehicle RTO & Compliance Alert Banner */}
      {resource.key === "vehicles" &&
        (vehicleComplianceAlerts.expired.length > 0 ||
          vehicleComplianceAlerts.dueSoon.length > 0) && (
          <div className="space-y-2.5">
            {vehicleComplianceAlerts.expired.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-950 shadow-xs">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-600 text-white font-black shadow-xs">
                    <LucideIcons.AlertTriangle className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-black text-rose-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>Critical Fleet Compliance Alert</span>
                      <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider">
                        {vehicleComplianceAlerts.expired.length} Expired
                      </span>
                    </p>
                    <p className="mt-0.5 text-rose-800 text-[11px] leading-relaxed">
                      Immediate RTO fine or highway seizure risk. The following
                      registered transport vehicles have expired statutory
                      documents:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {vehicleComplianceAlerts.expired
                        .slice(0, 10)
                        .map((item, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 border border-rose-300 px-2 py-1 text-[11px] font-bold text-rose-900 shadow-2xs"
                          >
                            <LucideIcons.Truck className="h-3 w-3 text-rose-600" />
                            <span>
                              {item.truckNo}: {item.doc}
                            </span>
                            <span className="text-rose-600 font-mono text-[10px]">
                              ({item.days}d ago)
                            </span>
                          </span>
                        ))}
                      {vehicleComplianceAlerts.expired.length > 10 && (
                        <span className="text-[11px] font-bold text-rose-700 self-center">
                          +{vehicleComplianceAlerts.expired.length - 10} more
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {vehicleComplianceAlerts.dueSoon.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-950 shadow-xs">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500 text-slate-950 font-black shadow-xs">
                    <LucideIcons.Clock className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-black text-amber-950 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>Upcoming Document Renewals</span>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 uppercase tracking-wider">
                        {vehicleComplianceAlerts.dueSoon.length} Due Soon (≤15
                        Days)
                      </span>
                    </p>
                    <p className="mt-0.5 text-amber-800 text-[11px] leading-relaxed">
                      Renew fitness, insurance, or road permits promptly before
                      expiration to prevent dispatch delays:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {vehicleComplianceAlerts.dueSoon
                        .slice(0, 10)
                        .map((item, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 border border-amber-300 px-2 py-1 text-[11px] font-bold text-amber-950 shadow-2xs"
                          >
                            <LucideIcons.ShieldAlert className="h-3 w-3 text-amber-600" />
                            <span>
                              {item.truckNo}: {item.doc}
                            </span>
                            <span className="text-amber-700 font-mono text-[10px]">
                              ({item.days}d left)
                            </span>
                          </span>
                        ))}
                      {vehicleComplianceAlerts.dueSoon.length > 10 && (
                        <span className="text-[11px] font-bold text-amber-800 self-center">
                          +{vehicleComplianceAlerts.dueSoon.length - 10} more
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        {/* Special Company-Wise Tabs for Super Admin in Users Resource */}
        {resource.key === "users" && role === "super_admin" && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200/90 mb-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-800">
                <LucideIcons.Building2 className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                  Company View
                </p>
                <p className="text-[10px] text-slate-500">
                  Filter operators by transport company or overall master
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
              {/* All Companies Button */}
              <button
                type="button"
                onClick={() => setFilter("companyId", "")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all border cursor-pointer ${
                  !filters.companyId || filters.companyId === "all"
                    ? "bg-slate-900 border-slate-900 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                }`}
              >
                <LucideIcons.Layers className="h-3.5 w-3.5" />
                <span>All Companies (Overall)</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                    !filters.companyId || filters.companyId === "all"
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {rows.length}
                </span>
              </button>

              {/* Dynamic Company Buttons */}
              {(companyList || []).map((comp) => {
                const count = rows.filter((r) => {
                  const compId =
                    typeof r.companyId === "object"
                      ? r.companyId?._id
                      : r.companyId;
                  return String(compId || "") === String(comp._id);
                }).length;
                const active = filters.companyId === comp._id;
                const isCurrentActive = activeCompany?._id === comp._id;
                return (
                  <button
                    key={comp._id}
                    type="button"
                    onClick={() =>
                      setFilter("companyId", active ? "" : comp._id)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all border cursor-pointer ${
                      active
                        ? "bg-amber-600 border-amber-700 text-white shadow-xs ring-2 ring-amber-500/20"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-amber-50/60 hover:border-amber-300"
                    }`}
                  >
                    <LucideIcons.Building className="h-3.5 w-3.5" />
                    <span>{comp.name}</span>
                    {comp.code && (
                      <span
                        className={`text-[10px] uppercase font-black px-1 rounded ${
                          active
                            ? "bg-amber-800 text-amber-100"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {comp.code}
                      </span>
                    )}
                    {isCurrentActive && (
                      <span
                        className={`text-[9px] px-1 py-0.2 rounded font-black uppercase tracking-wider ${
                          active
                            ? "bg-amber-800 text-amber-100"
                            : "bg-emerald-100 text-emerald-800 border border-emerald-300/60"
                        }`}
                      >
                        Active Context
                      </span>
                    )}
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                        active
                          ? "bg-white text-amber-900"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {/* Platform Super Admins Button */}
              <button
                type="button"
                onClick={() =>
                  setFilter(
                    "companyId",
                    filters.companyId === "platform" ? "" : "platform",
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all border cursor-pointer ${
                  filters.companyId === "platform"
                    ? "bg-indigo-600 border-indigo-700 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                }`}
              >
                <LucideIcons.ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
                <span>Platform Fleet Command</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                    filters.companyId === "platform"
                      ? "bg-white text-indigo-900"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {
                    rows.filter((r) => {
                      const compId =
                        typeof r.companyId === "object"
                          ? r.companyId?._id
                          : r.companyId;
                      return !compId;
                    }).length
                  }
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Special Role Category Filters for Users */}
        {resource.key === "users" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {[
              { label: "All Users", value: "" },
              {
                label: "Super Admins",
                value: "super_admin",
                icon: LucideIcons.ShieldAlert,
              },
              {
                label: "Accountants",
                value: "accountant",
                icon: LucideIcons.Banknote,
              },
            ].map((cat) => {
              const active = (filters.role || "") === cat.value;
              const Icon = cat.icon;
              const baseRows = rows.filter((r) => {
                if (!filters.companyId || filters.companyId === "all")
                  return true;
                const rCompId =
                  typeof r.companyId === "object"
                    ? r.companyId?._id
                    : r.companyId;
                if (filters.companyId === "platform") return !rCompId;
                return String(rCompId || "") === String(filters.companyId);
              });
              const count = cat.value
                ? baseRows.filter(
                    (r) => String(r.role).toLowerCase() === cat.value,
                  ).length
                : baseRows.length;
              return (
                <button
                  key={cat.value}
                  onClick={() => setFilter("role", active ? "" : cat.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap border cursor-pointer ${
                    active
                      ? "bg-indigo-600 border-indigo-700 text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active
                        ? "bg-white text-indigo-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Special Transport Role Category Filters for Employees */}
        {resource.key === "employees" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {[
              { label: "All Fleet Personnel", value: "" },
              {
                label: "Commercial Drivers (HMV)",
                value: "driver",
                icon: LucideIcons.Truck,
              },
              {
                label: "Workshop Mechanics",
                value: "mechanic",
                icon: LucideIcons.Wrench,
              },
              {
                label: "Depot & Office Staff",
                value: "office_staff",
                icon: LucideIcons.Building2,
              },
              {
                label: "Branch Managers",
                value: "manager",
                icon: LucideIcons.ShieldCheck,
              },
              {
                label: "Freight Accounts",
                value: "accountant",
                icon: LucideIcons.Calculator,
              },
            ].map((cat) => {
              const active = (filters.employeeType || "") === cat.value;
              const Icon = cat.icon;
              const count = cat.value
                ? rows.filter(
                    (r) =>
                      String(r.employeeType).toLowerCase() === cat.value ||
                      (cat.value === "mechanic" &&
                        String(r.designation || "")
                          .toLowerCase()
                          .includes("mechanic")),
                  ).length
                : rows.length;
              return (
                <button
                  key={cat.value}
                  onClick={() =>
                    setFilter("employeeType", active ? "" : cat.value)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap border ${
                    active
                      ? "bg-indigo-600 border-indigo-700 text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active
                        ? "bg-white text-indigo-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Filter Pills for Vehicles (Company Fleet vs Market Lorry) */}
        {resource.key === "vehicles" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {[
              {
                label: "All Vehicles",
                value: "",
                icon: LucideIcons.Truck,
              },
              {
                label: "Company Fleet (Own)",
                value: "own",
                icon: LucideIcons.Building2,
              },
              {
                label: "Market Lorries (Broker)",
                value: "market",
                icon: LucideIcons.Briefcase,
              },
            ].map((cat) => {
              const active = (filters.ownerType || "") === cat.value;
              const Icon = cat.icon;
              const count = cat.value
                ? rows.filter((r) => {
                    const isMkt =
                      r.ownerType === "market" ||
                      r.ownership === "market" ||
                      Boolean(r.brokerName);
                    return cat.value === "market" ? isMkt : !isMkt;
                  }).length
                : rows.length;
              return (
                <button
                  key={cat.value}
                  onClick={() =>
                    setFilter("ownerType", active ? "" : cat.value)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap border cursor-pointer ${
                    active
                      ? "bg-amber-500 border-amber-600 text-slate-950 shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active
                        ? "bg-slate-950 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Filter Pills for Customer Master */}
        {resource.key === "customers" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {[
              {
                label: "All Customers",
                key: "status",
                value: "",
                icon: LucideIcons.Users,
              },
              {
                label: "Active Parties",
                key: "status",
                value: "active",
                icon: LucideIcons.CheckCircle2,
              },
              {
                label: "GST Registered",
                key: "hasGst",
                value: "true",
                icon: LucideIcons.Building2,
              },
              {
                label: "30 Days Credit",
                key: "paymentTerms",
                value: "credit_30",
                icon: LucideIcons.Clock,
              },
              {
                label: "Inactive Parties",
                key: "status",
                value: "inactive",
                icon: LucideIcons.Ban,
              },
            ].map((cat) => {
              const active =
                cat.key === "hasGst"
                  ? filters.hasGst === "true"
                  : (filters[cat.key] || "") === cat.value;
              const Icon = cat.icon;
              const count = rows.filter((r) => {
                if (cat.key === "hasGst")
                  return Boolean(r.gstNumber && r.gstNumber.trim());
                if (!cat.value) return true;
                return (
                  (r[cat.key] || "").toLowerCase() === cat.value.toLowerCase()
                );
              }).length;
              return (
                <button
                  key={cat.label}
                  onClick={() => {
                    if (cat.key === "hasGst") {
                      setFilter("hasGst", active ? "" : "true");
                    } else {
                      setFilter(cat.key, active ? "" : cat.value);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap border cursor-pointer ${
                    active
                      ? "bg-amber-500 border-amber-600 text-slate-950 shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active
                        ? "bg-slate-950 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Status Filter Pills */}
        {statusField &&
          (statusField.options?.length > 0 ||
            Object.keys(statusCounts).length > 0) && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              <button
                onClick={() => setFilter(statusField.name, "")}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap ${
                  !filters[statusField.name]
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                All Records ({rows.length})
              </button>
              {(
                statusField.options ||
                Object.keys(statusCounts).map((k) => ({
                  label: k.replaceAll("_", " "),
                  value: k,
                }))
              ).map((opt) => {
                const active =
                  String(filters[statusField.name] || "").toLowerCase() ===
                  String(opt.value).toLowerCase();
                const count =
                  statusCounts[String(opt.value).toLowerCase()] || 0;
                return (
                  <button
                    key={opt.value}
                    onClick={() =>
                      setFilter(statusField.name, active ? "" : opt.value)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all whitespace-nowrap border ${
                      active
                        ? "bg-amber-500 border-amber-600 text-slate-950 shadow-xs"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span className="capitalize">{opt.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                        active
                          ? "bg-slate-950 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={`Search ${resource.title.toLowerCase()}...`}
              className="pl-10"
            />
          </div>
          <Button variant="secondary" onClick={resetFilters}>
            <FilterX className="h-4 w-4" />
            Clear
          </Button>
        </div>

        {((resource.filterKeys && resource.filterKeys.length > 0) ||
          resource.dateKey) && (
          <div className="mt-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 items-end">
              {(resource.filterKeys || []).map((key) => {
                const field = resource.fields.find((f) => f.name === key);
                return field?.options ? (
                  <div key={key}>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      {field.label}
                    </label>
                    <Select
                      value={filters[key] || ""}
                      onChange={(e) => setFilter(key, e.target.value)}
                    >
                      <option value="">All {field.label}</option>
                      {field.options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null;
              })}

              {resource.dateKey && (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      From date
                    </label>
                    <Input
                      type="date"
                      value={filters.fromDate || ""}
                      onChange={(e) => setFilter("fromDate", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      To date
                    </label>
                    <Input
                      type="date"
                      value={filters.toDate || ""}
                      onChange={(e) => setFilter("toDate", e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="grid place-items-center py-28">
            <Spinner />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-24 text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
              <Search />
            </div>
            <h3 className="font-bold text-slate-800">No records found</h3>
            <p className="mt-1 text-sm text-slate-500">
              Try changing the search or filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {resource.key === "vehicles" ? (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 w-12">
                      #
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Vehicle
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Container Size / Type
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Owner
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Insurance
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      PUC
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Permit
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Fitness
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Status
                    </th>
                    <th className="px-4 py-3.5 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => {
                    const formatExpiryBadge = (dateVal) => {
                      if (!dateVal)
                        return (
                          <span className="text-slate-400 font-medium">—</span>
                        );
                      const d = new Date(dateVal);
                      if (isNaN(d.getTime()))
                        return (
                          <span className="text-slate-400 font-medium">—</span>
                        );
                      const formatted = d.toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      });
                      const diffDays = Math.ceil(
                        (d - new Date()) / (1000 * 60 * 60 * 24),
                      );
                      if (diffDays < 0) {
                        return (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-50 text-rose-700 border border-rose-300 shadow-2xs">
                            {formatted} (Exp)
                          </span>
                        );
                      }
                      if (diffDays <= 30) {
                        return (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs">
                            {formatted}
                          </span>
                        );
                      }
                      return (
                        <span className="inline-block px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200">
                          {formatted}
                        </span>
                      );
                    };

                    const isMkt =
                      row.ownerType === "market" ||
                      row.ownership === "market" ||
                      Boolean(row.brokerName);

                    return (
                      <tr
                        key={idOf(row)}
                        className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors border-b border-slate-100`}
                      >
                        <td className="px-4 py-3 text-xs font-bold text-slate-400">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-sm text-slate-950 tracking-tight">
                              {row.vehicleNumber || "—"}
                            </span>
                            {isMkt ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-900 border border-purple-200">
                                🚚 Market Lorry
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-200">
                                🏢 Fleet (Own)
                              </span>
                            )}
                            {row.rcDocument && (
                              <a
                                href={resolveDocUrl(row.rcDocument)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                                title="View / Download RC Book"
                              >
                                <LucideIcons.FileText className="h-3 w-3" />
                                <span>RC</span>
                              </a>
                            )}
                            {row.insuranceDocument && (
                              <a
                                href={resolveDocUrl(row.insuranceDocument)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                title="View Insurance Policy"
                              >
                                <LucideIcons.Shield className="h-3 w-3" />
                                <span>INS</span>
                              </a>
                            )}
                            {row.fitnessDocument && (
                              <a
                                href={resolveDocUrl(row.fitnessDocument)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                                title="View Fitness Certificate"
                              >
                                <LucideIcons.FileCheck className="h-3 w-3" />
                                <span>FIT</span>
                              </a>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-medium">
                            {row.vehicleName || row.make || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-black bg-emerald-100 text-emerald-950 border border-emerald-300">
                              📦 {row.containerSize || "20F"}
                            </span>
                            {row.vehicleType && (
                              <span className="inline-block px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                {row.vehicleType}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-medium mt-0.5">
                            {row.vehicleName || row.make || row.model || "—"}
                            {row.payloadCapacity ? ` • ${row.payloadCapacity}T Payload` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isMkt ? (
                            <div>
                              <div className="text-xs font-black text-purple-950 flex items-center gap-1">
                                <LucideIcons.Briefcase className="h-3.5 w-3.5 text-purple-700 shrink-0" />
                                <span>
                                  {(() => {
                                    const b = row.brokerName && !/^[0-9a-fA-F]{24}$/.test(row.brokerName) ? row.brokerName : null;
                                    const o = row.ownerName && !/^[0-9a-fA-F]{24}$/.test(row.ownerName) ? row.ownerName : null;
                                    return b || o || "Market Broker";
                                  })()}
                                </span>
                              </div>
                              {row.ownerPhone ? (
                                <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                                  <LucideIcons.Phone className="h-3 w-3 text-slate-400 shrink-0" />
                                  <span>{row.ownerPhone}</span>
                                </div>
                              ) : (
                                <div className="text-[10px] text-purple-600 font-semibold mt-0.5">
                                  Third-Party Lorry
                                </div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <div className="text-xs font-bold text-slate-800">
                                {row.ownerName && !/^[0-9a-fA-F]{24}$/.test(row.ownerName)
                                  ? row.ownerName
                                  : "Bhumi Container Service"}
                              </div>
                              <div className="text-[10px] text-emerald-700 font-bold">
                                🏢 Company Fleet
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatExpiryBadge(row.insuranceExpiryDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatExpiryBadge(row.pucExpiryDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatExpiryBadge(row.permitExpiryDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {formatExpiryBadge(row.fitnessExpiryDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {row.status &&
                            String(row.status).toLowerCase().includes("active")
                              ? "Active"
                              : row.status || "Active"}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex justify-end gap-1.5 items-center">
                            <button
                              type="button"
                              onClick={() => setViewing(row)}
                              className="rounded-lg p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
                              title="View Details"
                            >
                              <LucideIcons.Eye className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(row);
                                  setShow(true);
                                }}
                                className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                                title="Edit"
                              >
                                <LucideIcons.Edit2 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => remove(row)}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Delete"
                              >
                                <LucideIcons.Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : resource.key === "drivers" ? (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 w-12">
                      #
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Driver Info
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      License / Aadhaar
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Assigned Vehicle
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Salary
                    </th>
                    <th className="px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Status
                    </th>
                    <th className="px-4 py-3.5 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => {
                    const veh =
                      typeof row.assignedVehicleId === "object"
                        ? row.assignedVehicleId
                        : options?.vehicles?.find(
                            (v) =>
                              (v._id || v.id) === row.assignedVehicleId ||
                              (v._id || v.id) === row.vehicleId,
                          );

                    const expDate = row.licenseExpiryDate
                      ? new Date(row.licenseExpiryDate).toLocaleDateString(
                          "en-IN",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          },
                        )
                      : null;

                    return (
                      <tr
                        key={idOf(row)}
                        className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors border-b border-slate-100`}
                      >
                        <td className="px-4 py-3 text-xs font-bold text-slate-400">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-amber-500 text-slate-950 font-black text-sm flex items-center justify-center shrink-0 uppercase shadow-2xs">
                              {(row.name || "D").charAt(0)}
                            </div>
                            <div>
                              <span className="block text-sm font-bold text-slate-900 capitalize">
                                {row.name || "—"}
                              </span>
                              <span className="block text-xs text-slate-500 font-medium">
                                {row.phone || "—"}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                            <LucideIcons.CreditCard className="h-4 w-4 text-slate-600" />
                            <span>
                              {row.licenseNumber || row.aadhaarNumber || "—"}
                            </span>
                          </div>
                          {expDate && (
                            <span className="block text-xs text-slate-500 font-medium mt-0.5">
                              Exp: {expDate}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {veh ? (
                            <div>
                              <span className="block text-sm font-black text-slate-950 hover:text-amber-600 hover:underline cursor-pointer">
                                {veh.vehicleNumber}
                              </span>
                              <span className="block text-xs text-slate-500 font-medium">
                                {veh.vehicleName ||
                                  veh.make ||
                                  veh.model ||
                                  veh.vehicleType ||
                                  ""}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400 font-medium">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm font-bold text-slate-900 font-mono">
                          ₹
                          {Number(
                            row.monthlySalary || row.salary || 0,
                          ).toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {row.dutyStatus || row.status || "On Duty"}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex justify-end gap-1.5 items-center">
                            <button
                              type="button"
                              onClick={() => setViewing(row)}
                              className="rounded-lg p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
                              title="View Details"
                            >
                              <LucideIcons.Eye className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(row);
                                  setShow(true);
                                }}
                                className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                                title="Edit"
                              >
                                <LucideIcons.Edit2 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => remove(row)}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Delete"
                              >
                                <LucideIcons.Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : resource.key === "driver-trip-settlements" ? (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 w-8">
                      #
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DATE
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      LORRY NO
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DRIVER NO
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      PARTY NAME
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      MC
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      FROM
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      TO
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DELIVERY
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      POD
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      SKM
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      RKM
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-amber-700 whitespace-nowrap text-right">
                      TKM
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      RS
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-emerald-700 whitespace-nowrap text-right">
                      ADV
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      DISAL
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      TOLL
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      AC
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-amber-700 whitespace-nowrap text-right">
                      TOTAL
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-rose-700 whitespace-nowrap text-right">
                      BALANCE
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-center text-slate-700">
                      OK
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      URIY/
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      RTO
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                      EXTRA
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-emerald-700 whitespace-nowrap text-right">
                      FINAL
                    </th>
                    <th className="px-2.5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      REMARK
                    </th>
                    <th className="px-2.5 py-3 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => {
                    const vehLabel =
                      typeof row.vehicleId === "object"
                        ? row.vehicleId?.vehicleNumber
                        : options?.vehicles?.find(
                            (v) => (v._id || v.id) === row.vehicleId,
                          )?.vehicleNumber ||
                          row.vehicleNumber ||
                          "—";
                    const driverPhone =
                      row.driverPhone ||
                      (typeof row.driverId === "object"
                        ? row.driverId?.phone
                        : options?.drivers?.find(
                            (d) => (d._id || d.id) === row.driverId,
                          )?.phone) ||
                      "—";

                    const adv = Number(row.advanceGiven || 0);
                    const disal = Number(row.dieselExpense || 0);
                    const toll = Number(row.tollExpense || 0);
                    const ac = Number(
                      row.accountAdvance || row.totalDriverBata || 0,
                    );
                    const total = Number(
                      row.totalDriverExpenditure || disal + toll + ac,
                    );
                    const bal = Number(
                      row.netPayableToDriver !== undefined
                        ? row.netPayableToDriver
                        : adv - total,
                    );
                    const uriy = Number(row.ureaExpense || 0);
                    const rto = Number(row.policeRTOExpense || 0);
                    const extra = Number(
                      row.extraExpense || row.otherRoadExpense || 0,
                    );
                    const finalVal = Number(row.finalAmount || total + extra);
                    const isOk =
                      row.settlementStatus === "paid_settled" || row.isOk;

                    const formatDate = (d) => {
                      if (!d) return "—";
                      const dt = new Date(d);
                      if (isNaN(dt.getTime())) return String(d);
                      return dt.toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      });
                    };

                    return (
                      <tr
                        key={idOf(row)}
                        className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors border-b border-slate-100 text-xs`}
                      >
                        <td className="px-2.5 py-2.5 font-bold text-slate-400">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-2.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                          {formatDate(row.settlementDate)}
                        </td>
                        <td className="px-2.5 py-2.5 font-black text-slate-900 whitespace-nowrap">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-900 font-mono font-bold text-[11px]">
                            {vehLabel}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                          {driverPhone}
                        </td>
                        <td className="px-2.5 py-2.5 font-bold text-slate-800 whitespace-nowrap">
                          {row.partyName ||
                            (typeof row.partyId === "object"
                              ? row.partyId?.name
                              : options?.parties?.find(
                                  (p) => (p._id || p.id) === row.partyId,
                                )?.name) ||
                            "—"}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <span className="inline-block px-1.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold text-[10px]">
                            {row.containerSize || "22F"}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {row.fromLocation || "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {row.toLocation || "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap">
                          {formatDate(row.deliveryDate)}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap">
                          {row.podDate || "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {row.startKm
                            ? row.startKm.toLocaleString("en-IN")
                            : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {row.returnKm
                            ? row.returnKm.toLocaleString("en-IN")
                            : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-bold text-amber-500 whitespace-nowrap">
                          {row.totalKm
                            ? row.totalKm.toLocaleString("en-IN")
                            : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {row.rs ? row.rs.toLocaleString("en-IN") : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-bold text-emerald-600">
                            ₹ {adv.toLocaleString("en-IN")}
                          </div>
                          {row.advanceDate && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              {formatDate(row.advanceDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {disal ? `₹ ${disal.toLocaleString("en-IN")}` : "—"}
                          </div>
                          {row.dieselDate && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              {formatDate(row.dieselDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {toll ? `₹ ${toll.toLocaleString("en-IN")}` : "—"}
                          </div>
                          {row.tollDate && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              {formatDate(row.tollDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {ac ? `₹ ${ac.toLocaleString("en-IN")}` : "—"}
                          </div>
                          {row.acDate && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              {formatDate(row.acDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-black text-amber-600 whitespace-nowrap">
                          ₹ {total.toLocaleString("en-IN")}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 text-right font-mono font-black whitespace-nowrap ${
                            bal < 0
                              ? "text-blue-600"
                              : bal > 0
                                ? "text-rose-600"
                                : "text-slate-500"
                          }`}
                        >
                          ₹ {bal.toLocaleString("en-IN")}
                        </td>
                        <td className="px-2.5 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(isOk)}
                            onChange={async (e) => {
                              try {
                                const newSt = e.target.checked
                                  ? "paid_settled"
                                  : "draft";
                                await api.put(
                                  `/driver-trip-settlements/${row._id}`,
                                  {
                                    settlementStatus: newSt,
                                    isOk: e.target.checked,
                                  },
                                );
                                toast.success(
                                  e.target.checked
                                    ? "Marked as OK / Settled"
                                    : "Reverted to Draft",
                                );
                                load();
                              } catch (err) {
                                toast.error("Failed to update status");
                              }
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            title="Audit / Settled OK Checkbox"
                          />
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {uriy ? `₹ ${uriy.toLocaleString("en-IN")}` : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                          {rto ? `₹ ${rto.toLocaleString("en-IN")}` : "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {extra ? `₹ ${extra.toLocaleString("en-IN")}` : "—"}
                          </div>
                          {row.extraDate && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              {formatDate(row.extraDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                          ₹ {finalVal.toLocaleString("en-IN")}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-500 text-[11px] truncate max-w-[120px]">
                          {row.remarks || "—"}
                        </td>
                        <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1 items-center">
                            <button
                              type="button"
                              onClick={() => setViewing(row)}
                              className="rounded-lg p-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
                              title="View Details"
                            >
                              <LucideIcons.Eye className="h-3.5 w-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(row);
                                  setShow(true);
                                }}
                                className="rounded-lg p-1 text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                                title="Edit"
                              >
                                <LucideIcons.Edit2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => remove(row)}
                                className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Delete"
                              >
                                <LucideIcons.Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : resource.key === "vendor-bills" ? (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 w-10">
                      #
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DATE
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      LORRY NO
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      PARTY NAME
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      OWNER NAME
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      CC
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      FROM
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      TO
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DELIVERY
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      POD
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-amber-700 whitespace-nowrap text-right">
                      RATE
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 whitespace-nowrap text-right">
                      ADV
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      ADV DATE
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-indigo-700 whitespace-nowrap text-right">
                      EXPENSE
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-rose-700 whitespace-nowrap text-right">
                      BALANCE
                    </th>
                    <th className="px-3 py-3.5 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => {
                    const vehLabel =
                      row.vehicleNumber ||
                      (typeof row.vehicleId === "object"
                        ? row.vehicleId?.vehicleNumber
                        : options?.vehicles?.find(
                            (v) => (v._id || v.id) === row.vehicleId,
                          )?.vehicleNumber) ||
                      "—";
                    const ownerLabel =
                      (row.vendorId && typeof row.vendorId === "object"
                        ? row.vendorId?.vendorName
                        : null) ||
                      row.ownerName ||
                      row.vendorName ||
                      row.brokerName ||
                      (row.tripId && typeof row.tripId === "object"
                        ? row.tripId?.ownerName || row.tripId?.brokerName
                        : null) ||
                      options?.vendors?.find(
                        (v) => (v._id || v.id) === (row.vendorId?._id || row.vendorId),
                      )?.vendorName ||
                      "—";
                    const partyLabel =
                      row.partyName ||
                      (row.partyId && typeof row.partyId === "object"
                        ? row.partyId?.name
                        : null) ||
                      (row.tripId && typeof row.tripId === "object"
                        ? row.tripId?.partyName
                        : null) ||
                      options?.parties?.find(
                        (p) => (p._id || p.id) === (row.partyId?._id || row.partyId),
                      )?.name ||
                      "—";
                    const rateVal = Number(row.hireRate ?? row.grandTotal ?? 0);
                    const advVal = Number(row.paidAmount ?? 0);
                    const cattingVal = Number(row.catting || 0);
                    const extraVal = Number(row.extraExpense || row.otherCharges || 0);
                    const balVal =
                      row.outstandingAmount !== undefined
                        ? Number(row.outstandingAmount)
                        : Math.max(0, rateVal + extraVal - advVal - cattingVal);
                    const isSettled =
                      row.paymentStatus === "paid" ||
                      row.status === "settled" ||
                      Number(row.outstandingAmount) === 0 ||
                      balVal <= 0;

                    const formatDate = (d) => formatToDDMMYYYY(d);

                    return (
                      <tr
                        key={idOf(row)}
                        className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors border-b border-slate-100`}
                      >
                        <td className="px-3 py-3 text-xs font-bold text-slate-400">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {formatDate(row.billDate)}
                        </td>
                        <td className="px-3 py-3 text-xs font-black text-slate-900 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-900 font-mono font-bold">
                              {vehLabel}
                            </span>
                            {row.rcDocument && (
                              <a
                                href={resolveDocUrl(row.rcDocument)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                                title="View Market Lorry RC Book"
                              >
                                <LucideIcons.FileText className="h-3 w-3" />
                                <span>RC</span>
                              </a>
                            )}
                            {row.driverLicenseDoc && (
                              <a
                                href={resolveDocUrl(row.driverLicenseDoc)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                title="View Driver DL Scan"
                              >
                                <LucideIcons.Shield className="h-3 w-3" />
                                <span>DL</span>
                              </a>
                            )}
                            {row.tdsDeclaration && (
                              <a
                                href={resolveDocUrl(row.tdsDeclaration)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100"
                                title="View TDS 194C / PAN Scan"
                              >
                                <LucideIcons.FileCheck className="h-3 w-3" />
                                <span>TDS</span>
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-slate-800 whitespace-nowrap">
                          {partyLabel}
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-amber-700 whitespace-nowrap">
                          {ownerLabel}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          {row.containerSize ? (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold text-[11px]">
                              {row.containerSize}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {row.fromLocation || "—"}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {row.toLocation || "—"}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(row.deliveryDate)}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          {row.podDate ? (
                            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px]">
                              {formatToDDMMYYYY(row.podDate)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-slate-900 text-right whitespace-nowrap font-mono">
                          ₹ {rateVal.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-emerald-600 text-right whitespace-nowrap font-mono">
                          <div>₹ {advVal.toLocaleString("en-IN")}</div>
                          {(row.advanceBank || row.paymentMode || row.referenceNumber) && (
                            <div className="text-[10px] font-sans font-semibold text-slate-500 mt-0.5">
                              {[
                                row.advanceBank,
                                row.paymentMode === "bank_transfer"
                                  ? "Bank"
                                  : row.paymentMode === "upi"
                                    ? "UPI"
                                    : row.paymentMode === "cash"
                                      ? "Cash"
                                      : row.paymentMode === "cheque"
                                        ? "Cheque"
                                        : row.paymentMode,
                                row.referenceNumber,
                              ]
                                .filter(Boolean)
                                .join(" • ")}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(row.advanceDate)}
                        </td>
                        <td className="px-3 py-3 text-xs text-right whitespace-nowrap font-mono">
                          {extraVal > 0 || cattingVal > 0 ? (
                            <div>
                              <span className="font-bold text-indigo-700">
                                ₹ {(extraVal + cattingVal).toLocaleString("en-IN")}
                              </span>
                              {(row.extraExpenses?.length > 0 || cattingVal > 0) && (
                                <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                                  {[
                                    row.extraExpenses?.length > 0
                                      ? `${row.extraExpenses.length} exp`
                                      : "",
                                    cattingVal > 0
                                      ? `Catting: ₹${cattingVal.toLocaleString("en-IN")}`
                                      : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" • ")}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-black text-rose-600 text-right whitespace-nowrap font-mono">
                          ₹ {balVal.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1.5 items-center">
                            <button
                              type="button"
                              onClick={() => setViewing(row)}
                              className="rounded-lg p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
                              title="View Details"
                            >
                              <LucideIcons.Eye className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(row);
                                  setShow(true);
                                }}
                                className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                                title="Edit"
                              >
                                <LucideIcons.Edit2 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => remove(row)}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Delete"
                              >
                                <LucideIcons.Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : resource.key === "customer-invoices" ? (
              (() => {
                const isAccView = getStoredUser()?.role === "accountant";
                return (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 w-10">
                      #
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      DATE
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-800 whitespace-nowrap">
                      TRIP NO
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      {isAccView ? "GAADI NO" : "LORRY NO"}
                    </th>
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      PARTY NAME
                    </th>
                    {!isAccView && (
                      <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                        SS
                      </th>
                    )}
                    {isAccView ? (
                      <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                        TRIP (FROM ➔ TO)
                      </th>
                    ) : (
                      <>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          FROM
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          TO
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-amber-700 whitespace-nowrap text-right">
                          RATE
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 whitespace-nowrap text-right">
                          ADV
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          AC (BANK)
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          ADVANCE DATE
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                          M.L
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap text-right">
                          TDS
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 whitespace-nowrap text-right bg-emerald-50/50">
                          BAL PAID
                        </th>
                        <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          PAY DATE
                        </th>
                      </>
                    )}
                    <th className="px-3 py-3.5 text-[11px] font-black uppercase tracking-wider text-rose-700 whitespace-nowrap text-right">
                      {isAccView ? "TOTAL BALANCE" : "BALANCE"}
                    </th>
                    <th className="px-3 py-3.5 text-center text-[11px] font-black uppercase tracking-wider text-slate-700 whitespace-nowrap">
                      STATUS
                    </th>
                    <th className="px-3 py-3.5 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => {
                    const vehLabel =
                      typeof row.vehicleId === "object"
                        ? row.vehicleId?.vehicleNumber
                        : options?.vehicles?.find(
                            (v) => (v._id || v.id) === row.vehicleId,
                          )?.vehicleNumber ||
                          row.vehicleNumber ||
                          "—";
                    const tripLabel =
                      (row.tripId && typeof row.tripId === "object" ? row.tripId.tripNumber : null) ||
                      row.tripNumber ||
                      (options?.trips || []).find(
                        (t) => String(t._id || t.id) === String(row.tripId?._id || row.tripId),
                      )?.tripNumber ||
                      "—";
                    const partyLabel = (() => {
                      const rawP = row.customerName || (typeof row.partyId === "object" ? (row.partyId?.name || row.partyId?.customerName) : null) || row.partyName;
                      if (rawP && !/^[0-9a-fA-F]{24}$/.test(rawP)) return rawP;
                      const pId = typeof row.partyId === "object" ? (row.partyId?._id || row.partyId?.id) : row.partyId;
                      const found = options?.parties?.find(
                        (p) => String(p._id || p.id) === String(pId || rawP),
                      );
                      return found?.name || found?.customerName || (typeof row.partyId === "object" ? (row.partyId?.name || row.partyId?.customerName) : null) || "—";
                    })();
                    const rateVal = Number(
                      row.grandTotal ??
                        row.freightAmount ??
                        row.totalAmount ??
                        row.freightRate ??
                        0,
                    );
                    const advVal = Number(row.advanceReceived ?? 0);
                    const mlVal = Number(row.munshiyanaML ?? 0);
                    const tdsVal = Number(row.tdsAmount ?? 0);
                    const netDue = Math.max(0, rateVal - advVal - mlVal - tdsVal);
                    const isFullySettled =
                      row.paymentStatus === "paid" ||
                      Number(row.outstandingAmount) === 0 ||
                      (netDue > 0 && Number(row.paidAmount || 0) >= netDue);
                    const balVal = isFullySettled
                      ? 0
                      : row.outstandingAmount !== undefined
                        ? Number(row.outstandingAmount)
                        : netDue;
                    const paidBalVal = isFullySettled
                      ? Number(row.paidAmount) || netDue
                      : Number(row.paidAmount || 0);
                    const effectiveStatus = isFullySettled
                      ? "paid"
                      : row.paymentStatus || (balVal === 0 ? "paid" : "unpaid");

                    const formatDate = (d) => formatToDDMMYYYY(d);

                    return (
                      <tr
                        key={idOf(row)}
                        className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors border-b border-slate-100`}
                      >
                        <td className="px-3 py-3 text-xs font-bold text-slate-400">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {formatDate(row.invoiceDate)}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          {tripLabel && tripLabel !== "—" && !/^[0-9a-fA-F]{24}$/.test(tripLabel) ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 shadow-2xs">
                              <LucideIcons.Route className="h-3 w-3 text-emerald-600 shrink-0" />
                              {tripLabel}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs italic">Direct</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-black text-slate-900 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-900 font-mono font-bold">
                            {vehLabel}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-slate-800 whitespace-nowrap">
                          {partyLabel}
                        </td>
                        {!isAccView && (
                          <td className="px-3 py-3 text-xs whitespace-nowrap">
                            {row.containerSize ? (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold text-[11px]">
                                {row.containerSize}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        )}
                        {isAccView ? (
                          <td className="px-3 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                            {row.fromLocation || row.toLocation
                              ? `${row.fromLocation || "—"} ➔ ${row.toLocation || "—"}`
                              : "—"}
                          </td>
                        ) : (
                          <>
                            <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                              {row.fromLocation || "—"}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                              {row.toLocation || "—"}
                            </td>
                            <td className="px-3 py-3 text-xs font-bold text-slate-900 text-right whitespace-nowrap font-mono">
                              ₹ {rateVal.toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-3 text-xs font-bold text-emerald-600 text-right whitespace-nowrap font-mono">
                              ₹ {advVal.toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-700 font-semibold whitespace-nowrap">
                              <div>{row.bankAccountName || "—"}</div>
                              {(row.paymentMode || row.referenceNumber) && (
                                <div className="text-[10px] font-mono font-medium text-slate-500 mt-0.5">
                                  {[
                                    row.paymentMode === "bank_transfer"
                                      ? "Bank"
                                      : row.paymentMode === "upi"
                                        ? "UPI"
                                        : row.paymentMode === "cash"
                                          ? "Cash"
                                          : row.paymentMode === "cheque"
                                            ? "Cheque"
                                            : row.paymentMode,
                                    row.referenceNumber,
                                  ]
                                    .filter(Boolean)
                                    .join(" • ")}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                              {formatDate(row.advanceDate)}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-600 text-right whitespace-nowrap font-mono">
                              {mlVal ? `₹ ${mlVal.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-600 text-right whitespace-nowrap font-mono">
                              {tdsVal ? `₹ ${tdsVal.toLocaleString("en-IN")}` : "—"}
                            </td>
                            {/* BAL PAID (BALANCE RECEIVED FROM PARTY) */}
                            <td className="px-3 py-3 text-xs font-bold text-emerald-700 text-right whitespace-nowrap font-mono bg-emerald-50/40">
                              {paidBalVal > 0 ? (
                                <span className="font-mono font-black text-emerald-700">
                                  ₹ {paidBalVal.toLocaleString("en-IN")}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">—</span>
                              )}
                            </td>
                            {/* PAY DATE */}
                            <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                              {paidBalVal > 0 && row.paymentDate ? (
                                <span className="font-semibold text-slate-800">
                                  {formatDate(row.paymentDate)}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </>
                        )}
                        {/* BALANCE DUE */}
                        <td className="px-3 py-3 text-xs font-black text-right whitespace-nowrap font-mono">
                          {balVal > 0 ? (
                            <span className="text-rose-600 font-black">
                              ₹ {balVal.toLocaleString("en-IN")}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                              ₹ 0
                            </span>
                          )}
                        </td>
                        {/* STATUS BADGE */}
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                              effectiveStatus === "paid"
                                ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                : effectiveStatus === "partial"
                                  ? "bg-amber-100 text-amber-800 border-amber-300"
                                  : "bg-rose-100 text-rose-800 border-rose-300"
                            }`}
                          >
                            {effectiveStatus === "paid" && (
                              <LucideIcons.Check className="h-2.5 w-2.5 stroke-[3]" />
                            )}
                            {effectiveStatus}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1.5 items-center">
                            <button
                              type="button"
                              onClick={() => setViewing(row)}
                              className="rounded-lg p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition cursor-pointer"
                              title="View Details"
                            >
                              <LucideIcons.Eye className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(row);
                                  setShow(true);
                                }}
                                className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                                title="Edit"
                              >
                                <LucideIcons.Edit2 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => remove(row)}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Delete"
                              >
                                <LucideIcons.Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
                );
              })()
            ) : (
              <table className="min-w-full text-left">
                <thead className="bg-rose-50/90 text-slate-800 border-b-2 border-rose-200/80">
                  <tr>
                    {visibleFields.map((f) => (
                      <th
                        key={f.name}
                        className="whitespace-nowrap px-4 py-3.5 text-[11px] font-black uppercase tracking-wider text-slate-700"
                      >
                        <button
                          className="inline-flex items-center gap-1.5 hover:text-amber-600 transition"
                          onClick={() =>
                            setSort((s) => ({
                              key: f.name,
                              dir:
                                s.key === f.name && s.dir === "asc"
                                  ? "desc"
                                  : "asc",
                            }))
                          }
                        >
                          {f.label}
                          <ArrowUpDown className="h-3 w-3 text-slate-400" />
                        </button>
                      </th>
                    ))}
                    <th className="px-4 py-3.5 text-right text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, idx) => (
                    <tr
                      key={idOf(row)}
                      className={`${idx % 2 === 0 ? "bg-white hover:bg-[#f8f8f8]" : "bg-amber-50/80 hover:bg-amber-100/70"} transition-colors`}
                    >
                      {visibleFields.map((f) => (
                        <td
                          key={f.name}
                          className="max-w-[260px] truncate whitespace-nowrap px-4 py-3 text-sm text-slate-700"
                        >
                          {f.name.toLowerCase().includes("status") ||
                          f.name === "paymentStatus" ? (
                            <Badge value={row[f.name]} />
                          ) : (
                            formatValue(
                              row[f.name],
                              f.type,
                              f.name,
                              f,
                              options,
                              row,
                            )
                          )}
                        </td>
                      ))}
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1 items-center">
                          {resource.rowActions &&
                            resource.rowActions.map((action, idx) => {
                              // Smart completion check: hide active button and show completed badge
                              if (
                                resource.key === "supply-orders" &&
                                action.label === "Create Booking"
                              ) {
                                if (row.status === "cancelled") {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 border border-rose-200 mr-2"
                                      title="Supply Order is cancelled"
                                    >
                                      <LucideIcons.Ban className="h-3.5 w-3.5 text-rose-500" />
                                      Cancelled
                                    </span>
                                  );
                                }
                                if (
                                  row.status === "completed" ||
                                  (row.pendingQuantity !== undefined &&
                                    Number(row.pendingQuantity) <= 0)
                                ) {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 border border-emerald-200/80 mr-2"
                                      title="Booking already created for this supply order"
                                    >
                                      <LucideIcons.CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                      Booked
                                    </span>
                                  );
                                }
                              }

                              if (
                                resource.key === "do-received" &&
                                action.label === "Create Supply Order"
                              ) {
                                if (row.status === "cancelled") {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 border border-rose-200 mr-2"
                                      title="D.O. is cancelled"
                                    >
                                      <LucideIcons.Ban className="h-3.5 w-3.5 text-rose-500" />
                                      Cancelled
                                    </span>
                                  );
                                }
                                if (row.status === "converted") {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 border border-emerald-200/80 mr-2"
                                      title="All quantity fulfilled for this D.O."
                                    >
                                      <LucideIcons.CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                      Fulfilled
                                    </span>
                                  );
                                }
                              }

                              if (
                                resource.key === "bookings" &&
                                action.label === "Dispatch Trip"
                              ) {
                                if (row.status === "cancelled") {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 border border-rose-200 mr-2"
                                      title="Booking is cancelled"
                                    >
                                      <LucideIcons.Ban className="h-3.5 w-3.5 text-rose-500" />
                                      Cancelled
                                    </span>
                                  );
                                }
                                if (
                                  row.tripId ||
                                  row.tripNumber ||
                                  row.status === "in_transit" ||
                                  row.status === "delivered" ||
                                  row.status === "completed"
                                ) {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 border border-blue-200/80 mr-2"
                                      title={
                                        row.tripNumber
                                          ? `Assigned to trip ${row.tripNumber}`
                                          : "Trip is already scheduled/dispatched"
                                      }
                                    >
                                      <LucideIcons.Truck className="h-3.5 w-3.5 text-blue-600" />
                                      {row.tripNumber
                                        ? `Trip: ${row.tripNumber}`
                                        : "On Trip"}
                                    </span>
                                  );
                                }
                              }

                              const IconComponent =
                                LucideIcons[action.icon] || LucideIcons.Zap;
                              const url = action.hrefTemplate
                                ? action.hrefTemplate.replace(
                                    /\{(\w+)\}/g,
                                    (_, key) => {
                                      let val = row[key];
                                      if (
                                        val &&
                                        typeof val === "object" &&
                                        val._id
                                      )
                                        val = val._id;
                                      return val || "";
                                    },
                                  )
                                : "#";

                              const isInvoiceAction =
                                action.label === "Create Customer Invoice";

                              return (
                                <button
                                  key={idx}
                                  onClick={() => router.push(url)}
                                  className={
                                    isInvoiceAction
                                      ? "rounded-lg p-1.5 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 flex items-center gap-1.5 px-3 text-xs font-bold mr-2 shadow-xs transition cursor-pointer"
                                      : "rounded-lg p-2 text-indigo-600 hover:bg-indigo-50 border border-indigo-100 flex items-center gap-1.5 px-3 bg-indigo-50/30 text-xs font-semibold mr-2 transition cursor-pointer"
                                  }
                                  title={action.label}
                                >
                                  <IconComponent className="h-3.5 w-3.5" />
                                  {action.label}
                                </button>
                              );
                            })}
                          {resource.key === "customer-invoices" && (
                            <>
                              <button
                                onClick={() => setPrintInvoiceRow(row)}
                                className="rounded-lg p-1.5 text-slate-950 bg-amber-400 hover:bg-amber-300 border border-amber-500 flex items-center gap-1.5 px-2.5 text-xs font-black mr-2 shadow-xs transition cursor-pointer"
                                title="Download Commercial Freight Tax Invoice (PDF Bill)"
                              >
                                <LucideIcons.Download className="h-3.5 w-3.5 text-slate-950" />
                                PDF Bill
                              </button>
                              <button
                                onClick={() => setWhatsAppInvoiceRow(row)}
                                className="rounded-lg p-1.5 text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 flex items-center gap-1.5 px-2.5 text-xs font-bold mr-2 shadow-xs transition cursor-pointer"
                                title="Share Bill directly via WhatsApp"
                              >
                                <LucideIcons.MessageCircle className="h-3.5 w-3.5 text-emerald-700" />
                                WhatsApp
                              </button>

                              {row.paymentStatus !== "paid" &&
                                row.status !== "cancelled" && (
                                  <button
                                    onClick={async () => {
                                      try {
                                        const res = await api.put(
                                          `/customer-invoices/${idOf(row)}`,
                                          {
                                            paymentStatus: "paid",
                                            paidAmount: row.grandTotal || 0,
                                          },
                                        );
                                        if (res.data?.success) {
                                          toast.success(
                                            "Invoice marked as Paid!",
                                          );
                                          load();
                                        }
                                      } catch (err) {
                                        toast.error(
                                          err.response?.data?.message ||
                                            "Failed to update payment status",
                                        );
                                      }
                                    }}
                                    className="rounded-lg p-1.5 text-emerald-950 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 flex items-center gap-1.5 px-2.5 text-xs font-bold mr-2 shadow-xs transition cursor-pointer"
                                    title="Mark invoice as fully paid"
                                  >
                                    <LucideIcons.CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
                                    Mark Paid
                                  </button>
                                )}
                            </>
                          )}

                          {/* Direct Quick Actions for Customer Master */}
                          {resource.key === "customers" && (
                            <>
                              {row.phone && (
                                <a
                                  href={`https://wa.me/91${row.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(
                                    `Dear ${row.contactPerson || row.name},\n\nGreetings from *Bhumi Container Service*! We are available for all your container movement & transport requirements.\n\nWarm Regards,\n*Bhumi Container Service*`,
                                  )}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg p-1.5 text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 flex items-center gap-1.5 px-2.5 text-xs font-bold mr-2 shadow-xs transition cursor-pointer"
                                  title="Open WhatsApp chat with Party"
                                >
                                  <LucideIcons.MessageCircle className="h-3.5 w-3.5 text-emerald-700" />
                                  WhatsApp
                                </a>
                              )}
                              <button
                                onClick={() =>
                                  router.push(
                                    `/customer-invoices?partyId=${row._id || row.id}`,
                                  )
                                }
                                className="rounded-lg p-1.5 text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 flex items-center gap-1.5 px-2.5 text-xs font-bold mr-2 shadow-xs transition cursor-pointer"
                                title="View Party Account / Invoices for this Customer"
                              >
                                <LucideIcons.ReceiptText className="h-3.5 w-3.5 text-blue-700" />
                                Party Account
                              </button>
                            </>
                          )}

                          {/* ONE-CLICK ACTION: Driver Trip Settlements - Quick Approval */}
                          {resource.key === "driver-trip-settlements" &&
                            row.approvalStatus !== "approved" && (
                              <button
                                onClick={async () => {
                                  try {
                                    const res = await api.put(
                                      `/driver-trip-settlements/${row._id}`,
                                      {
                                        approvalStatus: "approved",
                                      },
                                    );
                                    if (res.data?.success) {
                                      toast.success(
                                        `Settlement voucher ${row.voucherNumber || ""} approved!`,
                                      );
                                      load();
                                    }
                                  } catch (err) {
                                    toast.error(
                                      err.response?.data?.message ||
                                        "Failed to approve settlement",
                                    );
                                  }
                                }}
                                className="rounded-lg p-1.5 text-emerald-950 bg-emerald-400 hover:bg-emerald-300 border border-emerald-500 flex items-center gap-1 px-2.5 text-xs font-black mr-2 shadow-xs transition cursor-pointer"
                                title="1-Click: Approve driver settlement voucher"
                              >
                                <LucideIcons.CheckCheck className="h-3.5 w-3.5" />
                                Approve
                              </button>
                            )}

                          {/* ONE-CLICK ACTION: Trips - Mark Delivered or Settle Advance */}
                          {resource.key === "trips" && (
                            <div className="flex items-center gap-1.5 mr-2">
                              {(row.status === "in_transit" ||
                                row.status === "dispatched") && (
                                <button
                                  onClick={async () => {
                                    try {
                                      const res = await api.put(
                                        `/trips/${row._id}`,
                                        {
                                          status: "delivered",
                                          unloadingDate:
                                            new Date().toISOString(),
                                        },
                                      );
                                      if (res.data?.success) {
                                        toast.success(
                                          `Trip ${row.tripNumber} marked as Delivered!`,
                                        );
                                        load();
                                      }
                                    } catch (err) {
                                      toast.error(
                                        err.response?.data?.message ||
                                          "Failed to update trip status",
                                      );
                                    }
                                  }}
                                  className="rounded-lg p-1.5 text-emerald-950 bg-emerald-400 hover:bg-emerald-300 border border-emerald-500 flex items-center gap-1 px-2 text-xs font-black shadow-xs transition cursor-pointer"
                                  title="1-Click: Mark trip as safely delivered at destination"
                                >
                                  <LucideIcons.CheckCheck className="h-3.5 w-3.5" />
                                  Mark Delivered
                                </button>
                              )}
                              {row.status === "delivered" && (
                                <button
                                  onClick={() => {
                                    const vId =
                                      typeof row.vehicleId === "object"
                                        ? row.vehicleId?._id
                                        : row.vehicleId;
                                    const dId =
                                      typeof row.driverId === "object"
                                        ? row.driverId?._id
                                        : row.driverId;
                                    router.push(
                                      `/driver-trip-settlements?autoOpenAdd=true&tripId=${row._id}&vehicleId=${vId || ""}&driverId=${dId || ""}`,
                                    );
                                  }}
                                  className="rounded-lg p-1.5 text-amber-950 bg-amber-400 hover:bg-amber-300 border border-amber-500 flex items-center gap-1 px-2 text-xs font-black shadow-xs transition cursor-pointer"
                                  title="1-Click: Create Driver Trip Settlement voucher"
                                >
                                  <LucideIcons.Receipt className="h-3.5 w-3.5" />
                                  Settle Advance
                                </button>
                              )}
                            </div>
                          )}

                          {/* ONE-CLICK ACTION: Vendor Bills - Mark Paid */}
                          {resource.key === "vendor-bills" &&
                            row.paymentStatus !== "paid" && (
                              <button
                                onClick={async () => {
                                  try {
                                    const res = await api.put(
                                      `/vendor-bills/${row._id}`,
                                      {
                                        paymentStatus: "paid",
                                        paidAmount: row.totalAmount || 0,
                                      },
                                    );
                                    if (res.data?.success) {
                                      toast.success(
                                        "Market Lorry / Broker Bill marked as Paid!",
                                      );
                                      load();
                                    }
                                  } catch (err) {
                                    toast.error(
                                      err.response?.data?.message ||
                                        "Failed to update payment status",
                                    );
                                  }
                                }}
                                className="rounded-lg p-1.5 text-indigo-950 bg-indigo-100 hover:bg-indigo-200 border border-indigo-300 flex items-center gap-1 px-2.5 text-xs font-black mr-2 shadow-xs transition cursor-pointer"
                                title="1-Click: Mark broker bill as fully paid"
                              >
                                <LucideIcons.CheckCheck className="h-3.5 w-3.5 text-indigo-700" />
                                Mark Paid
                              </button>
                            )}

                          <button
                            onClick={() => setViewing(row)}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                            title="View"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canEdit && row.role !== "super_admin" && (
                            <button
                              onClick={() => openForm(row)}
                              className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                          {canDelete && row.role !== "super_admin" && (
                            <button
                              onClick={() => remove(row)}
                              className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {tableSummary && tableSummary.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t-2 border-amber-300 bg-amber-50/70 px-5 py-3.5 text-xs text-slate-700">
            <div className="flex items-center gap-1.5 text-amber-800 font-black uppercase tracking-wider text-[11px]">
              <LucideIcons.Calculator className="h-4 w-4 text-amber-600" />
              <span>Table Tally & Totals:</span>
            </div>
            {tableSummary.map((item, idx) => (
              <div key={idx} className="flex items-center gap-1.5 font-medium">
                <span className="text-slate-600 font-semibold">
                  {item.label}:
                </span>
                <span
                  className={`font-mono font-black ${item.highlight ? "text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded border border-amber-300 shadow-2xs" : item.textClass || "text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs"}`}
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-4 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Showing{" "}
            <span className="font-semibold text-slate-900">
              {filtered.length ? (page - 1) * pageSize + 1 : 0}
            </span>{" "}
            to{" "}
            <span className="font-semibold text-slate-900">
              {Math.min(page * pageSize, filtered.length)}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-slate-900">
              {filtered.length}
            </span>{" "}
            records
          </p>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 py-0 text-sm font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex h-8 items-center justify-center px-2 text-sm font-semibold text-slate-700">
                {page} / {totalPages}
              </div>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
      {show && (
        <FormModal
          resource={resource}
          row={editing}
          options={options}
          setOptions={setOptions}
          onClose={() => {
            setShow(false);
            setEditing(null);
          }}
          onSave={save}
          saving={saving}
          rows={rows}
        />
      )}{" "}
      {viewing && (
        <ViewModal
          resource={resource}
          row={viewing}
          options={options}
          onClose={() => setViewing(null)}
          onPrintInvoice={(r) => {
            setViewing(null);
            setPrintInvoiceRow(r);
          }}
        />
      )}
      {printInvoiceRow && (
        <InvoicePrintModal
          invoiceData={printInvoiceRow}
          invoiceId={idOf(printInvoiceRow)}
          onClose={() => setPrintInvoiceRow(null)}
        />
      )}
      {whatsAppInvoiceRow && (
        <WhatsAppShareModal
          isOpen={!!whatsAppInvoiceRow}
          onClose={() => setWhatsAppInvoiceRow(null)}
          title="Share Bill on WhatsApp"
          subtitle={`Invoice #${whatsAppInvoiceRow.invoiceNumber || whatsAppInvoiceRow.customInvoiceNumber || "Bill"} • ${whatsAppInvoiceRow.partyId?.name || whatsAppInvoiceRow.partyName || "Party"}`}
          defaultPhone={
            whatsAppInvoiceRow.partyId?.phone ||
            whatsAppInvoiceRow.partyPhone ||
            whatsAppInvoiceRow.phone ||
            ""
          }
          defaultMessage={formatInvoiceWhatsAppMsg(whatsAppInvoiceRow)}
          contactOptions={getInvoiceContacts(whatsAppInvoiceRow)}
          onDownloadPdf={() => {
            const r = whatsAppInvoiceRow;
            setWhatsAppInvoiceRow(null);
            setPrintInvoiceRow(r);
          }}
          downloadButtonLabel="Open Bill for PDF Download"
        />
      )}
    </div>
  );
}

function FormModal({
  resource,
  row,
  options,
  setOptions,
  onClose,
  onSave,
  saving,
  rows = [],
}) {
  const router = useRouter();

  const isVehicle = resource.key === "vehicles";
  const [vehicleOwnership, setVehicleOwnership] = useState(() => {
    if (isVehicle && row) {
      if (
        row.ownerType === "market" ||
        row.ownership === "market" ||
        Boolean(row.brokerName)
      ) {
        return "market";
      }
    }
    return "own";
  });

  const [form, setForm] = useState(() => {
    const isMkt =
      isVehicle &&
      row &&
      (row.ownerType === "market" ||
        row.ownership === "market" ||
        Boolean(row.brokerName));

    const initial = Object.fromEntries(
      resource.fields
        .filter((f) => !f.readOnly && !f.hidden)
        .map((f) => {
          const raw = row?.[f.name];
          let val =
            raw && typeof raw === "object"
              ? raw._id || raw.id || ""
              : (raw ?? "");

          if (f.name === "partyId") {
            if (!val) {
              const legacyName = row?.partyName || row?.customerName || "";
              if (legacyName) {
                const partyList = options?.parties || options?.customers || [];
                const found = partyList.find(
                  (p) =>
                    String(p.name || "").trim().toLowerCase() ===
                    String(legacyName).trim().toLowerCase(),
                );
                val = found ? found._id || found.id : legacyName;
              }
            }
          }

          if (isVehicle) {
            if (f.name === "ownerType") {
              val = isMkt ? "market" : row?.ownerType || "own";
            }
            if (f.name === "brokerName") {
              val = row?.brokerName || (isMkt ? row?.ownerName : "") || "";
            }
            if (f.name === "ownerPhone") {
              val = row?.ownerPhone || "";
            }
          }

          // If creating new record or val is empty, default status to "active"
          if (val === "" || val === undefined || val === null) {
            if (f.defaultValue !== undefined) {
              val = f.defaultValue;
            } else if (f.name === "status") {
              const hasActive = f.options?.some(
                (o) => (typeof o === "object" ? o.value : o) === "active",
              );
              if (hasActive || !f.options) {
                val = "active";
              }
            } else if (
              resource.key === "customer-invoices" &&
              f.name === "paymentStatus"
            ) {
              val = "unpaid";
            } else if (resource.key === "maintenances") {
              if (f.name === "maintenanceDate") {
                val = new Date().toISOString().split("T")[0];
              } else if (f.name === "status") {
                val = "completed";
              } else if (
                f.name === "partsCost" ||
                f.name === "labourCost" ||
                f.name === "totalCost"
              ) {
                val = 0;
              } else if (f.name === "paymentMode") {
                val = "cash";
              }
            }
          }
          return [f.name, val];
        }),
    );

    if (row?.partyName || row?.customerName) {
      initial.partyName = row.partyName || row.customerName || "";
      initial.customerName = row.customerName || row.partyName || "";
    }

    return initial;
  });
  const change = (name, v, rawObj = null) => {
    setForm((x) => {
      const next = { ...x, [name]: v };

      if (name === "partyId") {
        const partyList = options?.parties || options?.customers || [];
        const found =
          rawObj?.raw ||
          rawObj ||
          partyList.find((p) => String(p._id || p.id) === String(v)) ||
          partyList.find(
            (p) =>
              String(p.name || "").trim().toLowerCase() ===
              String(v).trim().toLowerCase(),
          );
        let pName = (
          found?.name ||
          found?.customerName ||
          rawObj?.name ||
          rawObj?.label ||
          ""
        );
        if (/^[0-9a-fA-F]{24}$/.test(pName)) pName = "";
        if (!pName && !/^[0-9a-fA-F]{24}$/.test(v) && typeof v === "string") {
          pName = v;
        }
        pName = pName.replace(/\s*\(\+?\d[\d\s-]{8,}\)/g, "").trim();
        if (pName) {
          next.partyName = pName;
          next.customerName = pName;
        }
        if (found?.phone && !next.customerPhone)
          next.customerPhone = found.phone;
        if (found?.gstNumber && !next.customerGst)
          next.customerGst = found.gstNumber;
        if (found?.address && !next.customerAddress)
          next.customerAddress = found.address;
      }

      // Vehicles: sync ownerType, brokerName, ownerPhone
      if (resource.key === "vehicles") {
        if (name === "ownerType" || name === "ownership") {
          const mkt = v === "market";
          setVehicleOwnership(mkt ? "market" : "own");
          next.ownerType = mkt ? "market" : "own";
          next.ownership = mkt ? "market" : "own";
          if (mkt) {
            if (!next.brokerName && next.ownerName)
              next.brokerName = next.ownerName;
            if (!next.ownerName && next.brokerName)
              next.ownerName = next.brokerName;
          }
        }
        if (name === "brokerName") {
          next.ownerName = v;
          if (options?.vendors?.length) {
            const match = options.vendors.find(
              (ven) =>
                (ven.vendorName || ven.name || "").trim().toLowerCase() ===
                String(v).trim().toLowerCase(),
            );
            if (match?.phone && !next.ownerPhone) {
              next.ownerPhone = match.phone;
            }
          }
        }
        if (
          name === "ownerName" &&
          (vehicleOwnership === "market" || next.ownerType === "market")
        ) {
          next.brokerName = v;
        }
      }

      // Smart Auto-fill: when vehicleId changes, auto-select its linked driver, container size and odometer
      if (name === "vehicleId" && v && options?.vehicles) {
        const foundVeh = options.vehicles.find(
          (veh) => veh._id === v || veh.id === v,
        );
        if (foundVeh?.driverId) {
          const dId =
            typeof foundVeh.driverId === "object"
              ? foundVeh.driverId._id || foundVeh.driverId.id
              : foundVeh.driverId;
          if (dId) {
            next.driverId = dId;
            if (typeof foundVeh.driverId === "object" && foundVeh.driverId.phone) {
              next.driverPhone = foundVeh.driverId.phone;
            } else if (options?.drivers) {
              const matchedD = options.drivers.find(
                (d) => String(d._id || d.id) === String(dId),
              );
              if (matchedD?.phone) next.driverPhone = matchedD.phone;
            }
          }
        }

        const autoSize =
          foundVeh?.containerSize ||
          (foundVeh?.payloadCapacity ? `${foundVeh.payloadCapacity}F` : "");
        if (autoSize) {
          next.containerSize = autoSize;
        }

        if (
          foundVeh?.currentOdometer &&
          (!next.startKm || Number(next.startKm) === 0)
        ) {
          next.startKm = Number(foundVeh.currentOdometer);
        }

        // Smart Auto-fill for Market Lorry AC (vendor-bills):
        // Auto-select broker into OWNER NAME (vendorId)
        if (resource.key === "vendor-bills" && options?.vendors) {
          const isMkt =
            foundVeh?.ownerType === "market" ||
            foundVeh?.ownership === "market" ||
            (Boolean(foundVeh?.ownerName) &&
              foundVeh?.ownerName !== "SELF" &&
              foundVeh?.ownerType !== "own") ||
            Boolean(foundVeh?.brokerName);

          const targetBroker = (
            foundVeh?.ownerName ||
            foundVeh?.brokerName ||
            ""
          )
            .trim()
            .toLowerCase();

          if (isMkt && targetBroker) {
            const matchedVendor = options.vendors.find((ven) => {
              const vn = (ven.vendorName || ven.name || "")
                .trim()
                .toLowerCase();
              return (
                vn === targetBroker ||
                targetBroker.includes(vn) ||
                vn.includes(targetBroker)
              );
            });
            if (matchedVendor) {
              next.vendorId = matchedVendor._id || matchedVendor.id;
            }
          } else if (!isMkt) {
            // Company fleet vehicle used in Market Lorry AC -> match SELF
            const selfVendor = options.vendors.find((ven) => {
              const vn = (ven.vendorName || ven.name || "")
                .trim()
                .toUpperCase();
              return vn === "SELF" || vn.includes("SELF");
            });
            if (selfVendor) {
              next.vendorId = selfVendor._id || selfVendor.id;
            }
          }
        }

        // Auto-fill for Vehicle Documents:
        if (resource.key === "vehicle-documents") {
          if (foundVeh?.vehicleNumber && !next.truckNumber) {
            next.truckNumber = foundVeh.vehicleNumber;
          }
          if (foundVeh?.brokerName || foundVeh?.ownerName) {
            next.brokerName = foundVeh.brokerName || foundVeh.ownerName;
          }
        }
      }

      // Smart Auto-fill for Maintenances:
      if (resource.key === "maintenances") {
        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh) {
            const currentKm =
              veh.currentOdometer || veh.odometerReading || veh.odometer;
            if (
              currentKm &&
              (!next.odometerReading || Number(next.odometerReading) === 0)
            ) {
              next.odometerReading = currentKm;
            }
          }
        }
        if (name === "partsCost" || name === "labourCost") {
          const parts = Number(name === "partsCost" ? v : next.partsCost || 0);
          const labour = Number(
            name === "labourCost" ? v : next.labourCost || 0,
          );
          next.totalCost = parts + labour;
        }
        if (name === "odometerReading" || name === "serviceType") {
          const curKm = Number(
            name === "odometerReading" ? v : next.odometerReading || 0,
          );
          if (
            curKm > 0 &&
            (!next.nextServiceOdometer ||
              Number(next.nextServiceOdometer) === 0)
          ) {
            next.nextServiceOdometer = curKm + 10000;
          }
          if (!next.nextServiceDate) {
            const d = new Date();
            d.setMonth(d.getMonth() + 3);
            next.nextServiceDate = d.toISOString().split("T")[0];
          }
        }
      }

      // Smart Auto-fill for Customer Payments: when invoiceId changes
      if (
        resource.key === "customer-payments" &&
        name === "invoiceId" &&
        v &&
        options?.["customer-invoices"]
      ) {
        const inv = options["customer-invoices"].find(
          (item) => item._id === v || item.id === v,
        );
        if (inv) {
          const pId =
            typeof inv.partyId === "object" ? inv.partyId?._id : inv.partyId;
          if (pId) next.partyId = pId;
          const due = Number(
            inv.outstandingAmount !== undefined
              ? inv.outstandingAmount
              : inv.grandTotal || 0,
          );
          if (due > 0) next.amount = due;
          if (!next.paymentDate)
            next.paymentDate = new Date().toISOString().split("T")[0];
          if (!next.paymentMode) next.paymentMode = "bank_transfer";
        }
      }

      // Smart Auto-fill for Salary Payments: when payrollId changes
      if (
        resource.key === "salary-payments" &&
        name === "payrollId" &&
        v &&
        options?.payrolls
      ) {
        const p = options.payrolls.find(
          (item) => item._id === v || item.id === v,
        );
        if (p) {
          const eId =
            typeof p.employeeId === "object" ? p.employeeId?._id : p.employeeId;
          if (eId) next.employeeId = eId;
          const net = Number(p.netSalary || 0);
          if (net >= 0 && (!next.amount || Number(next.amount) === 0)) {
            next.amount = net;
          }
          if (!next.paymentDate)
            next.paymentDate = new Date().toISOString().split("T")[0];
          if (!next.paymentMode) next.paymentMode = "cash";
        }
      }

      // Smart Auto-fill for Salary Payments: when employeeId changes
      if (
        resource.key === "salary-payments" &&
        name === "employeeId" &&
        v &&
        options?.payrolls &&
        !next.payrollId
      ) {
        const foundPayroll = options.payrolls.find((p) => {
          const eId =
            typeof p.employeeId === "object" ? p.employeeId?._id : p.employeeId;
          return eId === v;
        });
        if (foundPayroll) {
          next.payrollId = foundPayroll._id || foundPayroll.id;
          const net = Number(foundPayroll.netSalary || 0);
          if (net >= 0 && (!next.amount || Number(next.amount) === 0)) {
            next.amount = net;
          }
          if (!next.paymentDate)
            next.paymentDate = new Date().toISOString().split("T")[0];
          if (!next.paymentMode) next.paymentMode = "cash";
        }
      }

      // 1. Smart Auto-fill & Live Calculation for Customer Invoices
      if (resource.key === "customer-invoices") {
        if (name === "tripId" && v && options?.trips) {
          const tr = options.trips.find(
            (item) => item._id === v || item.id === v,
          );
          if (tr) {
            let pId = tr.partyId ? (typeof tr.partyId === "object" ? tr.partyId._id : tr.partyId) : null;
            if (!pId && tr.partyName && options?.parties) {
              const mp = options.parties.find(p => (p.name || p.customerName || "").trim().toLowerCase() === tr.partyName.trim().toLowerCase());
              if (mp) pId = mp._id || mp.id;
            }
            if (pId) next.partyId = pId;
            if (tr.partyName) next.customerName = tr.partyName;

            let vId = tr.vehicleId ? (typeof tr.vehicleId === "object" ? tr.vehicleId._id : tr.vehicleId) : null;
            if (!vId && tr.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === tr.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;

            if (tr.containerSize) next.containerSize = tr.containerSize;
            if (tr.fromCity) next.fromLocation = tr.fromCity;
            if (tr.toCity) next.toLocation = tr.toCity;

            const pRate = Number(tr.partyRate !== undefined && tr.partyRate !== null ? tr.partyRate : (tr.rate || 0));
            const pAdv = Number(tr.partyAdvance || 0);
            const pAdvDate = tr.partyAdvanceDate || tr.advanceDate;
            const mamul = Number(tr.debitMamul || 0);
            const tds = Number(tr.debitTds || 0);
            const extra = Number(tr.extraExp || 0);
            const revAmt = Number(tr.balanceRevAmount || 0);
            const revDate = tr.balanceRevDate;

            next.freightRate = pRate;
            next.freightAmount = pRate;
            next.advanceReceived = pAdv;
            if (pAdvDate) next.advanceDate = new Date(pAdvDate).toISOString().split("T")[0];
            if (tr.partyBank) next.bankAccountName = tr.partyBank;
            next.munshiyanaML = mamul;
            next.tdsAmount = tds;
            next.otherCharges = extra;
            next.paidAmount = revAmt;
            if (revDate) next.paymentDate = new Date(revDate).toISOString().split("T")[0];

            const deductions = pAdv + mamul + tds;
            const pBal = Math.max(0, pRate - deductions);
            const totBal = pBal + extra;
            const due = Math.max(0, totBal - revAmt);
            next.outstandingAmount = due;

            if (due === 0 && revAmt > 0) next.paymentStatus = "paid";
            else if (revAmt > 0 || pAdv > 0) next.paymentStatus = "partial";
            else next.paymentStatus = "unpaid";
          }
        }
        if (name === "bookingId" && v && options?.bookings) {
          const b = options.bookings.find(
            (item) => item._id === v || item.id === v,
          );
          if (b) {
            const pId =
              typeof b.billingPartyId === "object"
                ? b.billingPartyId?._id
                : b.billingPartyId || b.partyId;
            if (pId) next.partyId = pId;
            const vId =
              typeof b.vehicleId === "object" ? b.vehicleId?._id : b.vehicleId;
            if (vId) next.vehicleId = vId;
            if (b.containerSize) next.containerSize = b.containerSize;
            if (b.fromCityId && options?.cities) {
              const c = options.cities.find(
                (ci) => ci._id === b.fromCityId || ci.id === b.fromCityId,
              );
              if (c) next.fromLocation = c.cityName || c.name;
            }
            if (b.toCityId && options?.cities) {
              const c = options.cities.find(
                (ci) => ci._id === b.toCityId || ci.id === b.toCityId,
              );
              if (c) next.toLocation = c.cityName || c.name;
            }
            const rate = Number(b.billingRate || b.rate || 0);
            if (rate) next.freightRate = rate;
            if (!next.invoiceDate)
              next.invoiceDate = new Date().toISOString().split("T")[0];
            if (!next.paymentStatus) next.paymentStatus = "unpaid";
            if (!next.status) next.status = "issued";
          }
        }

        if (
          [
            "freightRate",
            "hammali",
            "otherCharges",
            "advanceReceived",
            "munshiyanaML",
            "tdsAmount",
            "paidAmount",
          ].includes(name)
        ) {
          const rate = Number(
            name === "freightRate" ? v : next.freightRate || 0,
          );
          const hammali = Number(name === "hammali" ? v : next.hammali || 0);
          const other = Number(
            name === "otherCharges" ? v : next.otherCharges || 0,
          );
          const gross = rate + hammali + other;

          const adv = Number(
            name === "advanceReceived" ? v : next.advanceReceived || 0,
          );
          const comm = Number(
            name === "munshiyanaML" ? v : next.munshiyanaML || 0,
          );
          const tds = Number(name === "tdsAmount" ? v : next.tdsAmount || 0);
          const deductions = adv + comm + tds;

          const net = Math.max(0, gross - deductions);
          const paid = Number(name === "paidAmount" ? v : next.paidAmount || 0);
          const bal = Math.max(0, net - paid);
          next.outstandingAmount = bal;

          if (bal === 0 && gross > 0) next.paymentStatus = "paid";
          else if (paid > 0 || adv > 0) next.paymentStatus = "partial";
          else next.paymentStatus = "unpaid";
        }

        if (name === "paymentStatus") {
          const rate = Number(next.freightRate || 0);
          const hammali = Number(next.hammali || 0);
          const other = Number(next.otherCharges || 0);
          const gross = rate + hammali + other;
          const deductions =
            Number(next.advanceReceived || 0) +
            Number(next.munshiyanaML || 0) +
            Number(next.tdsAmount || 0);
          const net = Math.max(0, gross - deductions);

          if (v === "paid") {
            next.paidAmount = net;
            next.outstandingAmount = 0;
            if (!next.paymentDate)
              next.paymentDate = new Date().toISOString().split("T")[0];
            if (!next.paymentMode) next.paymentMode = "bank_transfer";
          } else if (v === "unpaid") {
            next.paidAmount = 0;
            next.outstandingAmount = net;
          }
        }
      }

      // 2. Smart Auto-fill & Live Calculation for Vendor Bills (Market Lorry)
      if (resource.key === "vendor-bills") {
        if (name === "tripId" && v && options?.trips) {
          const tr = options.trips.find(
            (item) => item._id === v || item.id === v,
          );
          if (tr) {
            let vId = tr.vehicleId ? (typeof tr.vehicleId === "object" ? tr.vehicleId._id : tr.vehicleId) : null;
            if (!vId && tr.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === tr.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;
            if (tr.truckNumber) next.vehicleNumber = tr.truckNumber;

            let vendId = null;
            const bName = (tr.ownerName || tr.brokerName || "").trim();
            if (bName && options?.vendors) {
              const mvend = options.vendors.find(ven => (ven.vendorName || ven.name || "").trim().toLowerCase() === bName.toLowerCase());
              if (mvend) vendId = mvend._id || mvend.id;
            }
            if (vendId) next.vendorId = vendId;
            if (bName) next.vendorName = bName;

            let pId = tr.partyId ? (typeof tr.partyId === "object" ? tr.partyId._id : tr.partyId) : null;
            if (!pId && tr.partyName && options?.parties) {
              const mp = options.parties.find(p => (p.name || p.customerName || "").trim().toLowerCase() === tr.partyName.trim().toLowerCase());
              if (mp) pId = mp._id || mp.id;
            }
            if (pId) next.partyId = pId;
            if (tr.partyName) next.partyName = tr.partyName;

            if (tr.advanceMemoId) {
              next.advanceMemoId = typeof tr.advanceMemoId === "object" ? tr.advanceMemoId._id : tr.advanceMemoId;
            } else if (tr.advanceMemoNumber && options?.["advance-memos"]) {
              const mm = options["advance-memos"].find(m => String(m.memoNumber) === String(tr.advanceMemoNumber));
              if (mm) next.advanceMemoId = mm._id || mm.id;
            }

            if (tr.containerSize) next.containerSize = tr.containerSize;
            if (tr.fromCity) next.fromLocation = tr.fromCity;
            if (tr.toCity) next.toLocation = tr.toCity;
            if (tr.deliveryDate) next.deliveryDate = new Date(tr.deliveryDate).toISOString().split("T")[0];
            if (tr.podDate) next.podDate = tr.podDate;

            const hire = Number(tr.ownerRate !== undefined && tr.ownerRate !== null ? tr.ownerRate : (tr.rate || 0));
            const adv = Number(tr.advanceAmount || 0);
            const cat = Number(tr.catting || 0);
            const lExtra = Number(tr.lorryExtraExp || 0);
            const bal = Math.max(0, (hire + lExtra) - adv - cat);

            next.hireRate = hire;
            next.advanceCash = adv;
            if (tr.advanceBank) next.advanceBank = tr.advanceBank;
            if (tr.advanceDate) next.advanceDate = new Date(tr.advanceDate).toISOString().split("T")[0];
            next.catting = cat;
            next.extraExpense = lExtra;
            if (tr.balDate) next.balDate = new Date(tr.balDate).toISOString().split("T")[0];
            next.outstandingAmount = bal;

            if (bal <= 0 && hire > 0) next.paymentStatus = "paid";
            else if (adv > 0) next.paymentStatus = "partial";
            else next.paymentStatus = "unpaid";
          }
        }

        if (name === "advanceMemoId" && v && options?.["advance-memos"]) {
          const memo = options["advance-memos"].find(
            (item) => (item._id || item.id) === v,
          );
          if (memo) {
            if (memo.tripId) {
              next.tripId = typeof memo.tripId === "object" ? memo.tripId._id : memo.tripId;
            }
            if (memo.vehicleId) {
              next.vehicleId = typeof memo.vehicleId === "object" ? memo.vehicleId._id : memo.vehicleId;
            } else if (memo.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === memo.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) next.vehicleId = mv._id || mv.id;
            }
            if (memo.truckNumber) next.vehicleNumber = memo.truckNumber;
            if (memo.brokerName && options?.vendors) {
              const mvend = options.vendors.find(ven => (ven.vendorName || ven.name || "").trim().toLowerCase() === memo.brokerName.trim().toLowerCase());
              if (mvend) next.vendorId = mvend._id || mvend.id;
            }
            if (memo.brokerName) next.vendorName = memo.brokerName;
            if (memo.partyId) {
              next.partyId = typeof memo.partyId === "object" ? memo.partyId._id : memo.partyId;
            } else if (memo.partyName && options?.parties) {
              const mp = options.parties.find(p => (p.name || p.customerName || "").trim().toLowerCase() === memo.partyName.trim().toLowerCase());
              if (mp) next.partyId = mp._id || mp.id;
            }
            if (memo.partyName) next.partyName = memo.partyName;
            if (memo.containerSize) next.containerSize = memo.containerSize;
            if (memo.fromLocation) next.fromLocation = memo.fromLocation;
            if (memo.toLocation) next.toLocation = memo.toLocation;
            const mFreight = Number(memo.totalFreight || memo.rate || 0);
            const mAdv = Number(memo.advance !== undefined ? memo.advance : (memo.advanceAmount || 0));
            const mBal = Number(memo.balance !== undefined ? memo.balance : Math.max(0, mFreight - mAdv));
            if (mFreight > 0) next.hireRate = mFreight;
            if (mAdv > 0) next.advanceCash = mAdv;
            if (memo.date) next.advanceDate = new Date(memo.date).toISOString().split("T")[0];
            next.outstandingAmount = mBal;
            if (mBal <= 0 && mFreight > 0) next.paymentStatus = "paid";
            else if (mAdv > 0) next.paymentStatus = "partial";
          }
        }
        if (name === "bookingId" && v && options?.bookings) {
          const b = options.bookings.find(
            (item) => item._id === v || item.id === v,
          );
          if (b) {
            const vendId =
              typeof b.transporterId === "object"
                ? b.transporterId?._id
                : b.transporterId || b.vendorId;
            if (vendId) next.vendorId = vendId;
            const vehId =
              typeof b.vehicleId === "object" ? b.vehicleId?._id : b.vehicleId;
            if (vehId) next.vehicleId = vehId;
            const pId =
              typeof b.billingPartyId === "object"
                ? b.billingPartyId?._id
                : b.billingPartyId || b.partyId;
            if (pId) next.partyId = pId;
            if (b.containerSize) next.containerSize = b.containerSize;
            if (b.fromCityId && options?.cities) {
              const c = options.cities.find(
                (ci) => ci._id === b.fromCityId || ci.id === b.fromCityId,
              );
              if (c) next.fromLocation = c.cityName || c.name;
            }
            if (b.toCityId && options?.cities) {
              const c = options.cities.find(
                (ci) => ci._id === b.toCityId || ci.id === b.toCityId,
              );
              if (c) next.toLocation = c.cityName || c.name;
            }
            if (b.hireRate) next.hireRate = Number(b.hireRate);
            if (!next.billDate)
              next.billDate = new Date().toISOString().split("T")[0];
            if (!next.paymentStatus) next.paymentStatus = "unpaid";
            if (!next.status) next.status = "issued";
          }
        }

        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh) {
            next.vehicleNumber = veh.vehicleNumber || "";
            if (veh.ownerName && !next.remarks) {
              next.remarks = `Owner: ${veh.ownerName}${veh.ownerPhone ? ` (${veh.ownerPhone})` : ""}`;
            }
          }
        }

        if (
          [
            "advanceDiesel",
            "advanceCash",
            "hireRate",
            "paidAmount",
            "catting",
            "extraExpense",
          ].includes(name)
        ) {
          const hire = Number(name === "hireRate" ? v : next.hireRate || 0);
          const extra = Number(name === "extraExpense" ? v : next.extraExpense || 0);
          const cat = Number(name === "catting" ? v : next.catting || 0);
          const dsl = Number(name === "advanceDiesel" ? v : next.advanceDiesel || 0);
          const csh = Number(name === "advanceCash" ? v : next.advanceCash || 0);
          const totalAdv = dsl + csh;
          const paid = Number(name === "paidAmount" ? v : next.paidAmount !== undefined ? next.paidAmount : totalAdv);
          const totalPayable = hire + extra;
          const bal = Math.max(0, totalPayable - paid - cat);
          next.outstandingAmount = bal;

          if (bal <= 0 && totalPayable > 0) next.paymentStatus = "paid";
          else if (paid > 0 || totalAdv > 0) next.paymentStatus = "partial";
          else next.paymentStatus = "unpaid";
        }

        if (name === "paymentStatus") {
          const hire = Number(next.hireRate || 0);
          if (v === "paid") {
            next.paidAmount = hire;
            next.outstandingAmount = 0;
            if (!next.advanceDate)
              next.advanceDate = new Date().toISOString().split("T")[0];
          } else if (v === "unpaid") {
            next.paidAmount = 0;
            next.outstandingAmount = hire;
          }
        }
      }

      // 3. Smart Auto-fill for Vendor Payments
      if (
        resource.key === "vendor-payments" &&
        name === "vendorBillId" &&
        v &&
        options?.["vendor-bills"]
      ) {
        const bill = options["vendor-bills"].find(
          (item) => item._id === v || item.id === v,
        );
        if (bill) {
          const vendId =
            typeof bill.vendorId === "object"
              ? bill.vendorId?._id
              : bill.vendorId;
          if (vendId) next.vendorId = vendId;
          const due = Number(
            bill.outstandingAmount !== undefined
              ? bill.outstandingAmount
              : bill.hireRate || 0,
          );
          if (due > 0) next.amount = due;
          if (!next.paymentDate)
            next.paymentDate = new Date().toISOString().split("T")[0];
          if (!next.paymentMode) next.paymentMode = "bank_transfer";
        }
      }

      // 4. Smart Auto-fill & Live Calculation for Company Lorry Settlements
      if (resource.key === "driver-trip-settlements") {
        if (name === "advanceMemoId" && v && options?.["advance-memos"]) {
          const memo = options["advance-memos"].find(
            (item) => (item._id || item.id) === v,
          );
          if (memo) {
            // 1. Vehicle
            let vId = memo.vehicleId ? (typeof memo.vehicleId === "object" ? memo.vehicleId._id : memo.vehicleId) : null;
            if (!vId && memo.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === memo.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;

            // 2. Driver
            let dId = memo.driverId ? (typeof memo.driverId === "object" ? memo.driverId._id : memo.driverId) : null;
            if (!dId && (memo.driverPhone || memo.driverName) && options?.drivers) {
              const md = options.drivers.find(dr => (memo.driverPhone && dr.phone === memo.driverPhone) || (memo.driverName && dr.name?.toLowerCase() === memo.driverName.toLowerCase()));
              if (md) dId = md._id || md.id;
            }
            if (dId) next.driverId = dId;
            if (memo.driverPhone) next.driverPhone = memo.driverPhone;

            // 3. Party
            let pId = memo.partyId ? (typeof memo.partyId === "object" ? memo.partyId._id : memo.partyId) : null;
            if (!pId && memo.partyName && options?.parties) {
              const mp = options.parties.find(p => (p.name || p.partyName || "").toLowerCase().trim() === memo.partyName.toLowerCase().trim());
              if (mp) pId = mp._id || mp.id;
            }
            if (pId) next.partyId = pId;

            // 4. Route & Container
            if (memo.containerSize || memo.guaranteeWeight) next.containerSize = memo.containerSize || memo.guaranteeWeight;
            if (memo.fromLocation) next.fromLocation = memo.fromLocation;
            if (memo.toLocation) next.toLocation = memo.toLocation;

            // 5. Driver Advance
            const memoAdv = Number(memo.advance !== undefined ? memo.advance : (memo.advanceAmount || memo.driverAdvance || 0));
            if (memoAdv > 0) next.advanceGiven = memoAdv;
            if (memo.date) next.advanceDate = new Date(memo.date).toISOString().split("T")[0];

            // 6. Linked Trip
            if (memo.tripId) {
              const tId = typeof memo.tripId === "object" ? memo.tripId._id : memo.tripId;
              next.tripId = tId;
              if (options?.trips) {
                const tr = options.trips.find(t => (t._id || t.id) === tId);
                if (tr) {
                  if (tr.startingOdometer && (!next.startKm || Number(next.startKm) === 0)) next.startKm = Number(tr.startingOdometer);
                  if (tr.endingOdometer && (!next.returnKm || Number(next.returnKm) === 0)) next.returnKm = Number(tr.endingOdometer);
                  if (tr.deliveryDate && !next.deliveryDate) next.deliveryDate = new Date(tr.deliveryDate).toISOString().split("T")[0];
                  if (tr.podDate && !next.podDate) next.podDate = tr.podDate;
                  const rVal = Number(tr.ownerRate !== undefined && tr.ownerRate !== null ? tr.ownerRate : (tr.rate || 0));
                  if (rVal > 0) next.rs = rVal;
                }
              }
            }

            if (!next.rs || Number(next.rs) === 0) {
              const mFreight = Number(memo.totalFreight || 0);
              if (mFreight > 0) next.rs = mFreight;
            }

            // Recalculate totals
            const skm = Number(next.startKm || 0);
            const rkm = Number(next.returnKm || 0);
            if (rkm >= skm && skm > 0) next.totalKm = rkm - skm;
            const diesel = Number(next.dieselExpense || 0);
            const toll = Number(next.tollExpense || 0);
            const ac = Number(next.accountAdvance || 0);
            const urea = Number(next.ureaExpense || 0);
            const rto = Number(next.policeRTOExpense || 0);
            const extra = Number(next.extraExpense || 0);
            const total = diesel + toll + ac + urea + rto;
            next.totalDriverExpenditure = total;
            next.netPayableToDriver = Number(next.advanceGiven || 0) - total;
            next.finalAmount = total + extra;
          }
        }
        if (name === "tripId" && v && options?.trips) {
          const tr = options.trips.find(
            (item) => item._id === v || item.id === v,
          );
          if (tr) {
            let vId = tr.vehicleId ? (typeof tr.vehicleId === "object" ? tr.vehicleId._id : tr.vehicleId) : null;
            if (!vId && tr.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === tr.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;

            let dId = tr.driverId ? (typeof tr.driverId === "object" ? tr.driverId._id : tr.driverId) : null;
            if (!dId && (tr.driverPhone || tr.driverName) && options?.drivers) {
              const md = options.drivers.find(dr => (tr.driverPhone && dr.phone === tr.driverPhone) || (tr.driverName && dr.name?.toLowerCase() === tr.driverName.toLowerCase()));
              if (md) dId = md._id || md.id;
            }
            if (dId) next.driverId = dId;
            if (tr.driverPhone) next.driverPhone = tr.driverPhone;

            if (tr.containerSize) next.containerSize = tr.containerSize;
            if (tr.fromCity) next.fromLocation = tr.fromCity;
            if (tr.toCity) next.toLocation = tr.toCity;

            let pId = tr.partyId ? (typeof tr.partyId === "object" ? tr.partyId._id : tr.partyId) : null;
            if (!pId && tr.partyName && options?.parties) {
              const mp = options.parties.find(p => (p.name || p.partyName || "").toLowerCase().trim() === tr.partyName.toLowerCase().trim());
              if (mp) pId = mp._id || mp.id;
            }
            if (pId) next.partyId = pId;

            let mId = tr.advanceMemoId ? (typeof tr.advanceMemoId === "object" ? tr.advanceMemoId._id : tr.advanceMemoId) : null;
            if (!mId && tr.advanceMemoNumber && options?.["advance-memos"]) {
              const mm = options["advance-memos"].find(m => String(m.memoNumber) === String(tr.advanceMemoNumber));
              if (mm) mId = mm._id || mm.id;
            }
            if (mId) next.advanceMemoId = mId;

            if (tr.deliveryDate && !next.deliveryDate)
              next.deliveryDate = new Date(tr.deliveryDate).toISOString().split("T")[0];
            if (tr.podDate && !next.podDate) next.podDate = tr.podDate;

            if (
              tr.startingOdometer &&
              (!next.startKm || Number(next.startKm) === 0)
            ) {
              next.startKm = Number(tr.startingOdometer);
            }
            if (
              tr.endingOdometer &&
              (!next.returnKm || Number(next.returnKm) === 0)
            ) {
              next.returnKm = Number(tr.endingOdometer);
            }

            const adv = Number(tr.advanceAmount || 0);
            if (adv > 0) next.advanceGiven = adv;
            if (tr.advanceDate && !next.advanceDate) {
              next.advanceDate = new Date(tr.advanceDate).toISOString().split("T")[0];
            }

            const rVal = Number(tr.ownerRate !== undefined && tr.ownerRate !== null ? tr.ownerRate : (tr.rate || 0));
            if (rVal > 0) next.rs = rVal;

            if (!next.settlementDate)
              next.settlementDate = new Date().toISOString().split("T")[0];

            // Recalculate totals
            const skm = Number(next.startKm || 0);
            const rkm = Number(next.returnKm || 0);
            if (rkm >= skm && skm > 0) next.totalKm = rkm - skm;
            const diesel = Number(next.dieselExpense || 0);
            const toll = Number(next.tollExpense || 0);
            const ac = Number(next.accountAdvance || 0);
            const urea = Number(next.ureaExpense || 0);
            const rto = Number(next.policeRTOExpense || 0);
            const extra = Number(next.extraExpense || 0);
            const total = diesel + toll + ac + urea + rto;
            next.totalDriverExpenditure = total;
            next.netPayableToDriver = Number(next.advanceGiven || 0) - total;
            next.finalAmount = total + extra;
          }
        }

        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh?.driverId && !next.driverId) {
            const resolvedDId =
              typeof veh.driverId === "object"
                ? veh.driverId._id
                : veh.driverId;
            next.driverId = resolvedDId;
            if (options?.drivers) {
              const drv = options.drivers.find(
                (d) => d._id === resolvedDId || d.id === resolvedDId,
              );
              if (drv?.phone && !next.driverPhone) next.driverPhone = drv.phone;
            }
          }
          if (
            veh?.currentOdometer &&
            (!next.startKm || Number(next.startKm) === 0)
          ) {
            next.startKm = Number(veh.currentOdometer);
          }
        }

        if (name === "driverId" && v && options?.drivers) {
          const drv = options.drivers.find(
            (item) => item._id === v || item.id === v,
          );
          if (drv?.phone) {
            next.driverPhone = drv.phone;
          }
        }

        if (
          [
            "startKm",
            "returnKm",
            "advanceGiven",
            "dieselExpense",
            "tollExpense",
            "accountAdvance",
            "totalDriverBata",
            "ureaExpense",
            "policeRTOExpense",
            "extraExpense",
            "otherRoadExpense",
          ].includes(name)
        ) {
          const start = Number(name === "startKm" ? v : next.startKm || 0);
          const ret = Number(name === "returnKm" ? v : next.returnKm || 0);
          if (ret >= start && start > 0) {
            next.totalKm = ret - start;
          }

          const diesel = Number(
            name === "dieselExpense" ? v : next.dieselExpense || 0,
          );
          const toll = Number(
            name === "tollExpense" ? v : next.tollExpense || 0,
          );
          const ac = Number(
            name === "accountAdvance"
              ? v
              : next.accountAdvance || next.totalDriverBata || 0,
          );
          const urea = Number(
            name === "ureaExpense" ? v : next.ureaExpense || 0,
          );
          const rto = Number(
            name === "policeRTOExpense" ? v : next.policeRTOExpense || 0,
          );
          const other = Number(
            name === "otherRoadExpense" ? v : next.otherRoadExpense || 0,
          );
          const extra = Number(
            name === "extraExpense" ? v : next.extraExpense || 0,
          );

          const totalExp = diesel + toll + ac + urea + rto + other;
          next.totalDriverExpenditure = totalExp;

          const adv = Number(
            name === "advanceGiven" ? v : next.advanceGiven || 0,
          );
          next.netPayableToDriver = adv - totalExp;
          next.finalAmount = totalExp + extra;
        }
      }

      // 5. Smart Auto-fill for Trips
      if (resource.key === "trips") {
        if (name === "bookingId" && v && options?.bookings) {
          const b = options.bookings.find(
            (item) => item._id === v || item.id === v,
          );
          if (b) {
            if (b.vehicleId)
              next.vehicleId =
                typeof b.vehicleId === "object" ? b.vehicleId._id : b.vehicleId;
            if (b.driverId)
              next.driverId =
                typeof b.driverId === "object" ? b.driverId._id : b.driverId;
            if (b.fromCityId)
              next.fromCityId =
                typeof b.fromCityId === "object"
                  ? b.fromCityId._id
                  : b.fromCityId;
            if (b.toCityId)
              next.toCityId =
                typeof b.toCityId === "object" ? b.toCityId._id : b.toCityId;
            if (b.containerNumber) next.containerNumber = b.containerNumber;
            if (b.containerSize) next.containerSize = b.containerSize;
            if (b.shippingLine) next.shippingLine = b.shippingLine;
            if (b.customsSealNumber)
              next.customsSealNumber = b.customsSealNumber;
            if (!next.dispatchDate)
              next.dispatchDate = new Date().toISOString().split("T")[0];
          }
        }
        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh?.driverId) {
            next.driverId =
              typeof veh.driverId === "object"
                ? veh.driverId._id
                : veh.driverId;
          }
          if (veh?.containerSize) {
            next.containerSize = veh.containerSize;
          }
        }
      }
      if (resource.key === "expenses" || resource.key === "trip-expenses") {
        if (name === "tripId" && v && options?.trips) {
          const tr = options.trips.find(
            (item) => item._id === v || item.id === v,
          );
          if (tr) {
            let vId = tr.vehicleId ? (typeof tr.vehicleId === "object" ? tr.vehicleId._id : tr.vehicleId) : null;
            if (!vId && tr.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === tr.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;

            let dId = tr.driverId ? (typeof tr.driverId === "object" ? tr.driverId._id : tr.driverId) : null;
            if (!dId && (tr.driverPhone || tr.driverName) && options?.drivers) {
              const md = options.drivers.find(dr => (tr.driverPhone && dr.phone === tr.driverPhone) || (tr.driverName && dr.name?.toLowerCase() === tr.driverName.toLowerCase()));
              if (md) dId = md._id || md.id;
            }
            if (dId) next.driverId = dId;

            if (!next.expenseDate && tr.dispatchDate) {
              next.expenseDate = new Date(tr.dispatchDate).toISOString().split("T")[0];
            } else if (!next.expenseDate) {
              next.expenseDate = new Date().toISOString().split("T")[0];
            }

            if (!next.description && tr.fromCity && tr.toCity) {
              next.description = `Trip #${tr.tripNumber} (${tr.fromCity} ➔ ${tr.toCity})`;
            }
          }
        }
        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh?.driverId) {
            next.driverId =
              typeof veh.driverId === "object"
                ? veh.driverId._id
                : veh.driverId;
          }
          if (veh?.containerSize) {
            next.containerSize = veh.containerSize;
          }
        }
        if (name === "driverId" && v && options?.drivers) {
          if (!next.vehicleId && options?.vehicles) {
            const assignedVeh = options.vehicles.find(veh => {
              const d = typeof veh.driverId === "object" ? veh.driverId?._id : veh.driverId;
              return String(d) === String(v);
            });
            if (assignedVeh) next.vehicleId = assignedVeh._id || assignedVeh.id;
          }
        }
      }

      // 8. Smart Auto-fill for Fuels
      if (resource.key === "fuels") {
        if (name === "tripId" && v && options?.trips) {
          const tr = options.trips.find(
            (item) => item._id === v || item.id === v,
          );
          if (tr) {
            let vId = tr.vehicleId ? (typeof tr.vehicleId === "object" ? tr.vehicleId._id : tr.vehicleId) : null;
            if (!vId && tr.truckNumber && options?.vehicles) {
              const mv = options.vehicles.find(veh => (veh.vehicleNumber || "").replace(/\s+/g, "").toUpperCase() === tr.truckNumber.replace(/\s+/g, "").toUpperCase());
              if (mv) vId = mv._id || mv.id;
            }
            if (vId) next.vehicleId = vId;

            let dId = tr.driverId ? (typeof tr.driverId === "object" ? tr.driverId._id : tr.driverId) : null;
            if (!dId && (tr.driverPhone || tr.driverName) && options?.drivers) {
              const md = options.drivers.find(dr => (tr.driverPhone && dr.phone === tr.driverPhone) || (tr.driverName && dr.name?.toLowerCase() === tr.driverName.toLowerCase()));
              if (md) dId = md._id || md.id;
            }
            if (dId) next.driverId = dId;

            if (!next.fuelDate && tr.dispatchDate) {
              next.fuelDate = new Date(tr.dispatchDate).toISOString().split("T")[0];
            } else if (!next.fuelDate) {
              next.fuelDate = new Date().toISOString().split("T")[0];
            }
            if (tr.startingOdometer && (!next.odometerReading || Number(next.odometerReading) === 0)) {
              next.odometerReading = Number(tr.startingOdometer);
            }
          }
        }
        if (name === "vehicleId" && v && options?.vehicles) {
          const veh = options.vehicles.find(
            (item) => item._id === v || item.id === v,
          );
          if (veh?.driverId && !next.driverId) {
            next.driverId =
              typeof veh.driverId === "object"
                ? veh.driverId._id
                : veh.driverId;
          }
          if (
            veh?.currentOdometer &&
            (!next.odometerReading || Number(next.odometerReading) === 0)
          ) {
            next.odometerReading = Number(veh.currentOdometer);
          }
          if (!next.fuelDate)
            next.fuelDate = new Date().toISOString().split("T")[0];
        }
      }

      // Smart Auto-fill for Employees: when employeeType changes
      if (resource.key === "employees" && name === "employeeType") {
        if (v === "driver") {
          if (!next.department || next.department === "")
            next.department = "Fleet Operations";
          if (!next.designation || next.designation === "")
            next.designation = "Commercial Driver";
        } else if (v === "accountant") {
          if (!next.department || next.department === "")
            next.department = "Accounts & Finance";
          if (!next.designation || next.designation === "")
            next.designation = "Accountant";
        } else if (v === "manager") {
          if (!next.department || next.department === "")
            next.department = "Administration & HR";
          if (!next.designation || next.designation === "")
            next.designation = "Branch Manager";
        } else if (v === "office_staff") {
          if (!next.department || next.department === "")
            next.department = "Dispatch & Logistics";
          if (!next.designation || next.designation === "")
            next.designation = "Operations Staff";
        }
      }

      return next;
    });
  };

  // Auto-fill driver from vehicle when prefilled via URL or async options load
  useEffect(() => {
    if (form.vehicleId && !form.driverId && options?.vehicles?.length) {
      const foundVeh = options.vehicles.find(
        (veh) => veh._id === form.vehicleId || veh.id === form.vehicleId,
      );
      if (foundVeh?.driverId) {
        const dId =
          typeof foundVeh.driverId === "object"
            ? foundVeh.driverId._id || foundVeh.driverId.id
            : foundVeh.driverId;
        if (dId) {
          setForm((prev) =>
            prev.driverId ? prev : { ...prev, driverId: dId },
          );
        }
      }
    }
  }, [form.vehicleId, form.driverId, options?.vehicles]);

  // Auto-fill Customer Payments from invoice when prefilled via URL or async options load
  useEffect(() => {
    if (
      resource.key === "customer-payments" &&
      form.invoiceId &&
      options?.["customer-invoices"]?.length
    ) {
      const inv = options["customer-invoices"].find(
        (i) => i._id === form.invoiceId || i.id === form.invoiceId,
      );
      if (inv) {
        setForm((prev) => {
          const next = { ...prev };
          let changed = false;
          const pId =
            typeof inv.partyId === "object" ? inv.partyId?._id : inv.partyId;
          if (pId && !next.partyId) {
            next.partyId = pId;
            changed = true;
          }
          const due = Number(
            inv.outstandingAmount !== undefined
              ? inv.outstandingAmount
              : inv.grandTotal || 0,
          );
          if (due > 0 && !next.amount) {
            next.amount = due;
            changed = true;
          }
          if (!next.paymentDate) {
            next.paymentDate = new Date().toISOString().split("T")[0];
            changed = true;
          }
          if (!next.paymentMode) {
            next.paymentMode = "bank_transfer";
            changed = true;
          }
          return changed ? next : prev;
        });
      }
    }
  }, [resource.key, form.invoiceId, options?.["customer-invoices"]]);

  // Auto-fill Customer Invoice fields from booking on initial load or async options load
  useEffect(() => {
    if (resource.key === "customer-invoices") {
      setForm((prev) => {
        const next = { ...prev };
        let changed = false;

        if (!next.invoiceDate) {
          next.invoiceDate = new Date().toISOString().split("T")[0];
          changed = true;
        }
        if (!next.paymentStatus) {
          next.paymentStatus = "unpaid";
          changed = true;
        }
        if (!next.status) {
          next.status = "draft";
          changed = true;
        }
        if (next.taxPercent === undefined || next.taxPercent === "") {
          next.taxPercent = 0;
          changed = true;
        }

        if (next.bookingId && options?.bookings?.length) {
          const booking = options.bookings.find(
            (b) => b._id === next.bookingId || b.id === next.bookingId,
          );
          if (booking) {
            const pId =
              typeof booking.billingPartyId === "object"
                ? booking.billingPartyId?._id
                : booking.billingPartyId || booking.partyId;
            if (pId && !next.partyId) {
              next.partyId = pId;
              changed = true;
            }

            const rate = Number(booking.billingRate || booking.rate || 0);
            if (rate && (!next.freightRate || Number(next.freightRate) === 0)) {
              next.freightRate = rate;
              changed = true;
            }

            const qty = Number(booking.quantity || 0);
            if (qty && (!next.quantity || Number(next.quantity) === 0)) {
              next.quantity = qty;
              changed = true;
            }

            if (booking.unit && !next.unit) {
              next.unit = booking.unit;
              changed = true;
            }

            const effectiveRate = Number(next.freightRate || rate || 0);
            const effectiveQty = Number(next.quantity || qty || 0);
            const freight = effectiveRate * effectiveQty;
            if (
              freight &&
              (!next.freightAmount || Number(next.freightAmount) === 0)
            ) {
              next.freightAmount = freight;
              changed = true;
            }

            const taxable =
              freight +
              Number(next.hammali || 0) +
              Number(next.detention || 0) +
              Number(next.otherCharges || 0);
            if (
              taxable &&
              (!next.taxableAmount || Number(next.taxableAmount) === 0)
            ) {
              next.taxableAmount = taxable;
              changed = true;
            }

            const taxPct = Number(
              next.taxPercent !== undefined && next.taxPercent !== ""
                ? next.taxPercent
                : 0,
            );
            const taxAmt = Math.round((taxable * taxPct) / 100);
            if (taxAmt && (!next.taxAmount || Number(next.taxAmount) === 0)) {
              next.taxAmount = taxAmt;
              changed = true;
            }
          }
        }

        return changed ? next : prev;
      });
    }
  }, [resource.key, form.bookingId, options?.bookings]);

  // Auto-fetch next sequence number for resources with sequential number fields
  useEffect(() => {
    if (row && idOf(row)) return; // Only for creation mode

    const sequenceResources = [
      "customer-invoices",
      "customer-payments",
      "bookings",
      "trips",
      "supply-orders",
      "do-received",
      "vendor-bills",
      "vendor-payments",
      "expenses",
      "trip-expenses",
      "employee-advances",
      "salary-payments",
    ];

    if (!sequenceResources.includes(resource.key)) return;

    const autoNumberFields = [
      "invoiceNumber",
      "paymentNumber",
      "bookingNumber",
      "soNumber",
      "doNumber",
      "billNumber",
      "expenseNumber",
      "advanceNumber",
    ];

    const hasSeqField = resource.fields.some((f) =>
      autoNumberFields.includes(f.name),
    );

    if (!hasSeqField) return;

    let isMounted = true;
    api
      .get(`/sequence/next?type=${resource.key}`)
      .then((res) => {
        if (!isMounted) return;
        const data = res.data?.data;
        if (data) {
          setForm((prev) => {
            const next = { ...prev };
            if (data.bookingNumber && !next.bookingNumber) {
              next.bookingNumber = data.bookingNumber;
            }
            if (data.number) {
              const targetField = resource.fields.find((f) =>
                autoNumberFields.includes(f.name),
              )?.name;
              if (targetField && !next[targetField]) {
                next[targetField] = data.number;
              }
            }
            return next;
          });
        }
      })
      .catch((err) => {
        console.warn("Sequence auto-fetch failed:", err);
      });

    return () => {
      isMounted = false;
    };
  }, [resource.key, row]);

  const isMarketVehicle =
    resource.key === "vehicles" &&
    (form.ownerType === "market" ||
      form.ownership === "market" ||
      vehicleOwnership === "market");

  const fieldsToRender = resource.fields.filter((f) => {
    if (f.readOnly || f.hidden) return false;
    if (resource.key === "vehicles") {
      if (isMarketVehicle) {
        // Market Lorry / Broker Truck: show broker truck fields AND compliance documents
        const marketFields = [
          "vehicleNumber",
          "vehicleType",
          "containerSize",
          "driverId",
          "brokerName",
          "ownerPhone",
          "payloadCapacity",
          "rcNumber",
          "rcExpiryDate",
          "rcDocument",
          "insuranceCompany",
          "insurancePolicyNumber",
          "insuranceExpiryDate",
          "fitnessNumber",
          "fitnessExpiryDate",
          "permitNumber",
          "permitExpiryDate",
          "pucNumber",
          "pucExpiryDate",
          "roadTaxExpiryDate",
          "status",
          "notes",
        ];
        return marketFields.includes(f.name);
      } else {
        // Company Fleet: hide broker-specific fields
        return f.name !== "brokerName" && f.name !== "ownerType";
      }
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-hidden flex flex-col rounded-3xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-xl font-black flex items-center gap-2 text-slate-900">
              {resource.key === "vehicles" && (
                <LucideIcons.Truck className="h-5 w-5 text-amber-500" />
              )}
              {resource.key === "drivers" && (
                <LucideIcons.UserPlus className="h-5 w-5 text-amber-500" />
              )}
              {row && idOf(row)
                ? `Edit ${resource.singular}`
                : `Add New ${resource.singular}`}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 hover:bg-slate-100"
          >
            <X />
          </button>
        </div>
        <div className="overflow-y-auto p-6 flex-1">
          {resource.key === "vehicles" && (
            <div className="mb-5 rounded-2xl border border-amber-300/40 bg-gradient-to-r from-amber-50 via-slate-50 to-amber-50 p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <LucideIcons.Truck className="h-4 w-4 text-amber-600" />
                    Vehicle Ownership
                  </span>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isMarketVehicle
                      ? "🚚 Market Lorry (Broker) — Third-party hired truck (enter vehicle number & broker details)"
                      : "🏢 Company Fleet (Own) — Owned commercial fleet (with RC, insurance & fitness compliance)"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setVehicleOwnership("own");
                      change("ownerType", "own");
                      change("ownership", "own");
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                      !isMarketVehicle
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <LucideIcons.Building2 className="h-3.5 w-3.5" />
                    <span>🏢 Company Fleet (Own)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVehicleOwnership("market");
                      change("ownerType", "market");
                      change("ownership", "market");
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                      isMarketVehicle
                        ? "bg-amber-500 text-slate-950 shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <LucideIcons.Truck className="h-3.5 w-3.5" />
                    <span>🚚 Market Lorry (Broker)</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {fieldsToRender.map((field) => {
              // Custom handling for Customer Invoices payment status
              if (
                resource.key === "customer-invoices" &&
                field.name === "paymentStatus"
              ) {
                const isEdit = Boolean(row && idOf(row));
                if (isEdit) {
                  const pStatus =
                    form.paymentStatus || row.paymentStatus || "unpaid";
                  const pPaid = Number(row.paidAmount || form.paidAmount || 0);
                  const pOut = Number(
                    row.outstandingAmount !== undefined
                      ? row.outstandingAmount
                      : form.outstandingAmount || 0,
                  );
                  const pTotal = Number(row.grandTotal || form.grandTotal || 0);
                  return (
                    <div
                      key={field.name}
                      className="col-span-full rounded-2xl border border-slate-200 bg-slate-50/80 p-4 shadow-xs mt-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                            Payment Status & Ledger
                          </span>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider border ${
                                pStatus === "paid"
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : pStatus === "partial"
                                    ? "bg-sky-100 text-sky-800 border-sky-300"
                                    : "bg-rose-100 text-rose-800 border-rose-300"
                              }`}
                            >
                              {pStatus}
                            </span>
                            <span className="text-xs font-semibold text-slate-700">
                              Grand Total: ₹{pTotal.toLocaleString("en-IN")} •
                              Paid: ₹{pPaid.toLocaleString("en-IN")} • Due: ₹
                              {pOut.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                        {pStatus !== "paid" && (
                          <button
                            type="button"
                            onClick={() => {
                              const pId =
                                typeof form.partyId === "object"
                                  ? form.partyId?._id
                                  : form.partyId ||
                                    (typeof row.partyId === "object"
                                      ? row.partyId?._id
                                      : row.partyId);
                              router.push(
                                `/customer-payments?autoOpenAdd=true&invoiceId=${idOf(row)}&partyId=${pId || ""}&amount=${pOut || pTotal}`,
                              );
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer"
                          >
                            <LucideIcons.CreditCard className="h-4 w-4 text-emerald-200" />
                            Record Payment in Customer Payments
                          </button>
                        )}
                      </div>
                      {pStatus !== "paid" ? (
                        <p className="mt-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 leading-relaxed">
                          ⚠️ Payment status cannot be changed directly here to
                          maintain audit integrity. Click the button above to
                          record received payment with Payment Mode, Cheque/UTR,
                          and automatic ledger update.
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                          <LucideIcons.CheckCircle2 className="h-4 w-4" />
                          This commercial invoice has been fully settled in
                          Customer Payments.
                        </p>
                      )}
                    </div>
                  );
                }

                // In Create Mode: Render paymentStatus dropdown + dynamic payment inputs if paid or partial
                return (
                  <div key={field.name} className="col-span-full space-y-3">
                    <Field
                      field={field}
                      resource={resource}
                      value={form[field.name] || "unpaid"}
                      options={options}
                      setOptions={setOptions}
                      onChange={(v, raw) => change(field.name, v, raw)}
                      form={form}
                      setForm={setForm}
                      rows={rows}
                    />

                    {form.paymentStatus && form.paymentStatus !== "unpaid" && (
                      <div className="rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/50 p-4 space-y-3 shadow-xs">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">
                              ₹
                            </span>
                            <h4 className="text-xs font-black uppercase tracking-wider text-emerald-950">
                              {form.paymentStatus === "paid"
                                ? "Immediate Full Payment Settlement"
                                : "Partial / Advance Payment Details"}
                            </h4>
                          </div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-200/70 px-2 py-0.5 rounded border border-emerald-300">
                            Auto-Creates Payment Voucher
                          </span>
                        </div>

                        <div className="grid gap-3 md:grid-cols-3">
                          {form.paymentStatus === "partial" && (
                            <div>
                              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-700">
                                Amount Received Now{" "}
                                <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={form.paidAmount || ""}
                                onChange={(e) =>
                                  change("paidAmount", e.target.value)
                                }
                                placeholder="e.g. 10000"
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
                                required
                              />
                              <span className="text-[10px] text-slate-500 mt-1 block">
                                Due Balance: ₹
                                {Math.max(
                                  0,
                                  (form.grandTotal ||
                                    (form.freightAmount || 0) +
                                      (form.hammali || 0) +
                                      (form.detention || 0) +
                                      (form.otherCharges || 0) +
                                      (form.taxAmount || 0) ||
                                    0) - Number(form.paidAmount || 0),
                                ).toLocaleString("en-IN")}
                              </span>
                            </div>
                          )}

                          <div
                            className={
                              form.paymentStatus === "paid"
                                ? "md:col-span-1"
                                : ""
                            }
                          >
                            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-700">
                              Payment Mode{" "}
                              <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={form.paymentMode || "bank_transfer"}
                              onChange={(e) =>
                                change("paymentMode", e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
                              required
                            >
                              <option value="bank_transfer">
                                Bank Transfer (NEFT/RTGS/IMPS)
                              </option>
                              <option value="upi">UPI / QR Code</option>
                              <option value="cash">Cash</option>
                              <option value="cheque">Cheque</option>
                              <option value="neft">NEFT</option>
                              <option value="rtgs">RTGS</option>
                              <option value="imps">IMPS</option>
                              <option value="other">Other</option>
                            </select>
                          </div>

                          <div
                            className={
                              form.paymentStatus === "paid"
                                ? "md:col-span-2"
                                : ""
                            }
                          >
                            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-700">
                              Reference / UTR / Cheque No.
                            </label>
                            <input
                              type="text"
                              value={form.referenceNumber || ""}
                              onChange={(e) =>
                                change("referenceNumber", e.target.value)
                              }
                              placeholder="e.g. UTR20261013098 / Cheque #123456"
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none"
                            />
                          </div>
                        </div>

                        <p className="text-[11px] text-emerald-900 bg-emerald-100/60 p-2 rounded-lg border border-emerald-200 leading-relaxed">
                          💡{" "}
                          {form.paymentStatus === "paid"
                            ? `Full payment of ₹${Number(form.paidAmount || form.grandTotal || Number(form.freightRate || form.freightAmount || 0) - Number(form.advanceReceived || 0) || 0).toLocaleString("en-IN")} will be settled now.`
                            : `Received ₹${Number(form.paidAmount || 0).toLocaleString("en-IN")} will be settled. Remaining balance will remain outstanding.`}
                        </p>
                      </div>
                    )}
                  </div>
                );
              }

              // Standard Field rendering for all other fields
              return (
                <div
                  key={field.name}
                  className={
                    field.type === "textarea" ||
                    field.type === "expense_breakdown" ||
                    ["extraExpense", "extraExp", "lorryExtraExp", "otherCharges"].includes(field.name)
                      ? "col-span-full"
                      : ""
                  }
                >
                  {field.section && (
                    <div className="col-span-full mt-4 first:mt-0 mb-3 pt-3 border-t border-slate-200">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
                        {field.section}
                      </h4>
                      {field.sectionDesc && (
                        <p className="mt-1 text-xs text-slate-600 font-medium bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 leading-relaxed">
                          {field.sectionDesc}
                        </p>
                      )}
                    </div>
                  )}
                  <Field
                    field={field}
                    resource={resource}
                    value={form[field.name]}
                    options={options}
                    setOptions={setOptions}
                    onChange={(v, raw) => change(field.name, v, raw)}
                    form={form}
                    setForm={setForm}
                    rows={rows}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t bg-slate-50 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <button
            disabled={saving}
            onClick={() => onSave(form)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950 shadow-md transition disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <Spinner />
            ) : (
              <>
                <LucideIcons.Save className="h-4 w-4" />
                {resource.key === "vehicles"
                  ? "Save Vehicle"
                  : resource.key === "drivers"
                    ? "Save Driver"
                    : `Save ${resource.singular}`}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
function Field({
  field,
  resource = null,
  value,
  options,
  setOptions,
  onChange,
  form,
  setForm,
  rows = [],
}) {
  let formattedValue =
    value && typeof value === "object"
      ? value._id || value.id || ""
      : (value ?? "");

  // Auto-default status field if empty, unset, or unselected
  if (
    field.name === "status" &&
    (!formattedValue ||
      formattedValue === "" ||
      String(formattedValue).toLowerCase().startsWith("select"))
  ) {
    const hasActive = field.options?.some(
      (o) => (typeof o === "object" ? o.value : o) === "active",
    );
    if (hasActive || field.defaultValue === "active" || !field.options) {
      formattedValue = field.defaultValue || "active";
    }
  }

  if (
    field.type === "date" &&
    typeof formattedValue === "string" &&
    formattedValue.includes("T")
  ) {
    formattedValue = formattedValue.split("T")[0];
  }

  const sequenceResources = [
    "customer-invoices",
    "customer-payments",
    "bookings",
    "trips",
    "supply-orders",
    "do-received",
    "vendor-bills",
    "vendor-payments",
    "expenses",
    "trip-expenses",
    "employee-advances",
    "salary-payments",
  ];

  const isAutoSeqField =
    resource?.key !== "maintenances" &&
    (resource ? sequenceResources.includes(resource.key) : true) &&
    [
      "invoiceNumber",
      "paymentNumber",
      "bookingNumber",
      "soNumber",
      "doNumber",
      "billNumber",
      "expenseNumber",
      "advanceNumber",
    ].includes(field.name);

  const labelClass =
    "mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600";

  const common = {
    value: formattedValue,
    required: field.required,
    disabled: Boolean(field.readOnly || field.disabled),
    onChange: (e) => onChange(e.target.value),
    placeholder: field.placeholder,
  };

  const renderLabel = () => (
    <span
      className={`${labelClass} flex items-center justify-between gap-1.5 flex-wrap`}
    >
      <span className="flex items-center gap-1.5 flex-wrap">
        <span>
          {field.label}
          {field.required && <span className="ml-1 text-red-500">*</span>}
        </span>
        {field.hint && (
          <span
            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal border ${
              field.hintType === "market"
                ? "bg-amber-100 text-amber-900 border-amber-300"
                : field.hintType === "destination"
                  ? "bg-indigo-100 text-indigo-900 border-indigo-300"
                  : "bg-slate-100 text-slate-700 border-slate-300"
            }`}
          >
            {field.hint}
          </span>
        )}
      </span>
      {field.autoCalculated && (
        <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-indigo-700 border border-indigo-500/30">
          ⚡ Auto-Calculated
        </span>
      )}
      {isAutoSeqField && (
        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-700 border border-amber-500/30">
          Auto-Generated • Editable
        </span>
      )}
    </span>
  );

  if (
    field.type === "expense_breakdown" ||
    field.name === "extraExpense" ||
    field.name === "extraExp" ||
    field.name === "lorryExtraExp" ||
    (field.name === "otherCharges" &&
      (resource?.key === "customer-invoices" ||
        resource?.key === "vendor-bills"))
  ) {
    const rawExpenses = form?.extraExpenses || form?.lorryExtraExpenses || [];
    return (
      <div className="col-span-full block">
        <ExpenseBreakdownEditor
          label={field.label}
          amount={formattedValue || 0}
          expenses={Array.isArray(rawExpenses) ? rawExpenses : []}
          onChange={(sum, items) => {
            onChange(sum);
            if (typeof setForm === "function") {
              setForm((prev) => ({
                ...prev,
                [field.name]: sum,
                [field.name === "lorryExtraExp" ? "lorryExtraExpenses" : "extraExpenses"]: items,
              }));
            }
          }}
          placeholder={field.placeholder || "0"}
          helperText={field.helperText}
          theme={
            resource?.key === "driver-trip-settlements"
              ? "amber"
              : resource?.key === "vendor-bills"
                ? "emerald"
                : "blue"
          }
        />
      </div>
    );
  }

  if (field.type === "file") {
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, "") ||
      "http://localhost:8000";
    return (
      <label className="block">
        {renderLabel()}
        <input
          type="file"
          accept={field.accept}
          onChange={(e) => onChange(e.target.files?.[0] || "")}
          className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm"
        />
        {field.helperText && (
          <p className="mt-1 text-[11px] font-medium text-slate-500 leading-tight">
            {field.helperText}
          </p>
        )}
        {value && typeof value === "string" && (
          <p className="mt-2 text-xs text-slate-500">
            Existing file:{" "}
            <a
              href={resolveDocUrl(value)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 underline font-semibold ml-1"
            >
              View / Download
            </a>
          </p>
        )}
      </label>
    );
  }
  if (field.type === "textarea")
    return (
      <label className="block md:col-span-2">
        {renderLabel()}
        <Textarea {...common} />
        {field.helperText && (
          <p className="mt-1 text-[11px] font-medium text-slate-500 leading-tight">
            {field.helperText}
          </p>
        )}
      </label>
    );
  if (field.type === "select") {
    if (field.name === "status") {
      return (
        <label className="block">
          {renderLabel()}
          <Select {...common}>
            {field.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {field.helperText && (
            <p className="mt-1 text-[11px] font-medium text-slate-500 leading-tight">
              {field.helperText}
            </p>
          )}
        </label>
      );
    }

    let opts = field.ref
      ? (options[field.ref] || []).map((x) => ({
          value: x._id,
          label:
            (field.ref === "drivers" && x.name && x.phone
              ? `${x.name} (${x.phone})`
              : null) ||
            (field.ref === "drivers" && x.phone
              ? `${x.phone} • ${x.name}`
              : null) ||
            (field.ref === "employees" && x.name
              ? `${x.name} ${x.employeeCode ? `[${x.employeeCode}]` : ""} — ${x.designation || x.department || "Staff"} (Basic: ₹${Number(x.basicSalary || x.salary || 0).toLocaleString("en-IN")})`
              : null) ||
            (field.ref === "payrolls"
              ? (() => {
                  const emp =
                    typeof x.employeeId === "object"
                      ? x.employeeId
                      : options?.employees?.find(
                          (e) => (e._id || e.id) === x.employeeId,
                        );
                  const empName = emp?.name || "Staff";
                  const month = x.payrollMonth || "Month";
                  const net = Number(x.netSalary || 0).toLocaleString("en-IN");
                  return `${month} — ${empName} (Net Salary: ₹${net})`;
                })()
              : null) ||
            (x.bookingNumber
              ? `${x.bookingNumber} ${x.billingPartyId?.name ? `— ${x.billingPartyId.name}` : ""}`
              : null) ||
            (x.vehicleNumber
              ? `${x.vehicleNumber} ${x.vehicleType ? `(${x.vehicleType})` : ""}${x.ownerType === "market" || x.brokerName ? ` • 🚚 Market Lorry` : " • 🏢 Fleet"}`
              : null) ||
            ((field.ref === "parties" || field.ref === "customers") && x.name
              ? x.name
              : null) ||
            (x.name
              ? field.ref === "parties" ||
                field.ref === "customers" ||
                field.ref === "vendors" ||
                !x.phone
                ? x.name
                : `${x.name} (${x.phone})`
              : null) ||
            (x.memoNumber
              ? `Memo #${x.memoNumber} • ${x.truckNumber || x.vehicleNumber || ""} • ${x.driverName || ""} ${x.partyName ? `(${x.partyName})` : ""}`
              : null) ||
            (x.tripNumber
              ? `${x.tripNumber} • ${x.truckNumber || (typeof x.vehicleId === "object" ? x.vehicleId?.vehicleNumber : "") || ""} • ${x.driverName || (typeof x.driverId === "object" ? x.driverId?.name : "") || ""} ${x.fromCity && x.toCity ? `(${x.fromCity} ➔ ${x.toCity})` : ""}`
              : null) ||
            x.vendorName ||
            x.employeeCode ||
            x.soNumber ||
            x.doNumber ||
            x.invoiceNumber ||
            x.billNumber ||
            x.paymentNumber ||
            x.expenseNumber ||
            x.advanceNumber ||
            x.receiptNumber ||
            x.serialNumber ||
            x.itemName ||
            x.itemCode ||
            x.tyreNumber ||
            x._id,
          raw: x,
        }))
      : field.options;

    const currentUser = getStoredUser();
    if (
      resource?.key === "users" &&
      field.name === "role" &&
      currentUser?.role === "admin"
    ) {
      opts = (opts || []).filter(
        (o) =>
          (typeof o === "object" ? o.value : o) === "accountant" ||
          (typeof o === "object" ? o.value : o) === "admin",
      );
    }

    // Only show free / unassigned drivers when selecting assigned driver for a vehicle
    if (resource?.key === "vehicles" && field.name === "driverId") {
      const currentAssignedDriverId =
        typeof form?.driverId === "object"
          ? String(form.driverId?._id || form.driverId?.id || "")
          : String(form?.driverId || "");

      const allVehicles =
        Array.isArray(rows) && rows.length > 0
          ? rows
          : Array.isArray(options?.vehicles)
            ? options.vehicles
            : [];
      const currentVehicleId = String(form?._id || form?.id || "");
      const otherAssignedDriverIds = new Set(
        allVehicles
          .filter((v) => String(v._id || v.id) !== currentVehicleId)
          .map((v) =>
            String(v.driverId?._id || v.driverId?.id || v.driverId || ""),
          )
          .filter(Boolean),
      );

      opts = (opts || []).filter((o) => {
        const raw = o?.raw || o;
        const dId = String(raw?._id || raw?.id || o?.value || "");
        if (!dId) return true;

        // Keep currently assigned driver of this vehicle visible if editing
        if (currentAssignedDriverId && dId === currentAssignedDriverId) {
          return true;
        }

        // Exclude driver if assigned to another vehicle in fleet
        if (otherAssignedDriverIds.has(dId)) {
          return false;
        }

        // Exclude driver if driver document has an assignedVehicleId pointing elsewhere
        if (raw?.assignedVehicleId) {
          const assignedVId = String(
            raw.assignedVehicleId?._id ||
              raw.assignedVehicleId?.id ||
              raw.assignedVehicleId,
          );
          if (assignedVId && assignedVId !== currentVehicleId) {
            return false;
          }
        }

        return true;
      });
    }

    // Only show free / unassigned vehicles when assigning a vehicle to a driver
    if (resource?.key === "drivers" && field.name === "assignedVehicleId") {
      const currentAssignedVehicleId =
        typeof form?.assignedVehicleId === "object"
          ? String(
              form.assignedVehicleId?._id || form.assignedVehicleId?.id || "",
            )
          : String(form?.assignedVehicleId || "");

      const allDrivers =
        Array.isArray(rows) && rows.length > 0
          ? rows
          : Array.isArray(options?.drivers)
            ? options.drivers
            : [];
      const currentDriverId = String(form?._id || form?.id || "");
      const otherAssignedVehicleIds = new Set(
        allDrivers
          .filter((d) => String(d._id || d.id) !== currentDriverId)
          .map((d) =>
            String(
              d.assignedVehicleId?._id ||
                d.assignedVehicleId?.id ||
                d.assignedVehicleId ||
                "",
            ),
          )
          .filter(Boolean),
      );

      opts = (opts || []).filter((o) => {
        const raw = o?.raw || o;
        const vId = String(raw?._id || raw?.id || o?.value || "");
        if (!vId) return true;

        if (currentAssignedVehicleId && vId === currentAssignedVehicleId) {
          return true;
        }

        if (otherAssignedVehicleIds.has(vId)) {
          return false;
        }

        if (raw?.driverId) {
          const assignedDId = String(
            raw.driverId?._id || raw.driverId?.id || raw.driverId,
          );
          if (assignedDId && assignedDId !== currentDriverId) {
            return false;
          }
        }

        return true;
      });
    }

    const entityType =
      field.ref === "drivers"
        ? "driver"
        : field.ref === "vehicles"
          ? "vehicle"
          : field.ref === "parties" || field.ref === "customers"
            ? "party"
            : field.ref === "vendors"
              ? "broker"
              : field.ref === "cities"
                ? "city"
                : field.ref === "advance-memos"
                  ? "advance_memo"
                  : field.ref === "trips"
                    ? "trip"
                    : "";

    return (
      <div className="block">
        <SearchableSelect
          label={field.label}
          required={field.required}
          disabled={
            common.disabled ||
            (resource?.key === "users" &&
              field.name === "companyId" &&
              currentUser?.role === "admin")
          }
          value={formattedValue || ""}
          options={opts}
          placeholder={field.placeholder || `Search & select ${field.label}...`}
          entityType={entityType}
          entityLabel={field.label}
          helperText={
            field.helperText ||
            (field.ref === "drivers"
              ? "Search by driver mobile number for exact match"
              : "")
          }
          onChange={(val, raw) => {
            onChange(val, raw);
            if (
              raw &&
              field.ref &&
              options?.[field.ref] &&
              typeof setOptions === "function"
            ) {
              const exists = options[field.ref].some(
                (item) => (item._id || item.id) === (raw._id || raw.id),
              );
              if (!exists) {
                setOptions((prev) => ({
                  ...prev,
                  [field.ref]: [raw, ...(prev[field.ref] || [])],
                }));
              }
            }
          }}
        />
      </div>
    );
  }

  return (
    <label className="block">
      {renderLabel()}
      <Input
        {...common}
        type={field.type || "text"}
        list={field.name === "brokerName" ? "broker-list-options" : undefined}
        readOnly={Boolean(field.autoCalculated)}
        className={
          field.autoCalculated
            ? "bg-slate-100/90 font-black text-slate-800 cursor-not-allowed border-slate-300 focus:ring-0 focus:border-slate-300"
            : ""
        }
        placeholder={
          field.placeholder ||
          (field.autoCalculated
            ? "Auto-calculated by formula"
            : isAutoSeqField
              ? "Auto-generated sequence"
              : "")
        }
      />
      {field.name === "brokerName" && options?.vendors?.length > 0 && (
        <datalist id="broker-list-options">
          {options.vendors.map((ven) => (
            <option
              key={ven._id || ven.id}
              value={ven.vendorName || ven.name}
            />
          ))}
        </datalist>
      )}
      {field.helperText && (
        <p className="mt-1 text-[11px] font-medium text-slate-500 leading-tight">
          {field.helperText}
        </p>
      )}
    </label>
  );
}
function ViewModal({ resource, row, options, onClose, onPrintInvoice }) {
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [activeTab, setActiveTab] = useState("details");

  useEffect(() => {
    if (activeTab === "logs" && row) {
      setLoadingLogs(true);
      api
        .get("/activity-logs", {
          params: { entity: resource.key, entityId: row._id || row.id },
        })
        .then((res) => {
          setLogs(res?.data?.data || []);
        })
        .catch((e) => console.error("Error fetching logs:", e))
        .finally(() => setLoadingLogs(false));
    }
  }, [activeTab, resource.key, row]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-6 py-4 shrink-0">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-600">
              Record details
            </p>
            <h2 className="text-xl font-black">{resource.singular}</h2>
          </div>
          <div className="flex items-center gap-2">
            {resource.key === "customer-invoices" && (
              <button
                onClick={() => onPrintInvoice && onPrintInvoice(row)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-md hover:from-amber-400 hover:to-amber-500 transition cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Print / Download Bill
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-xl p-2 hover:bg-slate-100"
            >
              <X />
            </button>
          </div>
        </div>

        <div className="flex border-b border-slate-100 px-6 pt-2 shrink-0 gap-4">
          <button
            onClick={() => setActiveTab("details")}
            className={`border-b-2 pb-2 text-sm font-bold transition-colors ${
              activeTab === "details"
                ? "border-amber-500 text-slate-950 font-black"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Details
          </button>
          <button
            onClick={() => setActiveTab("logs")}
            className={`border-b-2 pb-2 text-sm font-bold transition-colors ${
              activeTab === "logs"
                ? "border-amber-500 text-slate-950 font-black"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Activity Logs
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
          {activeTab === "details" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {resource.fields
                .filter((f) => {
                  if (f.hidden || f.type === "password") return false;
                  if (resource.key === "vehicles") {
                    const isMkt =
                      row.ownerType === "market" ||
                      row.ownership === "market" ||
                      Boolean(row.brokerName);
                    if (isMkt) {
                      const marketFields = [
                        "vehicleNumber",
                        "vehicleType",
                        "containerSize",
                        "driverId",
                        "brokerName",
                        "ownerPhone",
                        "payloadCapacity",
                        "rcNumber",
                        "rcExpiryDate",
                        "rcDocument",
                        "insuranceCompany",
                        "insurancePolicyNumber",
                        "insuranceExpiryDate",
                        "insuranceDocument",
                        "fitnessNumber",
                        "fitnessExpiryDate",
                        "fitnessDocument",
                        "permitNumber",
                        "permitExpiryDate",
                        "permitDocument",
                        "pucNumber",
                        "pucExpiryDate",
                        "pucDocument",
                        "roadTaxExpiryDate",
                        "roadTaxDocument",
                        "status",
                        "notes",
                      ];
                      return marketFields.includes(f.name);
                    }
                  }
                  return true;
                })
                .map((f) => (
                  <div
                    key={f.name}
                    className="rounded-2xl border border-slate-100 bg-white shadow-sm p-4"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {f.label}
                    </p>
                    <div className="mt-1 break-words text-sm font-semibold text-slate-800">
                      {f.name.toLowerCase().includes("status") ||
                      f.name === "paymentStatus" ? (
                        <Badge value={row[f.name]} />
                      ) : (
                        formatValue(row[f.name], f.type, f.name, f, options, row)
                      )}
                    </div>
                  </div>
                ))}

              {(row?.extraExpenses?.length > 0 || row?.lorryExtraExpenses?.length > 0) && (
                <div className="col-span-full rounded-2xl border-2 border-blue-200 bg-blue-50/50 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-5 w-5 place-items-center rounded bg-blue-600 text-white font-bold text-xs">₹</span>
                    <h4 className="text-xs font-black uppercase tracking-wider text-blue-950">
                      Itemized Expense Breakdown ({(row.extraExpenses || row.lorryExtraExpenses).length} Items)
                    </h4>
                  </div>
                  <div className="divide-y divide-blue-200/60 rounded-xl border border-blue-200 bg-white overflow-hidden text-xs">
                    {(row.extraExpenses || row.lorryExtraExpenses).map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-500">#{idx + 1}</span>
                            <span className="font-black text-slate-900">{it.category || "Expense"}</span>
                            {it.date && (
                              <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                📅 {formatToDDMMYYYY(it.date)}
                              </span>
                            )}
                          </div>
                          {it.description && <span className="text-[11px] text-slate-500 italic mt-0.5">📝 {it.description}</span>}
                        </div>
                        <span className="font-black font-mono text-slate-900">₹{Number(it.amount || 0).toLocaleString("en-IN")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {loadingLogs ? (
                <div className="flex justify-center p-8">
                  <Spinner />
                </div>
              ) : logs.length === 0 ? (
                <div className="rounded-xl bg-white p-8 text-center border border-slate-100 shadow-sm">
                  <p className="font-bold text-slate-600">
                    No activity recorded
                  </p>
                </div>
              ) : (
                <div className="relative border-l-2 border-slate-200 ml-4 space-y-6 pb-4">
                  {logs.map((log) => (
                    <div key={log._id} className="relative pl-6">
                      <span className="absolute -left-[9px] top-1 h-4 w-4 rounded-full border-4 border-white bg-amber-500"></span>
                      <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between gap-4">
                          <p className="font-bold text-slate-900 text-sm">
                            {log.action}
                          </p>
                          <span className="text-xs font-semibold text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          {log.description}
                        </p>
                        <p className="mt-2 text-xs font-bold text-slate-950 bg-amber-500/15 border border-amber-500/30 px-2 py-1 rounded-lg inline-block">
                          By: {log.user?.name || "System"} (
                          {log.user?.role || "Auto"})
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
