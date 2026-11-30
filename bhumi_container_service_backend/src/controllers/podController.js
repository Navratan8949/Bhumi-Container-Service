const mongoose = require("mongoose");
const Pod = require("../models/Pod");
const Trip = require("../models/Trip");
const VendorBill = require("../models/VendorBill");
const { saveUploadedFile, deleteUploadedFile } = require("../utils/upload");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const parseDate = (val) => {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
};

const toYMD = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().split("T")[0];
};

/**
 * Sync POD delivery & received dates back to linked Trip and VendorBill
 * so Market Lorry and Trip sheets stay consistent.
 */
const syncPodToTripAndBills = async (pod) => {
  try {
    if (!pod?.tripId) return;
    const tripUpdate = {};
    if (pod.deliveryDate) tripUpdate.deliveryDate = pod.deliveryDate;
    if (pod.podDate) tripUpdate.podDate = toYMD(pod.podDate);
    if (pod.podStatus) tripUpdate.podStatus = pod.podStatus;

    if (Object.keys(tripUpdate).length > 0) {
      await Trip.findOneAndUpdate(
        { _id: pod.tripId, companyId: pod.companyId },
        { $set: tripUpdate },
      ).catch(() => {});

      const vbUpdate = {};
      if (pod.deliveryDate) vbUpdate.deliveryDate = pod.deliveryDate;
      if (pod.podDate) vbUpdate.podDate = toYMD(pod.podDate);
      if (Object.keys(vbUpdate).length > 0) {
        await VendorBill.updateMany(
          { tripId: pod.tripId, companyId: pod.companyId },
          { $set: vbUpdate },
        ).catch(() => {});
      }
    }
  } catch (err) {
    console.error("syncPodToTripAndBills error:", err.message);
  }
};

const getPods = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { podStatus, fromDate, toDate } = req.query;

    const filter = { companyId };
    if (podStatus && podStatus !== "all") filter.podStatus = podStatus;
    if (fromDate || toDate) {
      filter.podDate = {};
      if (fromDate) {
        const s = parseDate(fromDate);
        if (s) {
          s.setHours(0, 0, 0, 0);
          filter.podDate.$gte = s;
        }
      }
      if (toDate) {
        const e = parseDate(toDate);
        if (e) {
          e.setHours(23, 59, 59, 999);
          filter.podDate.$lte = e;
        }
      }
    }

    const pods = await Pod.find(filter)
      .populate("tripId", "tripNumber truckNumber partyName fromCity toCity deliveryDate podDate podStatus")
      .populate("vehicleId", "vehicleNumber vehicleType")
      .populate("partyId", "name customerName phone")
      .populate("createdBy", "name email")
      .sort({ podDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: pods.length,
      data: pods,
    });
  } catch (error) {
    console.error("Get PODs error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch POD records",
      error: error.message,
    });
  }
};

const createPod = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const createdBy = req.user.userId;

    const {
      tripId,
      tripNumber,
      vehicleId,
      vehicleNumber,
      partyId,
      partyName,
      fromLocation,
      toLocation,
      deliveryDate,
      podDate,
      podStatus,
      remarks,
    } = req.body;

    let resolvedTripId = tripId && isValidId(tripId) ? tripId : null;
    let resolvedTripNo = (tripNumber || "").trim();
    let resolvedVehId = vehicleId && isValidId(vehicleId) ? vehicleId : null;
    let resolvedVehNo = (vehicleNumber || "").trim().toUpperCase();
    let resolvedPartyId = partyId && isValidId(partyId) ? partyId : null;
    let resolvedPartyName = (partyName || "").trim();
    let resolvedFrom = (fromLocation || "").trim();
    let resolvedTo = (toLocation || "").trim();

    if (resolvedTripId) {
      const trip = await Trip.findOne({ _id: resolvedTripId, companyId })
        .populate("vehicleId", "vehicleNumber")
        .populate("partyId", "name customerName");
      if (trip) {
        if (!resolvedTripNo) resolvedTripNo = trip.tripNumber || "";
        if (!resolvedVehId && trip.vehicleId) resolvedVehId = trip.vehicleId._id || trip.vehicleId;
        if (!resolvedVehNo) resolvedVehNo = trip.truckNumber || trip.vehicleId?.vehicleNumber || "";
        if (!resolvedPartyId && trip.partyId) resolvedPartyId = trip.partyId._id || trip.partyId;
        if (!resolvedPartyName) resolvedPartyName = trip.partyName || trip.partyId?.name || "";
        if (!resolvedFrom) resolvedFrom = trip.fromCity || "";
        if (!resolvedTo) resolvedTo = trip.toCity || "";
      }
    }

    let receiptUrl = req.body.receiptUrl || "";
    if (req.file) {
      receiptUrl = await saveUploadedFile(req.file, "pods");
    }

    const pod = await Pod.create({
      companyId,
      tripId: resolvedTripId,
      tripNumber: resolvedTripNo,
      vehicleId: resolvedVehId,
      vehicleNumber: resolvedVehNo,
      partyId: resolvedPartyId,
      partyName: resolvedPartyName,
      fromLocation: resolvedFrom,
      toLocation: resolvedTo,
      deliveryDate: parseDate(deliveryDate),
      podDate: parseDate(podDate) || new Date(),
      podStatus: podStatus || "received",
      receiptUrl,
      remarks: (remarks || "").trim(),
      createdBy: createdBy && isValidId(createdBy) ? createdBy : null,
    });

    await syncPodToTripAndBills(pod);

    const populated = await Pod.findById(pod._id)
      .populate("tripId", "tripNumber truckNumber partyName fromCity toCity")
      .populate("vehicleId", "vehicleNumber vehicleType")
      .populate("partyId", "name customerName phone");

    return res.status(201).json({
      success: true,
      message: "POD added successfully",
      data: populated,
    });
  } catch (error) {
    console.error("Create POD error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create POD record",
      error: error.message,
    });
  }
};

