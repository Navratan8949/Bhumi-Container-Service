const CustomerInvoice = require("../models/CustomerInvoice");
const VendorBill = require("../models/VendorBill");
const Trip = require("../models/Trip");

/**
 * Normalize bank name for consistent grouping (e.g. "axis " -> "AXIS")
 */
const normalizeBank = (val) => {
  const s = String(val || "").trim();
  if (!s) return "";
  return s.toUpperCase();
};

const getTripWiseBankStatement = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { bank, mode, type, fromDate, toDate } = req.query;

    const [invoices, bills, trips] = await Promise.all([
      CustomerInvoice.find({ companyId, status: { $ne: "cancelled" } })
        .populate("tripId", "tripNumber truckNumber fromCity toCity")
        .populate("vehicleId", "vehicleNumber")
        .populate("partyId", "name customerName")
        .lean(),
      VendorBill.find({ companyId, status: { $ne: "cancelled" } })
        .populate("tripId", "tripNumber truckNumber fromCity toCity")
        .populate("vehicleId", "vehicleNumber")
        .populate("vendorId", "vendorName")
        .lean(),
      Trip.find({ companyId, status: { $ne: "cancelled" } })
        .populate("vehicleId", "vehicleNumber")
        .populate("partyId", "name customerName")
        .lean(),
    ]);

    const entries = [];
    const invoiceTripIds = new Set();
    const billTripIds = new Set();

    // 1. Party Inflows (Customer Invoices: Advance + Balance Received)
    for (const inv of invoices) {
      const tId = inv.tripId?._id ? String(inv.tripId._id) : inv.tripId ? String(inv.tripId) : "";
      if (tId) invoiceTripIds.add(tId);

      const tripNumber = inv.tripNumber || inv.tripId?.tripNumber || "Direct";
      const vehicleNumber = inv.vehicleId?.vehicleNumber || inv.tripId?.truckNumber || "—";
      const partyName = inv.partyName || inv.customerName || inv.partyId?.name || "—";
      const bankName = normalizeBank(inv.bankAccountName);
      const payMode = inv.paymentMode || (bankName ? "bank_transfer" : "");
      const refNo = inv.referenceNumber || "";

      const advAmt = Number(inv.advanceReceived || 0);
      if (advAmt > 0) {
        entries.push({
          _id: `inv-adv-${inv._id}`,
          date: inv.advanceDate || inv.invoiceDate || inv.createdAt,
          tripId: tId || null,
          tripNumber,
          vehicleNumber,
          partyOrVendor: partyName,
          source: "Party Advance",
          type: "credit",
          bankName: bankName || "UNSPECIFIED",
          paymentMode: payMode || "—",
          referenceNumber: refNo,
          credit: advAmt,
          debit: 0,
        });
      }

      const paidAmt = Number(inv.paidAmount || 0);
      if (paidAmt > 0) {
        entries.push({
          _id: `inv-bal-${inv._id}`,
          date: inv.paymentDate || inv.invoiceDate || inv.createdAt,
          tripId: tId || null,
          tripNumber,
          vehicleNumber,
          partyOrVendor: partyName,
          source: "Party Balance Received",
          type: "credit",
          bankName: bankName || "UNSPECIFIED",
          paymentMode: payMode || "—",
          referenceNumber: refNo,
          credit: paidAmt,
          debit: 0,
        });
      }
    }

    // 2. Market Lorry Outflows (Vendor Bills: Advance + Paid)
    for (const vb of bills) {
      const tId = vb.tripId?._id ? String(vb.tripId._id) : vb.tripId ? String(vb.tripId) : "";
      if (tId) billTripIds.add(tId);

      const tripNumber = vb.tripNumber || vb.tripId?.tripNumber || "Direct";
      const vehicleNumber = vb.vehicleNumber || vb.vehicleId?.vehicleNumber || vb.tripId?.truckNumber || "—";
      const ownerName = vb.ownerName || vb.vendorName || vb.vendorId?.vendorName || "Market Lorry";
      const bankName = normalizeBank(vb.advanceBank);
      const payMode = vb.paymentMode || (bankName ? "bank_transfer" : "");
      const refNo = vb.referenceNumber || "";

      const totalPaid = Number(vb.paidAmount || vb.advanceCash || 0);
      if (totalPaid > 0) {
        entries.push({
          _id: `vb-pay-${vb._id}`,
          date: vb.balDate || vb.advanceDate || vb.billDate || vb.createdAt,
          tripId: tId || null,
          tripNumber,
          vehicleNumber,
          partyOrVendor: ownerName,
          source: "Market Lorry Payment",
          type: "debit",
          bankName: bankName || "UNSPECIFIED",
          paymentMode: payMode || "—",
          referenceNumber: refNo,
          credit: 0,
          debit: totalPaid,
        });
      }
    }

    // 3. Fallback for Trips not yet synced to an Invoice/Bill
    for (const tr of trips) {
      const tId = String(tr._id);
      if (!invoiceTripIds.has(tId)) {
        const pAdv = Number(tr.partyAdvance || 0);
        const pRev = Number(tr.balanceRevAmount || 0);
        const pBank = normalizeBank(tr.partyBank);
        if (pAdv > 0) {
          entries.push({
            _id: `trip-padv-${tr._id}`,
            date: tr.partyAdvanceDate || tr.dispatchDate || tr.createdAt,
            tripId: tId,
            tripNumber: tr.tripNumber || "Trip",
            vehicleNumber: tr.truckNumber || tr.vehicleId?.vehicleNumber || "—",
            partyOrVendor: tr.partyName || tr.partyId?.name || "—",
            source: "Party Advance (Trip)",
            type: "credit",
            bankName: pBank || "UNSPECIFIED",
            paymentMode: tr.partyPaymentMode || (pBank ? "bank_transfer" : "—"),
            referenceNumber: tr.partyReferenceNumber || "",
            credit: pAdv,
            debit: 0,
          });
        }
        if (pRev > 0) {
          entries.push({
            _id: `trip-prev-${tr._id}`,
            date: tr.balanceRevDate || tr.dispatchDate || tr.createdAt,
            tripId: tId,
            tripNumber: tr.tripNumber || "Trip",
            vehicleNumber: tr.truckNumber || tr.vehicleId?.vehicleNumber || "—",
            partyOrVendor: tr.partyName || tr.partyId?.name || "—",
            source: "Party Balance (Trip)",
            type: "credit",
            bankName: pBank || "UNSPECIFIED",
            paymentMode: tr.partyPaymentMode || (pBank ? "bank_transfer" : "—"),
            referenceNumber: tr.partyReferenceNumber || "",
            credit: pRev,
            debit: 0,
          });
        }
      }
      if (!billTripIds.has(tId)) {
        const lAdv = Number(tr.advanceAmount || 0);
        const lBank = normalizeBank(tr.advanceBank);
        if (lAdv > 0) {
          entries.push({
            _id: `trip-ladv-${tr._id}`,
            date: tr.advanceDate || tr.dispatchDate || tr.createdAt,
            tripId: tId,
            tripNumber: tr.tripNumber || "Trip",
            vehicleNumber: tr.truckNumber || tr.vehicleId?.vehicleNumber || "—",
            partyOrVendor: tr.ownerName || tr.driverName || "Lorry",
            source: "Lorry Advance (Trip)",
            type: "debit",
            bankName: lBank || "UNSPECIFIED",
            paymentMode: tr.lorryPaymentMode || (lBank ? "bank_transfer" : "—"),
            referenceNumber: tr.lorryReferenceNumber || "",
            credit: 0,
            debit: lAdv,
          });
        }
      }
    }

    // Apply filters
    let filtered = entries;
    if (bank && bank !== "all") {
      filtered = filtered.filter((e) => e.bankName === bank.toUpperCase());
    }
    if (mode && mode !== "all") {
      filtered = filtered.filter((e) => e.paymentMode === mode);
    }
    if (type && type !== "all") {
      filtered = filtered.filter((e) => e.type === type);
    }
    if (fromDate) {
      const s = new Date(fromDate);
      s.setHours(0, 0, 0, 0);
      if (!Number.isNaN(s.getTime())) {
        filtered = filtered.filter((e) => new Date(e.date) >= s);
      }
    }
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      if (!Number.isNaN(end.getTime())) {
        filtered = filtered.filter((e) => new Date(e.date) <= end);
      }
    }

    filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

    // Aggregate per-bank summary from ALL entries (for bank dropdown & bank cards)
    const bankSummaryMap = {};
    for (const e of entries) {
      if (!bankSummaryMap[e.bankName]) {
        bankSummaryMap[e.bankName] = { bankName: e.bankName, credit: 0, debit: 0, net: 0, count: 0 };
      }
      bankSummaryMap[e.bankName].credit += e.credit;
      bankSummaryMap[e.bankName].debit += e.debit;
      bankSummaryMap[e.bankName].net = bankSummaryMap[e.bankName].credit - bankSummaryMap[e.bankName].debit;
      bankSummaryMap[e.bankName].count += 1;
    }

    const totalCredit = filtered.reduce((sum, e) => sum + e.credit, 0);
    const totalDebit = filtered.reduce((sum, e) => sum + e.debit, 0);

    return res.status(200).json({
      success: true,
      count: filtered.length,
      summary: {
        totalCredit,
        totalDebit,
        netFlow: totalCredit - totalDebit,
        banks: Object.values(bankSummaryMap).sort((a, b) => b.count - a.count),
      },
      data: filtered,
    });
  } catch (error) {
    console.error("Get bank statement error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch trip-wise bank statement",
      error: error.message,
    });
  }
};

module.exports = { getTripWiseBankStatement };