const updatePod = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid POD id" });
    }

    const pod = await Pod.findOne({ _id: req.params.id, companyId });
    if (!pod) {
      return res.status(404).json({ success: false, message: "POD record not found" });
    }

    const {
      tripId,
      tripNumber,
      vehicleId,
      vehicleNumber,
      partyId,
      partyName,
      fromLocation,
      toLocation,
      deliveryDate,
      podDate,
      podStatus,
      remarks,
    } = req.body;

    if (tripId !== undefined) pod.tripId = tripId && isValidId(tripId) ? tripId : null;
    if (tripNumber !== undefined) pod.tripNumber = (tripNumber || "").trim();
    if (vehicleId !== undefined) pod.vehicleId = vehicleId && isValidId(vehicleId) ? vehicleId : null;
    if (vehicleNumber !== undefined) pod.vehicleNumber = (vehicleNumber || "").trim().toUpperCase();
    if (partyId !== undefined) pod.partyId = partyId && isValidId(partyId) ? partyId : null;
    if (partyName !== undefined) pod.partyName = (partyName || "").trim();
    if (fromLocation !== undefined) pod.fromLocation = (fromLocation || "").trim();
    if (toLocation !== undefined) pod.toLocation = (toLocation || "").trim();
    if (deliveryDate !== undefined) pod.deliveryDate = parseDate(deliveryDate);
    if (podDate !== undefined) pod.podDate = parseDate(podDate);
    if (podStatus !== undefined) pod.podStatus = podStatus;
    if (remarks !== undefined) pod.remarks = (remarks || "").trim();

    if (req.file) {
      if (pod.receiptUrl) await deleteUploadedFile(pod.receiptUrl).catch(() => {});
      pod.receiptUrl = await saveUploadedFile(req.file, "pods");
    }

    await pod.save();
    await syncPodToTripAndBills(pod);

    const populated = await Pod.findById(pod._id)
      .populate("tripId", "tripNumber truckNumber partyName fromCity toCity")
      .populate("vehicleId", "vehicleNumber vehicleType")
      .populate("partyId", "name customerName phone");

    return res.status(200).json({
      success: true,
      message: "POD updated successfully",
      data: populated,
    });
  } catch (error) {
    console.error("Update POD error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update POD record",
      error: error.message,
    });
  }
};

const deletePod = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid POD id" });
    }
    const pod = await Pod.findOneAndDelete({ _id: req.params.id, companyId });
    if (!pod) {
      return res.status(404).json({ success: false, message: "POD record not found" });
    }
    if (pod.receiptUrl) await deleteUploadedFile(pod.receiptUrl).catch(() => {});
    return res.status(200).json({ success: true, message: "POD deleted successfully" });
  } catch (error) {
    console.error("Delete POD error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete POD record",
      error: error.message,
    });
  }
};

module.exports = { getPods, createPod, updatePod, deletePod };

